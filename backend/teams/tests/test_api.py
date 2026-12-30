from datetime import UTC, date, datetime, time, timedelta
from unittest.mock import patch

from allauth.account.models import EmailAddress
from django.conf import settings
from django.contrib.auth.models import User
from django.core import mail
from django.core.cache import caches
from django.core.management import call_command
from django.db import connection
from django.test import override_settings
from django.test.utils import CaptureQueriesContext
from django.utils import timezone
from rest_framework.test import APITestCase

from library.models import PracticePlan
from teams import services
from teams.models import Attendance, Event, Membership, Team


class TeamTestCase(APITestCase):
    def setUp(self):
        for name in caches:  # request rates and playing time plans are kept there, and tests reuse the same numbers
            caches[name].clear()
        self.team = Team.objects.create(name="Sea Turtles", coach_name="Coach Sam")
        self.players = [self.team.players.create(first_name=n) for n in ("Aria", "Beck", "Cleo", "Dash", "Ellie", "Finn")]
        self.coach = self.add("coach", Membership.COACH)
        self.parent = self.add("parent", Membership.FAMILY, confirmed=True)  # the coach agreed that Aria is theirs
        self.parent.children.set(self.players[:1])
        self.other = self.add("other", Membership.FAMILY)
        self.stranger = User.objects.create_user("stranger")
        self.game = self.event(days=3)

    def add(self, name, role, **more):
        user = User.objects.create_user(name, first_name=name.title())
        return self.team.members.create(user=user, role=role, **more)

    def event(self, days, kind=Event.GAME):
        return self.team.events.create(
            kind=kind,
            date=timezone.localdate() + timedelta(days=days),
            start=time(10),
            end=time(11),
            location="Sample Park",
            opponent="Sample Team",
        )

    def as_(self, who):
        self.client.force_authenticate(getattr(who, "user", who))
        return self.client

    def act(self, who, action, data, team=None):
        return self.as_(who).post(f"/api/teams/{(team or self.team).id}/{action}/", data, format="json")

    def answer(self, who, player, status="not_coming", event=None):
        return self.act(who, "attendance", {"event": (event or self.game).id, "player": player.id, "status": status})


class PrivacyTests(TeamTestCase):
    def test_a_team_is_only_for_its_members(self):
        url = f"/api/teams/{self.team.id}/page/"
        self.assertIn(self.client.get(url).status_code, (401, 403))
        self.assertEqual(self.as_(self.stranger).get(url).status_code, 404)
        self.assertEqual(self.as_(self.parent).get(url).status_code, 200)

    def test_families_do_not_see_coach_details(self):
        page = self.as_(self.parent).get(f"/api/teams/{self.team.id}/page/").json()
        self.assertNotIn("members", page)
        self.assertNotIn("invite_code", page["team"])
        self.assertNotIn("opponent", page["events"][0])
        page = self.as_(self.coach).get(f"/api/teams/{self.team.id}/page/").json()
        self.assertEqual(len(page["members"]), 3)
        self.assertEqual(page["events"][0]["opponent"], "Sample Team")

    def test_families_cannot_change_the_team(self):
        client = self.as_(self.parent)
        self.assertEqual(client.patch(f"/api/teams/{self.team.id}/", {"name": "X"}).status_code, 404)
        self.assertEqual(client.delete(f"/api/teams/{self.team.id}/").status_code, 404)
        self.assertEqual(client.post("/api/players/", {"team": self.team.id, "first_name": "X"}).status_code, 400)
        self.assertEqual(client.patch(f"/api/players/{self.players[0].id}/", {"first_name": "X"}).status_code, 404)
        self.assertEqual(client.delete(f"/api/events/{self.game.id}/").status_code, 404)
        self.assertEqual(client.post(f"/api/events/{self.game.id}/replan/").status_code, 404)
        self.assertEqual(self.act(self.parent, "new-link", {}).status_code, 404)
        self.assertEqual(
            self.act(self.parent, "member", {"member": self.parent.id, "role": "coach"}).status_code, 404
        )

    def test_a_coach_cannot_touch_another_team(self):
        theirs = Team.objects.create(name="Other", coach_name="Coach Lee")
        child = theirs.players.create(first_name="Gio")
        client = self.as_(self.coach)
        self.assertEqual(client.post("/api/players/", {"team": theirs.id, "first_name": "X"}).status_code, 400)
        self.assertEqual(client.delete(f"/api/players/{child.id}/").status_code, 404)
        self.assertEqual(
            client.patch(f"/api/players/{self.players[0].id}/", {"team": theirs.id}).status_code, 400
        )
        self.assertEqual(self.answer(self.coach, child).status_code, 404)


class CalendarTests(TeamTestCase):
    def test_the_feed_has_the_schedule_and_no_names(self):
        self.game.location = "Sample Park, Field 4; north side " + "é" * 60
        self.game.save()
        path = self.as_(self.parent).get(f"/api/teams/{self.team.id}/page/").json()["team"]["calendar_path"]
        self.client.force_authenticate(None)
        response = self.client.get(path)
        text = response.content.decode()
        self.assertEqual(response["Content-Type"], "text/calendar; charset=utf-8")
        self.assertIn("SUMMARY:Sea Turtles game", text)
        self.assertIn("Sample Park\\, Field 4\\; north side", text.replace("\r\n ", ""))
        self.assertTrue(all(len(line.encode()) <= 75 for line in text.split("\r\n")))
        for private in ("Aria", "Parent", "Sample Team", self.team.invite_code):
            self.assertNotIn(private, text)

    @override_settings(TIME_ZONE="Pacific/Honolulu")
    def test_times_are_in_the_team_s_own_time_zone_not_the_server_s(self):
        self.team.time_zone = "America/New_York"
        self.team.save()
        self.team.events.all().delete()
        for day in (date(2026, 7, 4), date(2026, 12, 5)):  # summer time, then winter time
            self.team.events.create(kind=Event.GAME, date=day, start=time(10), end=time(11, 30), location="Sample Park")
        text = self.client.get(f"/api/calendar/{self.team.calendar_code}.ics").content.decode()
        self.assertIn("DTSTART:20260704T140000Z\r\nDTEND:20260704T153000Z", text)
        self.assertIn("DTSTART:20261205T150000Z\r\nDTEND:20261205T163000Z", text)

    def test_a_day_is_over_when_it_is_over_where_the_team_plays(self):
        self.game.date = date(2026, 7, 3)
        self.game.save()
        # 03:00 in London on the 4th: still the evening of the 3rd in Honolulu, already the 4th in Tokyo.
        with patch("django.utils.timezone.now", return_value=datetime(2026, 7, 4, 3, tzinfo=UTC)):
            for zone, today, answer in (("Pacific/Honolulu", "2026-07-03", 200), ("Asia/Tokyo", "2026-07-04", 400)):
                Team.objects.filter(pk=self.team.pk).update(time_zone=zone)
                page = self.as_(self.parent).get(f"/api/teams/{self.team.id}/page/").json()
                self.assertEqual((page["today"], page["team"]["time_zone"]), (today, zone))
                self.assertEqual(self.answer(self.parent, self.players[0]).status_code, answer)
                snack = self.act(self.parent, "snack", {"event": self.game.id, "bringing": True})
                self.assertEqual(snack.status_code, answer)

    def test_a_coach_sets_the_team_s_time_zone(self):
        client = self.as_(self.stranger)
        new = {"name": "Crabs", "coach_name": "Coach Jo"}
        # The server's, when none is sent.
        self.assertEqual(client.post("/api/teams/", new).json()["time_zone"], settings.TIME_ZONE)
        team = client.post("/api/teams/", {**new, "time_zone": "America/Chicago"}).json()
        self.assertEqual(team["time_zone"], "America/Chicago")
        for wrong in ("Mars/Olympus", "../../etc/passwd", "localtime"):
            self.assertEqual(client.patch(f"/api/teams/{team['id']}/", {"time_zone": wrong}).status_code, 400, wrong)
        self.assertEqual(client.patch(f"/api/teams/{team['id']}/", {"time_zone": "Asia/Tokyo"}).status_code, 200)

    def test_the_calendar_code_does_not_let_anyone_join(self):
        response = self.as_(self.stranger).post("/api/join/", {"code": self.team.calendar_code})
        self.assertEqual(response.status_code, 404)


class FamilyTests(TeamTestCase):
    def test_joining_needs_the_code_and_a_new_link_turns_off_the_old_one(self):
        old = self.team.invite_code
        self.assertEqual(self.as_(self.stranger).post("/api/join/", {"code": "guess"}).status_code, 404)
        self.act(self.coach, "new-link", {})
        self.team.refresh_from_db()
        client = self.as_(self.stranger)
        self.assertEqual(client.post("/api/join/", {"code": old}).status_code, 404)
        self.assertEqual(client.post("/api/join/", {"code": self.team.invite_code}).json(), {"id": self.team.id})
        self.assertEqual(self.team.members.get(user=self.stranger).role, Membership.FAMILY)

    def test_joining_again_keeps_a_coach_a_coach(self):
        self.as_(self.coach).post("/api/join/", {"code": self.team.invite_code})
        self.coach.refresh_from_db()
        self.assertTrue(self.coach.is_coach)

    def test_a_family_answers_only_for_its_own_child(self):
        page = self.answer(self.parent, self.players[0]).json()
        self.assertEqual(page["rotation"]["games"][0]["out"], [self.players[0].id])
        self.assertEqual(self.answer(self.parent, self.players[1]).status_code, 403)
        self.assertEqual(self.answer(self.parent, self.players[0], "").status_code, 200)
        self.assertFalse(Attendance.objects.exists())

    def test_only_a_coach_or_the_childs_own_family_says_who_is_coming(self):
        # A second coach, the assistant, answers for anyone, on any day.
        assistant = self.add("assistant", Membership.COACH)
        self.assertEqual(self.answer(assistant, self.players[1]).status_code, 200)
        self.assertEqual(self.answer(assistant, self.players[0], event=self.event(days=-1)).status_code, 200)
        # Another family, even one a coach has confirmed, can't answer for someone else's child.
        self.other.confirmed = True
        self.other.save()
        self.other.children.set(self.players[2:3])
        self.assertEqual(self.answer(self.other, self.players[0]).status_code, 403)
        # Someone who isn't on the team can't even see it.
        self.assertEqual(self.answer(self.stranger, self.players[0]).status_code, 404)
        self.assertEqual(Attendance.objects.filter(player=self.players[0], event=self.game).count(), 0)

    def test_past_and_started_games_are_closed_to_families(self):
        past = self.event(days=-1)
        self.assertEqual(self.answer(self.parent, self.players[0], event=past).status_code, 400)
        self.game.saved_quarters.create(number=1, done=True)
        self.assertEqual(self.answer(self.parent, self.players[0]).status_code, 400)
        self.assertEqual(self.answer(self.coach, self.players[0]).status_code, 200)

    def test_only_one_family_gets_a_snack_date(self):
        take = {"event": self.game.id, "bringing": True}
        game = self.act(self.parent, "snack", take).json()["events"][0]
        # The grown-up's name, and whose family they are, so a child's name is never mistaken for theirs.
        self.assertEqual((game["snack"], game["snack_for"]), ("Parent", [self.players[0].first_name]))
        self.assertEqual(self.act(self.other, "snack", take).status_code, 400)
        give_back = {**take, "bringing": False}
        self.assertEqual(self.act(self.other, "snack", give_back).status_code, 403)
        self.assertEqual(self.act(self.parent, "snack", give_back).json()["events"][0]["snack"], "")


class CoachTests(TeamTestCase):
    def quarter(self, playing, done=False, event=None, number=1):
        return self.as_(self.coach).post(
            f"/api/events/{(event or self.game).id}/quarter/",
            {"number": number, "playing": [p.id for p in playing], "done": done},
            format="json",
        )

    def saved(self):
        return list(self.game.saved_quarters.values_list("number", flat=True))

    def test_starting_a_team_makes_you_its_coach(self):
        team = self.as_(self.stranger).post("/api/teams/", {"name": "Crabs", "coach_name": "Coach Jo"}).json()
        self.assertEqual(self.client.get(f"/api/teams/{team['id']}/page/").json()["me"]["role"], "coach")

    def test_a_saved_quarter_is_kept(self):
        quarter = self.quarter(self.players[:4], done=True).json()["rotation"]["games"][0]["quarters"][0]
        self.assertEqual(quarter["on"], [p.id for p in self.players[:4]])
        self.assertTrue(quarter["done"])

    def test_a_bad_lineup_is_refused(self):
        self.assertEqual(self.quarter(self.players[:3]).status_code, 400)
        self.assertEqual(self.quarter([self.players[0]] * 4).status_code, 400)
        self.answer(self.parent, self.players[0])
        self.assertEqual(self.quarter(self.players[:4]).status_code, 400)
        self.assertEqual(self.quarter(self.players[:4], event=self.event(1, Event.PRACTICE)).status_code, 404)

    def test_an_absence_replans_quarters_that_were_not_played(self):
        self.quarter(self.players[:4])
        self.answer(self.parent, self.players[0])
        self.assertFalse(self.game.saved_quarters.exists())

    def test_an_absence_keeps_the_lineups_that_player_was_not_in(self):
        self.quarter(self.players[:4], number=1)
        self.quarter(self.players[2:], number=2)
        self.quarter(self.players[:4], number=3, done=True)
        page = self.answer(self.coach, self.players[0]).json()
        self.assertEqual(self.saved(), [2, 3])  # the played quarter is history, and stays
        second = page["rotation"]["games"][0]["quarters"][1]
        self.assertEqual((second["on"], second["rest"]), ([p.id for p in self.players[2:]], [self.players[1].id]))
        self.answer(self.coach, self.players[0], "coming")
        page = self.answer(self.coach, self.players[0], "").json()
        self.assertEqual(self.saved(), [2, 3])
        # Back at the game, so resting in the quarter that was set without them.
        self.assertEqual(page["rotation"]["games"][0]["quarters"][1]["rest"], [p.id for p in self.players[:2]])

    def test_a_lineup_that_is_too_small_once_someone_is_back_is_planned_again(self):
        for player in self.players[3:]:
            self.answer(self.coach, player)
        self.quarter(self.players[:3])
        self.answer(self.coach, self.players[5], "coming")
        self.assertEqual(self.saved(), [])

    def test_lineups_follow_the_roster_and_the_number_on_the_field(self):
        client = self.as_(self.coach)
        self.quarter(self.players[:4], number=1)
        self.quarter(self.players[2:], number=2)
        client.delete(f"/api/players/{self.players[5].id}/")
        self.assertEqual(self.saved(), [1])
        client.post("/api/players/", {"team": self.team.id, "first_name": "Gus"})
        client.patch(f"/api/teams/{self.team.id}/", {"name": "Sea Turtles 2"})
        self.assertEqual(self.saved(), [1])
        quarter = client.get(f"/api/teams/{self.team.id}/page/").json()["rotation"]["games"][0]["quarters"][0]
        self.assertEqual(len(quarter["on"] + quarter["rest"]), 6)  # the new player rests in the saved quarter
        client.patch(f"/api/teams/{self.team.id}/", {"players_on_field": 5})
        self.assertEqual(self.saved(), [])
        games = client.get(f"/api/teams/{self.team.id}/page/").json()["rotation"]["games"]
        self.assertEqual({len(q["on"]) for q in games[0]["quarters"]}, {5})

    def test_the_season_is_planned_again_only_when_something_changed(self):
        url = f"/api/teams/{self.team.id}/page/"
        with patch("teams.services.plan_season", wraps=services.plan_season) as plan:
            first = self.as_(self.coach).get(url).json()["rotation"]
            self.assertEqual(self.as_(self.parent).get(url).json()["rotation"], first)
            self.act(self.parent, "snack", {"event": self.game.id, "bringing": True})
            self.assertEqual(plan.call_count, 1)
            out = self.answer(self.parent, self.players[0]).json()["rotation"]
            self.assertEqual((plan.call_count, out["games"][0]["out"]), (2, [self.players[0].id]))
            self.quarter(self.players[1:5])
            self.assertEqual(plan.call_count, 3)
            changes = (
                lambda: self.client.delete(f"/api/players/{self.players[5].id}/"),
                lambda: self.client.patch(f"/api/teams/{self.team.id}/", {"players_on_field": 3}),
                lambda: self.event(days=10),
            )
            for count, change in enumerate(changes, 4):
                change()
                self.client.get(url)
                self.client.get(url)
                self.assertEqual(plan.call_count, count)

    def test_a_plan_is_kept_apart_from_the_sign_in_counts_and_goes_with_its_team(self):
        client, key = self.as_(self.coach), f"rotation-{self.team.id}"
        client.get(f"/api/teams/{self.team.id}/page/")
        self.assertIsNotNone(caches["plans"].get(key))
        self.assertIsNone(caches["default"].get(key))
        self.assertEqual(client.delete(f"/api/teams/{self.team.id}/").status_code, 204)
        self.assertIsNone(caches["plans"].get(key))

    def test_a_team_always_keeps_a_coach(self):
        self.assertEqual(self.act(self.coach, "leave", {}).status_code, 400)
        self.assertEqual(self.as_(self.coach).delete("/api/me/").status_code, 400)
        self.act(self.coach, "member", {"member": self.other.id, "role": "coach"})
        self.assertEqual(self.act(self.coach, "leave", {}).status_code, 204)

    def test_a_coach_can_schedule_every_practice_plan(self):
        call_command("load_library", verbosity=0)
        taken = self.event(days=7, kind=Event.PRACTICE)
        first = timezone.localdate()
        data = {"date": first, "start": "17:00", "end": "18:00", "arrive_minutes": 0, "location": "Sample Park"}
        self.assertEqual(self.act(self.parent, "season", data).status_code, 404)
        self.assertEqual(self.act(self.coach, "season", {**data, "end": "16:00"}).status_code, 400)
        self.assertEqual(self.act(self.coach, "season", data).status_code, 200)
        practices = self.team.events.filter(kind=Event.PRACTICE)
        self.assertEqual([p.plan.week for p in practices], list(range(1, 10)))
        self.assertEqual(practices.last().date, first + timedelta(weeks=8))
        self.assertIn(taken, practices)  # the practice already on that day was kept
        self.act(self.coach, "season", data)
        self.assertEqual(practices.count(), 9)

    def test_a_coach_picks_the_drills_for_a_practice(self):
        call_command("load_library", verbosity=0)
        practice = self.event(days=7, kind=Event.PRACTICE)
        url, drills = f"/api/events/{practice.id}/", ["free", "gate", "pin", "", "yard", "match", "match"]
        save = lambda who, value: self.as_(who).patch(url, {"drills": value}, format="json").status_code  # noqa: E731
        self.assertEqual(save(self.parent, drills), 404)
        for bad in (drills[:6], ["nothing"] * 7, [1] * 7, "gate", {"gate": 1}, None):
            self.assertEqual(save(self.coach, bad), 400, bad)
        self.assertEqual(save(self.coach, drills), 200)
        page = self.as_(self.parent).get(f"/api/teams/{self.team.id}/page/").json()
        self.assertEqual(next(e for e in page["events"] if e["id"] == practice.id)["drills"], drills)
        self.assertEqual(save(self.coach, []), 200)

    def test_a_coach_makes_plans_for_the_team(self):
        call_command("load_library", verbosity=0)
        favorites = PracticePlan.objects.last().id
        drills = ["free", "gate", "pin", "steal", "yard", "match", "match"]
        post = lambda who, **data: self.as_(who).post(  # noqa: E731
            "/api/plans/", {"team": self.team.id, "drills": drills, **data}, format="json"
        )
        self.assertEqual(post(self.parent, name="Ours").status_code, 400)
        self.assertEqual(post(self.coach).status_code, 400)  # a custom plan needs a name
        self.assertEqual(post(self.coach, name="Ours", drills=["nothing"] * 7).status_code, 400)
        custom = post(self.coach, name="Ours").json()["id"]
        first = post(self.coach, plan=favorites).json()["id"]
        self.assertEqual(post(self.coach, plan=favorites, drills=[""] * 7).json()["id"], first)
        self.assertEqual(self.as_(self.parent).delete(f"/api/plans/{custom}/").status_code, 404)

        practice = self.event(days=7, kind=Event.PRACTICE)
        url = f"/api/events/{practice.id}/"
        other = Team.objects.create(name="Other", coach_name="Coach Kim").plans.create(name="Theirs", drills=drills)
        self.assertEqual(self.as_(self.coach).patch(url, {"team_plan": other.id}).status_code, 400)
        self.assertEqual(self.as_(self.coach).patch(url, {"team_plan": custom}).status_code, 200)
        page = self.as_(self.parent).get(f"/api/teams/{self.team.id}/page/").json()
        self.assertEqual([p["name"] for p in page["plans"]], ["Ours", ""])
        self.assertEqual(self.as_(self.coach).delete(f"/api/plans/{custom}/").status_code, 204)
        practice.refresh_from_db()
        self.assertIsNone(practice.team_plan)

    def test_a_coach_makes_a_drill(self):
        card = {
            "team": self.team.id,
            "name": "Treasure Hunt",
            "setup": "the whole field.",
            "how": "Dribble home with a ball.",
            "cues": ["Tiny touches."],
            "picture": {"move": "relay", "cones": "none", "pinnies": "two", "say": "Go!"},
        }
        make = lambda who, **data: self.as_(who).post("/api/drills/", {**card, **data}, format="json")  # noqa: E731
        self.assertEqual(make(self.parent).status_code, 400)
        self.assertEqual(make(self.coach, picture={**card["picture"], "move": "fly"}).status_code, 400)
        drill = make(self.coach).json()
        url = f"/api/drills/{drill['id']}/"
        self.assertEqual(self.as_(self.parent).patch(url, {"name": "X"}).status_code, 404)
        self.assertEqual(self.as_(self.coach).patch(url, {"name": "Gold Rush"}).json()["name"], "Gold Rush")

        plan = {"team": self.team.id, "name": "Ours", "drills": ["free", drill["key"], "", "", "", "", "match"]}
        self.assertEqual(self.as_(self.coach).post("/api/plans/", plan, format="json").status_code, 201)
        theirs = Team.objects.create(name="Other", coach_name="Coach Lee")
        theirs.members.create(user=self.coach.user, role=Membership.COACH)
        response = self.as_(self.coach).post("/api/plans/", {**plan, "team": theirs.id}, format="json")
        self.assertEqual(response.status_code, 400)  # another team's drill
        self.assertEqual(self.act(self.parent, "favorite", {"drill": drill["key"], "favorite": True}).status_code, 200)

        self.assertEqual(self.as_(self.coach).delete(url).status_code, 204)
        page = self.as_(self.parent).get(f"/api/teams/{self.team.id}/page/").json()
        self.assertEqual((page["drills"], page["me"]["favorites"]), ([], []))
        self.assertEqual(page["plans"][0]["drills"], ["free", "", "", "", "", "", "match"])

    def test_paid_services_only_write_for_teams_on_the_list(self):
        def ask(who):
            return self.act(who, "draft", {"service": "claude", "idea": "a passing race"})

        writer = f"/api/teams/{self.team.id}/writer/"
        with patch("teams.drafts.ask_claude", return_value='{"name": "Zip"}') as claude:
            with self.settings(DEBUG=False, ANTHROPIC_API_KEY="secret-key", OPENAI_API_KEY="", AI_TEAMS=set()):
                self.assertEqual(self.as_(self.coach).get(writer).json()["services"], [])
                self.assertEqual(ask(self.coach).status_code, 400)
            with self.settings(DEBUG=False, ANTHROPIC_API_KEY="", OPENAI_API_KEY="", AI_TEAMS={self.team.id}):
                self.assertEqual(ask(self.coach).status_code, 400)
            claude.assert_not_called()
            with self.settings(DEBUG=False, ANTHROPIC_API_KEY="secret-key", OPENAI_API_KEY="", AI_TEAMS={self.team.id}):
                response = self.as_(self.coach).get(writer)
                self.assertEqual(response.json()["services"], ["claude"])
                self.assertNotIn("secret-key", response.content.decode())
                self.assertEqual(self.as_(self.parent).get(writer).status_code, 404)
                self.assertEqual(ask(self.parent).status_code, 404)
                self.assertEqual(ask(self.coach).json(), {"name": "Zip"})
                claude.return_value = "Sorry"
                self.assertEqual(ask(self.coach).status_code, 502)
                self.assertNotIn("Aria", str(claude.call_args))
                for _ in range(20):
                    last = ask(self.coach)
                self.assertEqual(last.status_code, 429)

    def test_a_coach_adds_a_roster_and_schedule_at_once(self):
        day = {"date": "2030-01-09", "start": "10:00", "end": "11:00", "arrive_minutes": 15, "location": "Sample Park"}
        game, practice = {**day, "kind": "game", "opponent": "Red Foxes"}, {**day, "kind": "practice", "date": "2030-01-11"}
        before = self.team.players.count(), self.team.events.count()
        send = lambda who, players, events: self.act(  # noqa: E731
            who, "import", {"players": [{"first_name": p} for p in players], "events": events}
        )
        self.assertEqual(send(self.parent, ["Zoe"], []).status_code, 404)
        bad = send(self.coach, ["Zoe"], [game, {**practice, "end": "09:00"}])
        self.assertEqual(bad.json(), ["2030-01-11: It has to end after it starts."])
        self.assertEqual(send(self.coach, ["Zoe", "Zoe"], []).status_code, 400)
        self.assertEqual((self.team.players.count(), self.team.events.count()), before)  # all or nothing
        elsewhere = Team.objects.create(name="Other", coach_name="Coach Lee")
        page = send(self.coach, ["Zoe"], [game, {**practice, "team": elsewhere.id}]).json()
        self.assertEqual((len(page["players"]), len(page["events"])), (before[0] + 1, before[1] + 2))
        self.assertEqual(elsewhere.events.count(), 0)

    def test_an_import_asks_the_database_about_twice_a_player_and_once_for_all_the_days(self):
        call_command("load_library", verbosity=0)
        drills = ["free", "gate", "pin", "steal", "yard", "match", "match"]
        day = {"start": "10:00", "end": "11:00", "location": "Sample Park"}
        players = [{"first_name": f"Kid {n}"} for n in range(15)]
        events = [
            {**day, "date": f"2030-{1 + n // 28:02d}-{1 + n % 28:02d}", "kind": "practice", "drills": drills}
            if n % 2 else {**day, "date": f"2030-{1 + n // 28:02d}-{1 + n % 28:02d}", "kind": "game"}
            for n in range(80)
        ]
        with CaptureQueriesContext(connection) as queries:
            page = self.act(self.coach, "import", {"players": players, "events": events}).json()
        self.assertEqual((len(page["players"]), len(page["events"])), (6 + 15, 1 + 80))
        # Each player: the name check and the insert. The days go in one insert. The rest is the same for any
        # import: the coach check, the lock, the limits, the drill menu, the lineups and the page. It was 492.
        self.assertLessEqual(len(queries), 2 * len(players) + 30)
        practice = next(e for e in page["events"] if e["kind"] == "practice")
        self.assertEqual(practice["drills"], drills)
        bad = self.act(self.coach, "import", {"players": [], "events": [{**events[1], "drills": ["nope"] * 7}]})
        self.assertEqual(bad.json(), ["2030-01-02: That drill isn't in the menu."])

    def test_the_team_page_is_never_kept_whichever_change_sent_it(self):
        client = self.as_(self.coach)
        playing = {"number": 1, "playing": [p.id for p in self.players[:4]]}
        for response in (
            client.get(f"/api/teams/{self.team.id}/page/"),
            self.answer(self.coach, self.players[5]),
            client.post(f"/api/events/{self.game.id}/quarter/", playing, format="json"),
            client.post(f"/api/events/{self.game.id}/replan/"),
            self.act(self.coach, "new-link", {}),
            self.act(self.coach, "member", {"member": self.other.id, "role": "remove"}),
        ):
            self.assertEqual((response.status_code, response["Cache-Control"]), (200, "private, no-store"))

    def test_everyone_keeps_their_own_favorite_drills(self):
        url = f"/api/teams/{self.team.id}/favorite/"
        favorite = lambda user, drill, on: self.as_(user).post(url, {"drill": drill, "favorite": on}, format="json")
        self.assertEqual(favorite(self.parent, "nothing", True).status_code, 400)
        favorite(self.parent, "match", True)
        favorite(self.parent, "match", True)
        self.assertEqual(favorite(self.parent, "free", True).json()["me"]["favorites"], ["match", "free"])
        self.assertEqual(favorite(self.parent, "match", False).json()["me"]["favorites"], ["free"])
        page = self.as_(self.coach).get(f"/api/teams/{self.team.id}/page/").json()
        self.assertEqual(page["me"]["favorites"], [])

    def test_an_event_has_to_end_after_it_starts(self):
        response = self.as_(self.coach).patch(f"/api/events/{self.game.id}/", {"end": "09:00"})
        self.assertEqual(response.status_code, 400)


@override_settings(ACCOUNT_RATE_LIMITS=False)
class AccountTests(APITestCase):
    def post(self, path, data):
        return self.client.post(f"/_allauth/browser/v1/auth/{path}", data, format="json")

    def code(self):
        return next(w for w in mail.outbox[-1].body.split() if len(w.replace("-", "")) >= 6 and w.isupper())

    def test_sign_up_with_email_then_reset_the_password(self):
        email = "new@example.com"
        self.assertEqual(self.post("signup", {"email": email, "password": "blue-kite-41"}).status_code, 401)
        self.assertIsNone(self.client.get("/api/start/").json()["me"])
        self.assertEqual(self.post("email/verify", {"key": self.code()}).status_code, 200)
        self.assertEqual(self.client.get("/api/start/").json()["me"]["email"], email)
        self.assertTrue(EmailAddress.objects.get(email=email).verified)

        self.client.delete("/_allauth/browser/v1/auth/session")
        self.assertIsNone(self.client.get("/api/start/").json()["me"])
        self.post("password/request", {"email": email})
        self.post("password/reset", {"key": self.code(), "password": "green-kite-42"})
        self.assertEqual(self.post("login", {"email": email, "password": "green-kite-42"}).status_code, 200)

    def test_the_library_needs_no_account(self):
        self.assertEqual(self.client.get("/api/library/").status_code, 200)
