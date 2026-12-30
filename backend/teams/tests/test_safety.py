"""Limits and guards: who can sign up, how much a team can hold, and input that used to crash the server."""

import json
import os
import subprocess
import sys
import tempfile
from datetime import date, time, timedelta
from io import StringIO
from pathlib import Path
from unittest.mock import MagicMock, patch

from allauth.account.models import EmailAddress
from django.apps import apps
from django.conf import settings
from django.contrib.auth.models import User
from django.core import mail
from django.core.cache import cache, caches
from django.core.management import call_command
from django.core.management.base import CommandError
from django.test import SimpleTestCase, override_settings
from django.utils import timezone
from rest_framework.exceptions import PermissionDenied
from rest_framework.test import APITestCase
from rest_framework.throttling import ScopedRateThrottle, UserRateThrottle

from library.management.commands import load_library
from library.models import Drill, PracticePlan, Shape, Skill
from teams import drafts, services
from teams.accounts import SocialAccountAdapter
from teams.models import Attendance, DraftDay, Event, Membership, Team

from .test_api import TeamTestCase

BACKEND = settings.BASE_DIR
DAY = {"date": "2030-01-09", "start": "10:00", "end": "11:00", "arrive_minutes": 15, "location": "Sample Park"}
CARD = {
    "name": "Treasure Hunt",
    "setup": "the whole field.",
    "how": "Dribble home with a ball.",
    "cues": ["Tiny touches."],
    "picture": {"move": "relay", "cones": "none", "pinnies": "two", "say": "Go!"},
}


def production(code, **env):
    """Run a few lines with the settings a host would have. Settings are worked out once, when they load."""
    blank = dict.fromkeys(("BREVO_API_KEY", "CLIENT_IP_HEADER", "VERCEL", "SIGNUP", "ALLOW_UNVERIFIED_SIGNUP"), "")
    env = {**os.environ, **blank, "DEBUG": "0", "SECRET_KEY": "x", "DATABASE_URL": "postgres://never-connected/none", **env}
    return subprocess.run([sys.executable, "-c", code], cwd=BACKEND, env=env, capture_output=True, text=True)


class ProductionSettingsTests(SimpleTestCase):
    def signup_open(self, **env):
        result = production("from config import settings as s; print(s.SIGNUP_OPEN)", **env)
        return result.stdout.strip() or result.stderr

    def test_sign_up_with_a_password_needs_working_email(self):
        self.assertEqual(self.signup_open(), "False")
        self.assertEqual(self.signup_open(BREVO_API_KEY="key"), "True")
        self.assertEqual(self.signup_open(ALLOW_UNVERIFIED_SIGNUP="1"), "True")
        self.assertEqual(self.signup_open(BREVO_API_KEY="key", SIGNUP="closed"), "False")
        self.assertEqual(self.signup_open(ALLOW_UNVERIFIED_SIGNUP="1", SIGNUP="closed"), "False")
        self.assertIn("SIGNUP must be open or closed", self.signup_open(SIGNUP="maybe"))

    def test_a_host_without_a_database_address_does_not_start(self):
        result = production("from config import settings", DATABASE_URL="")
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("Set DATABASE_URL", result.stderr)
        self.assertEqual(production("from config import settings").returncode, 0)

    def test_errors_and_warnings_reach_stderr(self):
        code = (
            "import django, logging; django.setup()\n"
            "try:\n    1 / 0\n"
            "except ZeroDivisionError:\n"
            "    logging.getLogger('django.request').error('Internal Server Error: /x', exc_info=True)\n"
            "logging.getLogger('teams.drafts').warning('a warning from the app')\n"
        )
        result = production(code, DJANGO_SETTINGS_MODULE="config.settings")
        self.assertEqual(result.returncode, 0, result.stderr)
        for expected in ("Internal Server Error: /x", "ZeroDivisionError", "a warning from the app", "CLIENT_IP_HEADER"):
            self.assertIn(expected, result.stderr)
        quiet = production(code, DJANGO_SETTINGS_MODULE="config.settings", CLIENT_IP_HEADER="X-Real-IP")
        self.assertNotIn("CLIENT_IP_HEADER", quiet.stderr)

    def test_a_missing_address_header_is_only_a_warning_online(self):
        with self.settings(DEBUG=True, CLIENT_IP_HEADER=""), self.assertNoLogs("teams.apps"):
            apps.get_app_config("teams").ready()
        with self.settings(DEBUG=False, CLIENT_IP_HEADER=""), self.assertLogs("teams.apps", "WARNING"):
            apps.get_app_config("teams").ready()

    def test_a_database_address_that_is_not_pooled_is_a_warning_on_vercel(self):
        self.assertEqual(settings.DATABASES["default"]["CONN_MAX_AGE"], 60)
        online = {"DEBUG": False, "ON_VERCEL": True, "CLIENT_IP_HEADER": "X-Real-IP"}
        direct, pooled = "ep-sample-123.us-east-1.aws.neon.tech", "ep-sample-123-pooler.us-east-1.aws.neon.tech"
        with self.settings(**online), patch.dict(settings.DATABASES["default"], HOST=direct):
            with self.assertLogs("teams.apps", "WARNING") as logs:
                apps.get_app_config("teams").ready()
            self.assertIn("-pooler", logs.output[0])
            self.assertNotIn(direct, logs.output[0])  # never the address
        with self.settings(**online), patch.dict(settings.DATABASES["default"], HOST=pooled), self.assertNoLogs("teams.apps"):
            apps.get_app_config("teams").ready()
        with self.settings(**{**online, "ON_VERCEL": False}), patch.dict(settings.DATABASES["default"], HOST=direct):
            with self.assertNoLogs("teams.apps"):
                apps.get_app_config("teams").ready()

    def test_built_files_are_kept_and_the_manifest_has_its_type(self):
        self.assertTrue(settings.WHITENOISE_IMMUTABLE_FILE_TEST("/app/dist/assets/index-abc.js", "/assets/index-abc.js"))
        self.assertFalse(settings.WHITENOISE_IMMUTABLE_FILE_TEST("/app/dist/sw.js", "/sw.js"))
        self.assertEqual(settings.WHITENOISE_MIMETYPES[".webmanifest"], "application/manifest+json")

    def test_playing_time_plans_cannot_push_out_the_sign_in_counts(self):
        online = json.loads(production("import json; from config import settings as s; print(json.dumps(s.CACHES))").stdout)
        self.assertEqual({c["BACKEND"] for c in online.values()}, {"django.core.cache.backends.db.DatabaseCache"})
        self.assertNotEqual(online["default"]["LOCATION"], online["plans"]["LOCATION"])
        self.assertGreaterEqual(online["default"]["OPTIONS"]["MAX_ENTRIES"], 10000)
        self.assertEqual(services.A_DAY, 24 * 60 * 60)

    def test_every_signed_in_request_has_a_rate(self):
        rest = settings.REST_FRAMEWORK
        self.assertIn("rest_framework.throttling.UserRateThrottle", rest["DEFAULT_THROTTLE_CLASSES"])
        self.assertLessEqual({"user", "join", "create", "import"}, set(rest["DEFAULT_THROTTLE_RATES"]))


@override_settings(ACCOUNT_RATE_LIMITS=False)
class SignUpTests(APITestCase):
    def post(self, path, data):
        return self.client.post(f"/_allauth/browser/v1/auth/{path}", data, format="json")

    def test_closed_sign_up_refuses_new_accounts_but_not_ones_the_server_made(self):
        self.assertTrue(self.client.get("/api/start/").json()["signup_open"])
        with self.settings(SIGNUP_OPEN=False):
            self.assertFalse(self.client.get("/api/start/").json()["signup_open"])
            self.assertEqual(self.post("signup", {"email": "new@example.com", "password": "blue-kite-41"}).status_code, 403)
            self.assertFalse(User.objects.exists())
            user = User.objects.create_user("demo", email="demo@example.com", password="blue-kite-41")
            EmailAddress.objects.create(user=user, email=user.email, verified=True, primary=True)
            # An address that has an account gets the same answer as one that doesn't, so nobody can find out who is here.
            taken = self.post("signup", {"email": user.email, "password": "green-kite-42"})
            unknown = self.post("signup", {"email": "nobody@example.com", "password": "green-kite-42"})
            self.assertEqual((taken.status_code, taken.json()), (403, unknown.json()))
            self.assertEqual(taken.json()["errors"][0]["message"], "New accounts are closed on this site.")
            self.assertEqual(User.objects.count(), 1)
            self.assertEqual(self.post("login", {"email": user.email, "password": "blue-kite-41"}).status_code, 200)
            self.assertEqual(self.client.get("/api/start/").json()["me"]["email"], user.email)

    def test_resetting_a_password_nobody_has_sends_nothing_and_looks_the_same(self):
        user = User.objects.create_user("known", email="known@example.com", password="blue-kite-41")
        EmailAddress.objects.create(user=user, email=user.email, verified=True, primary=True)
        known = self.post("password/request", {"email": user.email})
        unknown = self.post("password/request", {"email": "nobody@example.com"})  # this used to be a server error
        self.assertEqual((known.status_code, unknown.status_code), (401, 401))
        self.assertEqual([m.to for m in mail.outbox], [[user.email]])

    def test_google_sign_up_follows_the_switch_not_the_email_setup(self):
        google = {"google": {}}
        with self.settings(SIGNUP="open", SIGNUP_OPEN=False):
            self.assertTrue(SocialAccountAdapter().is_open_for_signup(None, None))
            # The sign-in page is told, so it doesn't say accounts are closed next to a Google button that makes one.
            with self.settings(SOCIALACCOUNT_PROVIDERS=google):
                start = self.client.get("/api/start/").json()
                self.assertEqual((start["signup_open"], start["provider_signup_open"]), (False, True))
            self.assertFalse(self.client.get("/api/start/").json()["provider_signup_open"])  # no button, no way in
        with self.settings(SIGNUP="closed", SIGNUP_OPEN=False, SOCIALACCOUNT_PROVIDERS=google):
            self.assertFalse(SocialAccountAdapter().is_open_for_signup(None, None))
            self.assertFalse(self.client.get("/api/start/").json()["provider_signup_open"])

    def test_an_address_cannot_be_changed_where_it_cannot_be_checked(self):
        user = User.objects.create_user("known", email="known@example.com", password="blue-kite-41")
        EmailAddress.objects.create(user=user, email=user.email, verified=True, primary=True)
        self.client.force_login(user)
        url = "/_allauth/browser/v1/account/email"
        with self.settings(EMAIL_WORKS=False):
            # This used to be a server error that kept the unchecked address anyway.
            self.assertEqual(self.client.post(url, {"email": "someone.else@example.com"}, format="json").status_code, 403)
            primary = {"email": "someone.else@example.com", "primary": True}
            self.assertEqual(self.client.patch(url, primary, format="json").status_code, 403)
            self.assertEqual(self.client.get(url).status_code, 200)
        self.assertEqual(list(EmailAddress.objects.values_list("email", flat=True)), [user.email])
        self.assertEqual(self.client.post(url, {"email": "mine.too@example.com"}, format="json").status_code, 200)
        self.assertEqual([m.to for m in mail.outbox], [["mine.too@example.com"]])


class AdminSignInTests(APITestCase):
    def test_guessing_the_admin_password_is_stopped(self):
        cache.clear()
        User.objects.create_superuser("owner", password="blue-kite-41")
        guess = lambda password, name="owner": self.client.post("/admin/login/", {"username": name, "password": password})  # noqa: E731
        for _ in range(5):
            self.assertEqual(guess("wrong").status_code, 200)
        self.assertEqual(guess("blue-kite-41").status_code, 429)  # even the right one, until the wait is over
        cache.clear()
        self.assertEqual(guess("blue-kite-41").status_code, 302)

    def test_spaces_around_the_name_do_not_buy_more_tries(self):
        cache.clear()
        User.objects.create_superuser("owner", password="blue-kite-41")
        guess = lambda name, password: self.client.post("/admin/login/", {"username": name, "password": password})  # noqa: E731
        # The sign-in form reads all of these as "owner", so they share its count.
        for name in ("owner", "owner ", "  owner", "OWNER   ", "\uff4f\uff57\uff4e\uff45\uff52"):
            self.assertEqual(guess(name, "wrong").status_code, 200, name)
        self.assertEqual(guess("owner      ", "blue-kite-41").status_code, 429)
        cache.clear()
        self.assertEqual(guess("owner      ", "blue-kite-41").status_code, 302)


class LimitTests(TeamTestCase):
    def post(self, path, data):
        return self.as_(self.coach).post(f"/api/{path}/", {"team": self.team.id, **data}, format="json")

    def test_a_team_holds_only_so_many_players(self):
        with self.settings(MAX_PLAYERS_PER_TEAM=7):
            self.assertEqual(self.post("players", {"first_name": "Gus"}).status_code, 201)
            full = self.post("players", {"first_name": "Hana"})
            self.assertEqual(full.status_code, 400)
            self.assertIn("A team can have 7 players", str(full.json()))
            rename = self.as_(self.coach).patch(f"/api/players/{self.players[0].id}/", {"first_name": "Ari"})
            self.assertEqual(rename.status_code, 200)
        with self.settings(MAX_PLAYERS_PER_TEAM=8):
            many = self.act(self.coach, "import", {"players": [{"first_name": "Hana"}, {"first_name": "Ivo"}], "events": []})
            self.assertEqual(many.json(), ["Ivo: A team can have 8 players. Remove one first."])
            self.assertEqual(self.team.players.count(), 7)  # all or nothing

    def test_a_team_holds_only_so_many_games_and_practices(self):
        with self.settings(MAX_EVENTS_PER_TEAM=2):
            self.assertEqual(self.post("events", {**DAY, "kind": "game"}).status_code, 201)
            self.assertEqual(self.post("events", {**DAY, "kind": "game"}).status_code, 400)
            many = self.act(self.coach, "import", {"players": [], "events": [{**DAY, "kind": "practice"}]})
            self.assertIn("A team can have 2 games and practices", many.json()[0])
            change = self.as_(self.coach).patch(f"/api/events/{self.game.id}/", {"note": "Bring water"})
            self.assertEqual(change.status_code, 200)
        call_command("load_library", verbosity=0)
        with self.settings(MAX_EVENTS_PER_TEAM=5):
            season = self.act(self.coach, "season", {**DAY, "arrive_minutes": 0})
            self.assertEqual(season.status_code, 400)
            self.assertEqual(self.team.events.count(), 2)  # all or nothing

    def test_a_person_coaches_only_so_many_teams(self):
        with self.settings(MAX_TEAMS_PER_COACH=2):
            make = lambda: self.as_(self.coach).post("/api/teams/", {"name": "Crabs", "coach_name": "Coach Jo"})  # noqa: E731
            self.assertEqual(make().status_code, 201)
            self.assertIn("You can coach 2 teams", str(make().json()))
            self.assertEqual(self.as_(self.coach).patch(f"/api/teams/{self.team.id}/", {"name": "Sea Stars"}).status_code, 200)

    def test_a_team_holds_only_so_many_drills_and_plans_of_its_own(self):
        call_command("load_library", verbosity=0)
        drills = ["free", "gate", "pin", "steal", "yard", "match", "match"]
        with self.settings(MAX_DRILLS_PER_TEAM=1, MAX_PLANS_PER_TEAM=1):
            self.assertEqual(self.post("drills", CARD).status_code, 201)
            self.assertIn("1 drills of its own", str(self.post("drills", CARD).json()))
            week = PracticePlan.objects.first().id
            self.assertEqual(self.post("plans", {"plan": week, "drills": drills}).status_code, 201)
            self.assertEqual(self.post("plans", {"plan": week, "drills": drills}).status_code, 201)  # replaces it
            self.assertIn("1 plans of its own", str(self.post("plans", {"name": "Ours", "drills": drills}).json()))

    def test_making_things_and_everything_else_have_request_rates(self):
        with patch.object(ScopedRateThrottle, "THROTTLE_RATES", {"create": "2/min", "import": "1/min"}):
            codes = [self.post("players", {"first_name": name}).status_code for name in ("Gus", "Hana", "Ivo")]
            self.assertEqual(codes, [201, 201, 429])
            empty = {"players": [], "events": []}
            self.assertEqual([self.act(self.coach, "import", empty).status_code for _ in range(2)], [200, 429])
        cache.clear()
        with patch.object(UserRateThrottle, "THROTTLE_RATES", {"user": "3/min"}):
            page = f"/api/teams/{self.team.id}/page/"
            self.assertEqual([self.as_(self.parent).get(page).status_code for _ in range(4)], [200, 200, 200, 429])
            self.assertEqual(self.as_(self.other).get(page).status_code, 200)  # each person has their own count


class BadInputTests(TeamTestCase):
    """Each of these used to be a server error."""

    def test_a_season_that_is_not_an_object(self):
        for body in ([1, 2], [], "soon"):
            self.assertEqual(self.act(self.coach, "season", body).status_code, 400, body)

    def test_a_season_at_the_end_of_time(self):
        call_command("load_library", verbosity=0)
        response = self.act(self.coach, "season", {**DAY, "date": "9999-12-30"})
        self.assertEqual(response.json(), {"date": ["Pick a year between 2000 and 2100."]})

    def test_children_with_numbers_no_database_can_hold(self):
        for children in ([10**30, -1], [2**40], [0]):
            self.assertEqual(self.act(self.parent, "children", {"children": children}).status_code, 400, children)
        for action, data in (
            ("attendance", {"event": 10**30, "player": self.players[0].id, "status": "coming"}),
            ("snack", {"event": 10**30, "bringing": True}),
            ("member", {"member": 10**30, "role": "coach"}),
        ):
            self.assertEqual(self.act(self.coach, action, data).status_code, 400, action)

    def test_an_event_that_broke_the_calendar_feed(self):
        client = self.as_(self.coach)
        event = {**DAY, "team": self.team.id, "kind": "game"}
        self.assertEqual(client.post("/api/events/", {**event, "date": "0001-01-01"}, format="json").status_code, 400)
        self.assertEqual(client.post("/api/events/", {**event, "arrive_minutes": 65000}, format="json").status_code, 400)
        self.assertEqual(client.patch(f"/api/events/{self.game.id}/", {"date": "0001-01-01"}).status_code, 400)
        early = {**event, "date": "2000-01-01", "start": "00:05", "end": "00:10", "arrive_minutes": 240}
        self.assertEqual(client.post("/api/events/", early, format="json").status_code, 201)
        self.client.force_authenticate(None)
        feed = self.client.get(f"/api/calendar/{self.team.calendar_code}.ics")
        self.assertEqual(feed.status_code, 200)
        self.assertIn("Arrive by", feed.content.decode())

    def test_a_day_saved_before_days_were_checked_is_left_out_of_the_feed(self):
        # The first of these took the whole feed down, for every family following it.
        for day, zone in ((date(1, 1, 1), "Asia/Tokyo"), (date(9999, 12, 31), "Pacific/Honolulu")):
            Team.objects.filter(pk=self.team.pk).update(time_zone=zone)
            self.team.events.create(
                kind=Event.GAME, date=day, start=time(0, 5), end=time(23, 55), arrive_minutes=32767, location="Sample Park"
            )
            feed = self.client.get(f"/api/calendar/{self.team.calendar_code}.ics")
            self.assertEqual(feed.status_code, 200)
            self.assertEqual(feed.content.decode().count("BEGIN:VEVENT"), 1)  # the team's real game is still there
            self.assertIn(f"UID:event-{self.game.id}-", feed.content.decode())

    def test_part_of_a_picture_keeps_the_rest(self):
        client = self.as_(self.coach)
        drill = client.post("/api/drills/", {**CARD, "team": self.team.id}, format="json").json()
        changed = client.patch(f"/api/drills/{drill['id']}/", {"picture": {"move": "chase"}}, format="json")
        self.assertEqual(changed.status_code, 200)
        whole = {**CARD["picture"], "move": "chase"}
        self.assertEqual(changed.json()["picture"], whole)
        self.assertEqual(self.as_(self.parent).get(f"/api/teams/{self.team.id}/page/").json()["drills"][0]["picture"], whole)
        client = self.as_(self.coach)
        unknown = client.patch(f"/api/drills/{drill['id']}/", {"picture": {"move": "fly"}}, format="json")
        self.assertEqual(unknown.status_code, 400)
        broken = self.team.drills.create(name="Old", setup="x", how="y", picture={"move": "relay"})  # saved before the fix
        mended = client.patch(f"/api/drills/{broken.id}/", {"picture": {"say": "Go!"}}, format="json")
        self.assertEqual(mended.json(), {"picture": ["Send the whole picture: move, cones, pinnies and say."]})

    def test_two_players_with_one_first_name(self):
        client = self.as_(self.coach)
        again = client.post("/api/players/", {"team": self.team.id, "first_name": "aria"})
        self.assertEqual(
            again.json(), {"non_field_errors": ["There is already a Aria on this team. Add a last initial, like aria B."]}
        )
        many = self.act(self.coach, "import", {"players": [{"first_name": "Zoe"}, {"first_name": "ZOE"}], "events": []})
        self.assertEqual(many.json(), ["ZOE: There is already a Zoe on this team. Add a last initial, like ZOE B."])
        url = f"/api/players/{self.players[0].id}/"
        self.assertEqual(client.patch(url, {"first_name": "Beck"}).status_code, 400)
        self.assertEqual(client.patch(url, {"first_name": "ARIA"}).status_code, 200)  # their own name
        self.assertEqual(client.post("/api/players/", {"team": self.team.id, "first_name": "Aria B"}).status_code, 201)


class MemberTests(TeamTestCase):
    def test_removing_someone_turns_off_the_links_they_had(self):
        invite, calendar = self.team.invite_code, self.team.calendar_code
        promoted = self.act(self.coach, "member", {"member": self.other.id, "role": "coach"}).json()
        self.assertFalse(promoted["links_changed"])
        self.assertEqual(promoted["team"]["invite_code"], invite)
        removed = self.act(self.coach, "member", {"member": self.parent.id, "role": "remove"}).json()
        self.assertTrue(removed["links_changed"])
        self.assertNotIn(removed["team"]["invite_code"], (invite, calendar))
        self.assertNotEqual(removed["team"]["calendar_path"], f"/api/calendar/{calendar}.ics")
        client = self.as_(self.parent)
        self.assertEqual(client.post("/api/join/", {"code": invite}).status_code, 404)
        self.assertEqual(client.get(f"/api/teams/{self.team.id}/page/").status_code, 404)
        self.client.force_authenticate(None)
        self.assertEqual(self.client.get(f"/api/calendar/{calendar}.ics").status_code, 404)
        self.assertEqual(self.client.get(removed["team"]["calendar_path"]).status_code, 200)

    def test_a_family_claims_a_few_children_and_a_coach_can_undo_it(self):
        ids = [p.id for p in self.players]
        with self.settings(MAX_CHILDREN_PER_FAMILY=4):
            many = self.act(self.other, "children", {"children": ids})
            self.assertEqual(many.json(), ["You can pick up to 4 children. Ask your coach if you have more on the team."])
            self.assertEqual(self.act(self.other, "children", {"children": ids[:4]}).json()["me"]["children"], ids[:4])
        meddle = self.act(self.other, "children", {"children": [], "member": self.parent.id})
        self.assertEqual(meddle.status_code, 403)
        self.assertEqual(self.parent.children.count(), 1)
        page = self.act(self.coach, "children", {"children": ids[:1], "member": self.other.id}).json()
        self.assertEqual(next(m for m in page["members"] if m["id"] == self.other.id)["children"], ids[:1])
        self.assertEqual(page["me"]["children"], [])
        self.assertEqual(self.answer(self.other, self.players[1]).status_code, 403)  # no longer theirs
        self.assertEqual(self.act(self.coach, "children", {"children": ids, "member": self.other.id}).status_code, 200)
        theirs = Team.objects.create(name="Other", coach_name="Coach Lee").members.create(user=self.stranger)
        self.assertEqual(self.act(self.coach, "children", {"children": [], "member": theirs.id}).status_code, 404)

    def test_a_family_answers_only_once_a_coach_has_agreed_to_its_players(self):
        ids = [p.id for p in self.players]
        services.save_quarter(self.game, 1, ids[:4], False)
        # Anyone with the invite link can join and pick. Picking four, then the other two, used to reach the whole team.
        self.as_(self.stranger).post("/api/join/", {"code": self.team.invite_code})
        joined = self.team.members.get(user=self.stranger)
        for batch in (ids[:4], ids[4:]):
            page = self.act(joined, "children", {"children": batch}).json()
            self.assertEqual((page["me"]["children"], page["me"]["confirmed"]), (batch, False))
            for player in self.players:
                self.assertEqual(self.answer(joined, player).status_code, 403)
        self.assertFalse(Attendance.objects.exists())
        self.assertEqual(self.game.saved_quarters.count(), 1)  # the coach's lineup is untouched
        # Leaving and joining again doesn't help either.
        self.act(joined, "leave", {})
        self.as_(self.stranger).post("/api/join/", {"code": self.team.invite_code})
        joined = self.team.members.get(user=self.stranger)
        self.act(joined, "children", {"children": ids[4:]})
        self.assertEqual(self.answer(joined, self.players[4]).status_code, 403)

        # The coach sees who is waiting, and agrees to one of the two.
        members = self.as_(self.coach).get(f"/api/teams/{self.team.id}/page/").json()["members"]
        self.assertEqual([m["id"] for m in members if m["children"] and not m["confirmed"]], [joined.id])
        self.act(self.coach, "children", {"children": ids[4:5], "member": joined.id})
        self.assertEqual(self.answer(joined, self.players[4]).status_code, 200)
        self.assertEqual(self.answer(joined, self.players[5]).status_code, 403)
        # Taking a player off your own list needs no coach. Adding one does, and until then nothing is answered.
        self.assertTrue(self.act(joined, "children", {"children": []}).json()["me"]["confirmed"])
        self.assertTrue(self.act(self.parent, "children", {"children": ids[:1]}).json()["me"]["confirmed"])
        self.assertFalse(self.act(self.parent, "children", {"children": ids[:2]}).json()["me"]["confirmed"])
        self.assertFalse(self.act(self.parent, "children", {"children": ids[:1]}).json()["me"]["confirmed"])
        self.assertEqual(self.answer(self.parent, self.players[0]).status_code, 403)
        self.assertEqual(self.answer(self.coach, self.players[0]).status_code, 200)  # a coach answers for anyone

    def test_a_coach_who_was_just_demoted_cannot_change_anyone(self):
        second = self.add("second", Membership.COACH)
        stale = Membership.objects.select_related("team").get(pk=second.pk)  # read before the demotion landed
        self.act(self.coach, "member", {"member": second.id, "role": "family"})
        with self.assertRaises(PermissionDenied):
            services.change_member(stale, self.coach, "family")
        self.coach.refresh_from_db()
        self.assertTrue(self.coach.is_coach)
        services.leave(stale)  # as a family member now, so the last coach stays
        self.assertEqual(self.act(self.coach, "leave", {}).status_code, 400)
        self.assertEqual(self.act(self.coach, "member", {"member": self.coach.id, "role": "family"}).status_code, 403)


class DraftLimitTests(TeamTestCase):
    def ask(self, who):
        return self.act(who, "draft", {"service": "claude", "idea": "a passing race"})

    def test_a_team_shares_one_count_of_paid_cards_a_day(self):
        second = self.add("second", Membership.COACH)
        on = dict(DEBUG=False, ANTHROPIC_API_KEY="secret-key", OPENAI_API_KEY="", AI_TEAMS={self.team.id})
        on["DRAFTS_PER_TEAM_PER_DAY"] = 2
        with patch("teams.drafts.ask_claude", return_value='{"name": "Zip"}') as claude, self.settings(**on):
            self.assertEqual(self.ask(self.coach).status_code, 200)
            self.assertEqual(self.ask(second).status_code, 200)
            cache.clear()  # what a restart forgets
            refused = self.ask(second)
            self.assertEqual(refused.status_code, 429)
            self.assertIn("used its 2 cards for today", refused.json()["detail"])
            self.assertEqual(claude.call_count, 2)
            DraftDay.objects.update(day=timezone.localdate() - timedelta(days=1))
            self.assertEqual(self.ask(self.coach).status_code, 200)
            self.assertEqual(self.act(self.coach, "draft", {"service": "nothing", "idea": "x"}).status_code, 400)
            self.assertEqual(DraftDay.objects.get(day=timezone.localdate()).count, 1)  # a refused one isn't counted

    def test_claude_is_asked_for_a_real_model_and_a_card_sized_answer(self):
        self.assertEqual(settings.ANTHROPIC_MODEL, os.getenv("ANTHROPIC_MODEL") or "claude-opus-5-5")
        reply = MagicMock(stop_reason="end_turn", content=[MagicMock(type="text", text=json.dumps({"name": "Zip"}))])
        with patch("anthropic.Anthropic") as client:
            client.return_value.beta.messages.create.return_value = reply
            self.assertEqual(drafts.draft(self.team, "claude", "a passing race"), {"name": "Zip"})
        asked = client.return_value.beta.messages.create.call_args.kwargs
        self.assertEqual((asked["model"], asked["max_tokens"]), (settings.ANTHROPIC_MODEL, drafts.MAX_TOKENS))
        self.assertLessEqual(drafts.MAX_TOKENS, 3000)


class LibraryTests(TeamTestCase):
    def test_loading_again_removes_what_left_the_file(self):
        call_command("load_library", verbosity=0)
        before = Drill.objects.count(), Skill.objects.count(), Shape.objects.count(), PracticePlan.objects.count()
        Drill.objects.create(key="dropped", name="Dropped", setup="x", how="y")
        Skill.objects.create(key="dropped", name="Dropped", cue="x", why="y", fix="z")
        Shape.objects.create(key="dropped", group="offense", name="Dropped", how="x", setup="y", when="z", fourth="w")
        week = PracticePlan.objects.create(week=99, skill="Dropped", tip="x", question="y", match_learning="z")
        week.activities.create(drill=Drill.objects.get(key="dropped"), order=1, learning="x")
        drills = ["free", "dropped", "gate", "", "", "", "match"]
        practice = self.event(days=7, kind=Event.PRACTICE)
        Event.objects.filter(pk=practice.pk).update(drills=drills, plan=week)
        ours = self.team.plans.create(name="Ours", drills=drills)
        self.team.plans.create(plan=week, drills=drills)
        Membership.objects.filter(pk=self.parent.pk).update(favorites=["dropped", "gate"])

        call_command("load_library", verbosity=0)
        after = Drill.objects.count(), Skill.objects.count(), Shape.objects.count(), PracticePlan.objects.count()
        self.assertEqual(after, before)
        kept = ["free", "", "gate", "", "", "", "match"]
        practice.refresh_from_db()
        ours.refresh_from_db()
        self.parent.refresh_from_db()
        self.assertEqual((practice.drills, practice.plan, ours.drills, self.parent.favorites), (kept, None, kept, ["gate"]))
        self.assertEqual(self.team.plans.count(), 1)
        self.assertEqual(self.as_(self.parent).get(f"/api/teams/{self.team.id}/page/").status_code, 200)

    def test_a_weekly_plan_must_fill_every_period(self):
        out = StringIO()
        call_command("load_library", stdout=out, verbosity=0)
        self.assertEqual(out.getvalue(), "")  # quiet when asked
        call_command("load_library", stdout=out)
        self.assertIn("Coaching library loaded.", out.getvalue())
        before = PracticePlan.objects.get(week=1).activities.count()
        content = json.loads(load_library.CONTENT.read_text(encoding="utf-8"))
        week = next(p for p in content["plans"] if p["week"] == 1)
        week["activities"].pop()  # free play, 3 activities and the match twice would leave a period empty
        with tempfile.TemporaryDirectory() as folder:
            short = Path(folder) / "library.json"
            short.write_text(json.dumps(content), encoding="utf-8")
            with patch.object(load_library, "CONTENT", short), self.assertRaisesMessage(
                CommandError, "Week 1 has 3 activities. Every weekly plan needs 4."
            ):
                call_command("load_library", verbosity=0)
        self.assertEqual(PracticePlan.objects.get(week=1).activities.count(), before)  # nothing changed
