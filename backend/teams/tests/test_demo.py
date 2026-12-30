"""The demo a visitor can try without an account, and the paths around people leaving that had no test."""

from datetime import timedelta
from io import StringIO
from unittest.mock import patch

from allauth.account.adapter import get_adapter
from allauth.account.models import EmailAddress
from allauth.core.context import request_context
from django.conf import settings
from django.contrib.auth.models import User
from django.contrib.sessions.models import Session
from django.core import mail
from django.core.cache import cache, caches
from django.core.management import call_command
from django.core.management.base import CommandError
from django.test import RequestFactory, override_settings
from django.utils import timezone
from rest_framework.test import APIClient, APITestCase

from teams import accounts, demo, services
from teams.demo import visitor
from teams.models import Attendance, Demo, Event, Membership, Player, SavedQuarter, Team, TeamDrill

from .test_api import TeamTestCase
from .test_safety import CARD, DAY


@override_settings(DEMO=True, ACCOUNT_RATE_LIMITS=False)
class DemoTests(APITestCase):
    def setUp(self):
        for name in caches:
            caches[name].clear()
        call_command("load_library", verbosity=0)

    def start(self, client=None, **data):
        return (client or self.client).post("/api/demo/", data, format="json")

    def age(self, hours):
        Demo.objects.update(made=timezone.now() - timedelta(hours=hours))

    def test_it_is_off_unless_asked_for(self):
        with self.settings(DEMO=False):
            self.assertFalse(self.client.get("/api/start/").json()["demo"])
            self.assertEqual(self.start().status_code, 404)
        self.assertTrue(self.client.get("/api/start/").json()["demo"])
        self.assertFalse(User.objects.exists())

    def test_a_visitor_gets_a_private_sample_team_even_when_sign_up_is_closed(self):
        with self.settings(SIGNUP="closed", SIGNUP_OPEN=False):
            response = self.start(time_zone="America/New_York")
        self.assertEqual(response.status_code, 201)
        signed_in = self.client.get("/api/start/").json()["me"]
        self.assertEqual(signed_in, response.json()["me"])
        self.assertTrue(signed_in["demo"])
        self.assertEqual(signed_in["teams"], [{"id": response.json()["team"], "name": "Sea Turtles", "role": "coach"}])
        user = User.objects.get(email=signed_in["email"])
        self.assertFalse(user.has_usable_password())
        self.assertTrue(user.email.endswith("@demo.invalid"))

        page = self.client.get(f"/api/teams/{response.json()['team']}/page/").json()
        self.assertEqual(page["team"]["time_zone"], "America/New_York")
        self.assertEqual(len(page["players"]), 6)
        self.assertEqual(len(page["members"]), 2)
        today = page["today"]
        games = [e for e in page["events"] if e["kind"] == "game"]
        practices = [e for e in page["events"] if e["kind"] == "practice"]
        self.assertEqual((len(games), len(practices)), (8, 9))
        self.assertTrue(all(p["plan"] for p in practices))
        # Part of the season is behind them and most of it ahead, whatever day it is.
        self.assertEqual([g["date"] < today for g in games], [True] + [False] * 7)
        self.assertEqual(sum(p["date"] < today for p in practices), 2)
        played, coming = page["rotation"]["games"][:2]
        self.assertTrue(all(q["done"] for q in played["quarters"]))
        self.assertEqual([q["saved"] for q in coming["quarters"]], [True, False, False, False])
        self.assertEqual(len(coming["out"]), 1)
        self.assertEqual(games[1]["snack"], "Alex")
        self.assertEqual(sorted(games[1]["attendance"].values()), ["coming"] * 3 + ["not_coming"])

        # A second visitor gets another team and sees nothing of the first one.
        other = APIClient()
        theirs = self.start(other).json()["team"]
        self.assertNotEqual(theirs, response.json()["team"])
        self.assertEqual(other.get(f"/api/teams/{response.json()['team']}/page/").status_code, 404)
        self.assertEqual(self.client.get(f"/api/teams/{theirs}/page/").status_code, 404)
        self.assertEqual(Team.objects.count(), 2)

    def test_a_time_zone_nobody_knows_falls_back_to_the_server_s(self):
        for zone in ("Mars/Olympus", ["x"], 7):
            client = APIClient()
            self.assertEqual(self.start(client, time_zone=zone).status_code, 201)
        with self.settings(TIME_ZONE="Pacific/Honolulu"):
            self.assertEqual(Team.objects.get(pk=self.start().json()["team"]).time_zone, "Pacific/Honolulu")

    def test_someone_signed_in_keeps_their_own_account(self):
        user = User.objects.create_user("real")
        self.client.force_authenticate(user)
        self.assertEqual(self.start().status_code, 400)
        self.assertFalse(Demo.objects.exists())

    def test_the_request_needs_the_site_s_own_token(self):
        self.assertEqual(self.start(APIClient(enforce_csrf_checks=True)).status_code, 403)
        self.assertFalse(Demo.objects.exists())

    def test_one_address_and_the_whole_site_can_only_start_so_many(self):
        with patch.object(demo, "start", wraps=demo.start) as start:
            for _ in range(10):
                self.assertEqual(self.start(APIClient()).status_code, 201)
            self.assertEqual(self.start(APIClient()).status_code, 429)
            with self.settings(CLIENT_IP_HEADER="X-Real-IP"):
                elsewhere = APIClient(headers={"X-Real-IP": "203.0.113.9"})
                self.assertEqual(self.start(elsewhere).status_code, 201)
                with self.settings(MAX_DEMO_ACCOUNTS=Demo.objects.count()):
                    full = self.start(APIClient(headers={"X-Real-IP": "203.0.113.10"}))
            self.assertEqual(full.status_code, 503)
            self.assertIn("Try again", full.json()["detail"])
            self.assertEqual(start.call_count, 11)

    def test_a_demo_account_cannot_use_paid_cards(self):
        team = self.start().json()["team"]
        ask = {"service": "claude", "idea": "a passing race"}
        with patch("teams.drafts.ask_claude", return_value='{"name": "Zip"}') as claude:
            # Both ways a real team gets them: DEBUG, and being on the list.
            for on in (dict(DEBUG=True), dict(DEBUG=False, AI_TEAMS={team})):
                with self.settings(ANTHROPIC_API_KEY="secret-key", OPENAI_API_KEY="secret-key", **on):
                    self.assertEqual(self.client.get(f"/api/teams/{team}/writer/").json()["services"], [])
                    self.assertEqual(self.client.post(f"/api/teams/{team}/draft/", ask, format="json").status_code, 400)
            claude.assert_not_called()

    def test_a_demo_account_sends_no_email(self):
        self.start()
        visitor = User.objects.get(demo__isnull=False, memberships__role=Membership.COACH)
        # A code for an address the visitor typed in would be mail from this site to anyone they like.
        added = self.client.post("/_allauth/browser/v1/account/email", {"email": "anyone@example.com"}, format="json")
        self.assertEqual(added.status_code, 403)
        self.assertEqual(mail.outbox, [])
        with patch.object(accounts, "is_demo", return_value=False):  # an ordinary account would have been sent a code
            self.client.post("/_allauth/browser/v1/account/email", {"email": "other@example.com"}, format="json")
        self.assertEqual([m.to for m in mail.outbox], [["other@example.com"]])
        mail.outbox.clear()
        APIClient().post("/_allauth/browser/v1/auth/password/request", {"email": visitor.email}, format="json")
        adapter = get_adapter()
        with request_context(RequestFactory().get("/")):
            adapter.send_mail("account/email/password_reset_key", visitor.email, {"user": visitor, "code": "ABC"})
            adapter.send_mail("account/email/password_reset_key", "anyone@example.com", {"user": visitor, "code": "ABC"})
            self.assertEqual(mail.outbox, [])
            real = User.objects.create_user("real", email="real@example.com")
            adapter.send_mail("account/email/password_reset_key", real.email, {"user": real, "code": "ABC"})
        self.assertEqual([m.to for m in mail.outbox], [["real@example.com"]])

    def test_a_demo_account_cannot_be_turned_into_a_real_one(self):
        self.start()
        visitor = User.objects.get(demo__isnull=False, memberships__role=Membership.COACH)
        account = "/_allauth/browser/v1/account/"
        # With a password and an address of their choosing, a visitor would have an account while sign-up is closed.
        tries = (
            ("post", "password/change", {"new_password": "blue-kite-41"}),
            ("post", "email", {"email": "parent.jones@example.com"}),
            ("patch", "email", {"email": "parent.jones@example.com", "primary": True}),
            ("get", "email", None),
            ("get", "providers", None),
        )
        for method, path, data in tries:
            with self.subTest(path, method=method):
                response = getattr(self.client, method)(account + path, data, format="json")
                self.assertEqual(response.status_code, 403)
                self.assertIn("demo account", response.json()["errors"][0]["message"])
        visitor.refresh_from_db()
        self.assertFalse(visitor.has_usable_password())
        self.assertTrue(visitor.email.endswith("@demo.invalid"))
        self.assertFalse(EmailAddress.objects.exists())
        # Signing out is not under account/, and still works.
        self.client.delete("/_allauth/browser/v1/auth/session")
        self.assertIsNone(self.client.get("/api/start/").json()["me"])

    def test_a_demo_is_over_after_a_day_even_if_nobody_starts_another(self):
        other = APIClient()
        team, theirs = self.start().json()["team"], self.start(other).json()["team"]
        Demo.objects.filter(user__memberships__team=team).update(made=timezone.now() - timedelta(hours=25))
        # The old session is signed out the next time it asks for anything, and its account and team go with it.
        self.assertEqual(self.client.get(f"/api/teams/{team}/page/").status_code, 403)
        self.assertIsNone(self.client.get("/api/start/").json()["me"])
        self.assertEqual(list(Team.objects.values_list("pk", flat=True)), [theirs])
        self.assertEqual(Demo.objects.count(), 2)
        self.assertEqual(other.get(f"/api/teams/{theirs}/page/").status_code, 200)

    def test_a_demo_session_runs_out_with_its_account_and_run_out_sessions_are_cleared(self):
        self.start()
        self.assertEqual(self.client.session.get_expiry_age(), settings.DEMO_HOURS * 60 * 60)
        session = Session.objects.get(session_key=self.client.session.session_key)
        self.assertLessEqual(session.expire_date, timezone.now() + timedelta(hours=settings.DEMO_HOURS))
        Session.objects.update(expire_date=timezone.now() - timedelta(minutes=1))
        self.assertEqual(demo.purge(), 0)  # no account is old enough yet, and the run-out session goes anyway
        self.assertFalse(Session.objects.exists())

    def test_opening_the_app_clears_old_demos_at_most_once_an_hour(self):
        self.start()
        self.age(25)
        APIClient().get("/api/start/")
        self.assertEqual((Demo.objects.count(), Team.objects.count()), (0, 0))
        visitor("Sam")
        self.age(25)
        APIClient().get("/api/start/")  # it looked a moment ago
        self.assertEqual(Demo.objects.count(), 1)
        cache.delete("demo-purged")
        with self.settings(DEMO=False):
            APIClient().get("/api/start/")
            self.assertEqual(Demo.objects.count(), 1)
        APIClient().get("/api/start/")
        self.assertEqual(Demo.objects.count(), 0)

    def test_a_real_team_is_never_deleted_with_a_demo_account(self):
        real = User.objects.create_user("real", first_name="Real")
        real_team = Team.objects.create(name="Crabs", coach_name="Coach Jo")
        coach = real_team.members.create(user=real, role=Membership.COACH)
        real_team.players.create(first_name="Gio")
        self.start()
        self.client.post("/api/join/", {"code": real_team.invite_code})
        joined = real_team.members.get(user__demo__isnull=False)
        # A demo account that coached a real team could remove its coach, and be deleted a day later.
        theirs = APIClient()
        theirs.force_authenticate(real)
        promoted = theirs.post(f"/api/teams/{real_team.id}/member/", {"member": joined.id, "role": "coach"}, format="json")
        self.assertEqual(promoted.status_code, 400)
        self.assertIn("demo account", promoted.json()[0])
        joined.refresh_from_db()
        self.assertFalse(joined.is_coach)
        # Even if one came to be its only coach some other way, only teams a demo account made are deleted.
        Membership.objects.filter(pk=joined.pk).update(role=Membership.COACH)
        coach.delete()
        self.age(25)
        self.assertEqual(demo.purge(), 2)
        self.assertEqual(list(Team.objects.values_list("name", "demo")), [("Crabs", False)])
        self.assertEqual(real_team.players.count(), 1)

    def test_old_demos_are_deleted_and_real_teams_and_people_are_not(self):
        real = User.objects.create_user("real", first_name="Real")
        real_team = Team.objects.create(name="Crabs", coach_name="Coach Jo")
        real_team.members.create(user=real, role=Membership.COACH)
        real_team.players.create(first_name="Gio")

        old, kept, joined = APIClient(), APIClient(), APIClient()
        old_team = self.start(old).json()["team"]
        kept_team = self.start(kept).json()["team"]
        joined_team = self.start(joined).json()["team"]
        # One visitor started a second team, one joined a real team, and a real person coaches one sample team.
        second = old.post("/api/teams/", {"name": "Second", "coach_name": "Coach Sam"}).json()["id"]
        joined.post("/api/join/", {"code": real_team.invite_code})
        Team.objects.get(pk=kept_team).members.create(user=real, role=Membership.COACH)
        self.age(25)

        new = APIClient()
        new_team = self.start(new).json()["team"]  # starting one clears out the old ones
        self.assertEqual(set(Team.objects.values_list("pk", flat=True)), {real_team.pk, kept_team, new_team})
        self.assertFalse(Team.objects.filter(pk__in=[old_team, second, joined_team]).exists())
        self.assertEqual(Demo.objects.count(), 2)
        self.assertEqual(User.objects.filter(email__endswith="@demo.invalid").count(), 2)
        self.assertTrue(User.objects.filter(pk=real.pk).exists())
        self.assertEqual(list(real_team.members.values_list("user", flat=True)), [real.pk])
        self.assertEqual(list(Team.objects.get(pk=kept_team).members.values_list("user", flat=True)), [real.pk])
        self.assertEqual(Player.objects.filter(team__in=[old_team, second, joined_team]).count(), 0)
        self.assertFalse(Event.objects.filter(team=old_team).exists())
        self.assertFalse(SavedQuarter.objects.filter(event__team=old_team).exists())
        # The deleted visitor is signed out, and the new one is untouched.
        self.assertIsNone(old.get("/api/start/").json()["me"])
        self.assertEqual(new.get(f"/api/teams/{new_team}/page/").status_code, 200)

    def test_the_command_deletes_by_age(self):
        self.start()
        out = StringIO()
        call_command("purge_demo", stdout=out)
        self.assertIn("Deleted 0", out.getvalue())
        self.age(3)
        call_command("purge_demo", "--hours", "2", stdout=out)
        self.assertIn("Deleted 2", out.getvalue())
        self.assertEqual((Demo.objects.count(), Team.objects.count(), User.objects.count()), (0, 0, 0))

    def test_the_local_sample_team_still_needs_debug_and_has_the_same_season(self):
        with self.settings(DEBUG=False), self.assertRaisesMessage(CommandError, "DEBUG=1"):
            call_command("seed_demo", stdout=StringIO())
        with self.settings(DEBUG=True):
            call_command("seed_demo", stdout=StringIO())
            call_command("seed_demo", stdout=StringIO())  # again resets it
        team = Team.objects.get()
        self.assertEqual(team.invite_code, "demo")
        self.assertEqual((team.players.count(), team.events.count()), (6, 17))
        self.assertFalse(Demo.objects.exists())  # these two have a password and are never purged
        self.assertTrue(self.client.login(username="coach@example.com", password="demo-pass"))


class LeavingTests(TeamTestCase):
    def member(self, who, other, role):
        return self.act(who, "member", {"member": other.id, "role": role})

    def test_a_coach_demotes_and_removes_another_coach(self):
        second = self.add("second", Membership.COACH)
        self.assertEqual(self.member(self.coach, second, "family").status_code, 200)
        second.refresh_from_db()
        self.assertFalse(second.is_coach)
        self.assertEqual(self.as_(second).patch(f"/api/teams/{self.team.id}/", {"name": "X"}).status_code, 404)
        self.assertEqual(self.as_(second).get(f"/api/teams/{self.team.id}/page/").status_code, 200)
        self.assertEqual(self.member(self.coach, second, "coach").status_code, 200)
        self.assertEqual(self.member(self.coach, second, "remove").status_code, 200)
        self.assertFalse(Membership.objects.filter(pk=second.pk).exists())
        self.assertTrue(User.objects.filter(pk=second.user_id).exists())  # only out of the team
        self.assertEqual(self.member(self.coach, second, "coach").status_code, 404)
        self.assertEqual(self.member(self.coach, self.parent, "owner").status_code, 400)

    def test_nobody_can_leave_a_team_without_a_coach(self):
        self.assertEqual(self.member(self.coach, self.coach, "family").status_code, 403)
        self.assertEqual(self.member(self.coach, self.coach, "remove").status_code, 403)
        second = self.add("second", Membership.COACH)
        self.assertEqual(self.member(second, self.coach, "remove").status_code, 200)
        self.assertEqual(self.act(second, "leave", {}).status_code, 400)
        self.assertEqual(self.as_(second).delete("/api/me/").status_code, 400)
        self.assertEqual(list(self.team.members.filter(role=Membership.COACH)), [second])

    def test_a_family_leaves_and_what_they_had_is_let_go(self):
        self.game.snack_by = self.parent
        self.game.save()
        self.answer(self.parent, self.players[0])
        self.assertEqual(self.act(self.parent, "leave", {}).status_code, 204)
        self.assertEqual(self.as_(self.parent).get(f"/api/teams/{self.team.id}/page/").status_code, 404)
        self.game.refresh_from_db()
        self.assertIsNone(self.game.snack_by)
        self.assertEqual(self.team.players.count(), 6)  # the child stays on the roster
        self.assertEqual(Attendance.objects.count(), 1)  # and so does the answer the coach planned around
        self.assertEqual(self.act(self.stranger, "leave", {}).status_code, 404)

    def test_deleting_an_account_takes_it_out_of_every_team(self):
        other_team = Team.objects.create(name="Crabs", coach_name="Coach Jo")
        other_team.members.create(user=self.parent.user, role=Membership.COACH)
        other_team.members.create(user=self.coach.user, role=Membership.COACH)
        self.game.snack_by = self.parent
        self.game.save()
        client = APIClient()
        client.force_login(self.parent.user)
        self.assertEqual(client.delete("/api/me/").status_code, 204)
        self.assertFalse(User.objects.filter(pk=self.parent.user_id).exists())
        self.assertIsNone(client.get("/api/start/").json()["me"])
        self.assertEqual(self.team.members.count(), 2)
        self.assertEqual(list(other_team.members.values_list("user", flat=True)), [self.coach.user_id])
        self.assertEqual(self.team.players.count(), 6)
        self.game.refresh_from_db()
        self.assertIsNone(self.game.snack_by)
        self.assertEqual(self.client.delete("/api/me/").status_code, 403)  # nobody is signed in

    def test_an_account_that_is_one_team_s_only_coach_is_not_deleted_at_all(self):
        other_team = Team.objects.create(name="Crabs", coach_name="Coach Jo")
        mine = other_team.members.create(user=self.coach.user)
        self.assertEqual(self.as_(self.coach).delete("/api/me/").status_code, 400)
        self.assertTrue(Membership.objects.filter(pk=mine.pk).exists())  # nothing was half done
        self.assertTrue(User.objects.filter(pk=self.coach.user_id).exists())

    def test_deleting_a_team_takes_everything_of_its_own_and_nothing_else(self):
        other_team = Team.objects.create(name="Crabs", coach_name="Coach Jo")
        other_team.members.create(user=self.coach.user, role=Membership.COACH)
        other_team.players.create(first_name="Gio")
        self.team.drills.create(**CARD)
        self.answer(self.parent, self.players[0])
        services.save_quarter(self.game, 1, [p.id for p in self.players[1:5]], False)
        self.assertEqual(self.as_(self.coach).delete(f"/api/teams/{self.team.id}/").status_code, 204)
        counts = [m.objects.count() for m in (Team, Player, Event, Attendance, SavedQuarter, TeamDrill, Membership)]
        self.assertEqual(counts, [1, 1, 0, 0, 0, 0, 1])
        self.assertEqual(User.objects.count(), 4)  # accounts are not the team's to delete
        self.assertEqual(self.as_(self.parent).get(f"/api/teams/{self.team.id}/page/").status_code, 404)


class OtherTeamTests(TeamTestCase):
    """Every way in that takes a team's or a thing's number, tried by a coach of some other team."""

    def setUp(self):
        super().setUp()
        self.theirs = Team.objects.create(name="Crabs", coach_name="Coach Jo")
        self.their_coach = self.theirs.members.create(user=self.stranger, role=Membership.COACH)
        self.their_child = self.theirs.players.create(first_name="Gio")
        self.their_game = self.theirs.events.create(
            kind=Event.GAME, date=self.game.date, start=self.game.start, end=self.game.end, location="Sample Park"
        )
        self.plan = self.team.plans.create(name="Mine", drills=["free", "", "", "", "", "", "match"])
        self.drill = self.team.drills.create(**CARD)

    def test_team_actions_are_only_for_the_team_s_own_people(self):
        ours = [p.id for p in self.players[:4]]
        posts = {
            "attendance": {"event": self.game.id, "player": self.players[0].id, "status": "not_coming"},
            "snack": {"event": self.game.id, "bringing": True},
            "children": {"children": ours[:1]},
            "favorite": {"drill": self.drill.key, "favorite": True},
            "leave": {},
            "new-link": {},
            "season": DAY,
            "import": {"players": [{"first_name": "Zed"}], "events": []},
            "member": {"member": self.parent.id, "role": "remove"},
            "draft": {"service": "claude", "idea": "a passing race"},
        }
        before = self.as_(self.coach).get(f"/api/teams/{self.team.id}/page/").json()
        for action, data in posts.items():
            with self.subTest(action):
                self.assertEqual(self.act(self.stranger, action, data).status_code, 404)
        client = self.as_(self.stranger)
        for path in ("", "page/", "writer/"):
            self.assertEqual(client.get(f"/api/teams/{self.team.id}/{path}").status_code, 404)
        self.assertEqual(client.patch(f"/api/teams/{self.team.id}/", {"name": "X"}).status_code, 404)
        self.assertEqual(client.delete(f"/api/teams/{self.team.id}/").status_code, 404)
        self.assertEqual(self.as_(self.coach).get(f"/api/teams/{self.team.id}/page/").json(), before)

    def test_a_coach_cannot_reach_into_another_team_through_their_own(self):
        # Their own team's address, with another team's people and things in the body.
        mine = self.theirs
        tries = {
            "attendance": {"event": self.game.id, "player": self.their_child.id, "status": "not_coming"},
            "snack": {"event": self.game.id, "bringing": True},
            "member": {"member": self.parent.id, "role": "remove"},
        }
        for action, data in tries.items():
            with self.subTest(action):
                self.assertEqual(self.act(self.stranger, action, data, team=mine).status_code, 404)
        self.assertEqual(
            self.act(
                self.stranger, "attendance",
                {"event": self.their_game.id, "player": self.players[0].id, "status": "not_coming"}, team=mine,
            ).status_code,
            404,
        )
        page = self.act(self.stranger, "children", {"children": [self.players[0].id, self.their_child.id]}, team=mine)
        self.assertEqual(page.json()["me"]["children"], [self.their_child.id])
        favorite = self.act(self.stranger, "favorite", {"drill": self.drill.key, "favorite": True}, team=mine)
        self.assertEqual(favorite.status_code, 400)
        self.assertEqual(Attendance.objects.count(), 0)
        self.assertTrue(Membership.objects.filter(pk=self.parent.pk).exists())

    def test_things_are_only_for_their_own_team_s_coaches(self):
        client = self.as_(self.stranger)
        quarter = {"number": 1, "playing": [p.id for p in self.players[:4]], "done": False}
        self.assertEqual(client.post(f"/api/events/{self.game.id}/quarter/", quarter, format="json").status_code, 404)
        self.assertEqual(client.post(f"/api/events/{self.game.id}/replan/").status_code, 404)
        things = {"events": self.game, "plans": self.plan, "drills": self.drill, "players": self.players[0]}
        for path, thing in things.items():
            with self.subTest(path):
                url = f"/api/{path}/{thing.id}/"
                self.assertEqual(client.patch(url, {"name": "X", "note": "X"}, format="json").status_code, 404)
                self.assertEqual(client.delete(url).status_code, 404)
                # Moving one of their own things into the other team is refused too.
        makes = {
            "events": {**DAY, "kind": "game"},
            "plans": {"name": "X", "drills": ["free", "", "", "", "", "", "match"]},
            "drills": CARD,
        }
        for path, data in makes.items():
            with self.subTest(path):
                made = client.post(f"/api/{path}/", {**data, "team": self.team.id}, format="json")
                self.assertEqual(made.status_code, 400)
        # Their own game, with the other team's players in the lineup.
        mixed = client.post(f"/api/events/{self.their_game.id}/quarter/", quarter, format="json")
        self.assertEqual(mixed.status_code, 400)
        # Their own practice, with the other team's plan or drill.
        practice = {**DAY, "kind": "practice", "team": self.theirs.id}
        self.assertEqual(client.post("/api/events/", {**practice, "team_plan": self.plan.id}, format="json").status_code, 400)
        drills = [self.drill.key, "", "", "", "", "", ""]
        self.assertEqual(client.post("/api/events/", {**practice, "drills": drills}, format="json").status_code, 400)
        self.assertEqual((self.team.events.count(), self.team.plans.count(), self.team.drills.count()), (1, 1, 1))
        self.assertFalse(SavedQuarter.objects.exists())

    def test_a_family_cannot_use_what_is_only_for_coaches(self):
        for action, data in {
            "season": DAY,
            "import": {"players": [{"first_name": "Zed"}], "events": []},
            "draft": {"service": "claude", "idea": "a passing race"},
            "children": {"children": [], "member": self.other.id},
        }.items():
            with self.subTest(action):
                self.assertIn(self.act(self.parent, action, data).status_code, (403, 404))
        client = self.as_(self.parent)
        self.assertEqual(client.get(f"/api/teams/{self.team.id}/writer/").status_code, 404)
        quarter = {"number": 1, "playing": [p.id for p in self.players[:4]], "done": False}
        self.assertEqual(client.post(f"/api/events/{self.game.id}/quarter/", quarter, format="json").status_code, 404)
        for path, thing in {"plans": self.plan, "drills": self.drill, "events": self.game}.items():
            self.assertEqual(client.delete(f"/api/{path}/{thing.id}/").status_code, 404)
            self.assertEqual(client.post(f"/api/{path}/", {"team": self.team.id}, format="json").status_code, 400)
        self.assertEqual((self.team.players.count(), self.team.events.count()), (6, 1))
