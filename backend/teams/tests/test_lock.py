"""The team lock (services.lock_team): every change to players, answers, the number on the field or saved lineups
takes it before it writes anything, so changes made at the same moment take turns."""

import threading
from datetime import time, timedelta

from django.contrib.auth.models import User
from django.core.cache import caches
from django.db import connection, connections
from django.test.utils import CaptureQueriesContext
from django.utils import timezone
from rest_framework.test import APIClient, APITransactionTestCase

from teams import services
from teams.models import Membership, Team

from .test_api import TeamTestCase
from .test_safety import DAY

LOCK = "FOR NO KEY UPDATE"
WRITES = ("INSERT", "UPDATE", "DELETE")


class LockFirstTests(TeamTestCase):
    def test_every_change_to_lineups_takes_the_lock_before_it_writes(self):
        coach = lambda: self.as_(self.coach)  # noqa: E731 (an answer signs the test client in as the family)
        events = f"/api/events/{self.game.id}"
        lineup = {"number": 1, "playing": [p.id for p in self.players[1:5]]}  # Aria's family says she can't come
        changes = {
            "an answer": lambda: self.answer(self.parent, self.players[0]),
            "a lineup": lambda: coach().post(f"{events}/quarter/", lineup, format="json"),
            "a replan": lambda: coach().post(f"{events}/replan/"),
            "a game gone": lambda: coach().delete(f"{events}/"),
            "a new player": lambda: coach().post("/api/players/", {"team": self.team.id, "first_name": "Gus"}),
            "a new name": lambda: coach().patch(f"/api/players/{self.players[1].id}/", {"first_name": "Bex"}),
            "a player gone": lambda: coach().delete(f"/api/players/{self.players[2].id}/"),
            "the number on the field": lambda: coach().patch(f"/api/teams/{self.team.id}/", {"players_on_field": 3}),
            "an import": lambda: self.act(
                self.coach, "import", {"players": [{"first_name": "Hana"}], "events": [{**DAY, "kind": "game"}]}
            ),
            "the team gone": lambda: coach().delete(f"/api/teams/{self.team.id}/"),
        }
        for name, change in changes.items():
            if name in ("a replan", "a game gone"):
                coach().post(f"{events}/quarter/", lineup, format="json")  # so there is a lineup to forget
            with self.subTest(name), CaptureQueriesContext(connection) as queries:
                self.assertLess(change().status_code, 300)
                sql = [q["sql"] for q in queries.captured_queries]
                wrote = next(i for i, q in enumerate(sql) if q.startswith(WRITES))
                locked = next((i for i, q in enumerate(sql) if LOCK in q), len(sql))
                self.assertLess(locked, wrote, sql[: wrote + 1])


    def test_the_team_is_locked_before_anything_else_so_two_changes_cant_wait_on_each_other(self):
        # Deleting a team locks the team row, then its members. Removing or demoting a member, or leaving, must
        # take the same order, or each could wait for the other (a deadlock is a 500 for both).
        other = self.team.members.get(user__username="other")
        helper = self.add("helper", Membership.COACH)
        coach = lambda: self.as_(self.coach)  # noqa: E731
        changes = {
            "a member removed": lambda: coach().post(
                f"/api/teams/{self.team.id}/member/", {"member": other.id, "role": "remove"}
            ),
            "a coach leaving": lambda: self.as_(helper).post(f"/api/teams/{self.team.id}/leave/"),
            "a player added": lambda: coach().post("/api/players/", {"team": self.team.id, "first_name": "Ivy"}),
        }
        for name, change in changes.items():
            with self.subTest(name), CaptureQueriesContext(connection) as queries:
                self.assertLess(change().status_code, 300)
                sql = [q["sql"] for q in queries.captured_queries]
                team_lock = next(i for i, q in enumerate(sql) if LOCK in q and '"teams_team"' in q)
                first_other = next(
                    (i for i, q in enumerate(sql) if (" FOR UPDATE" in q and LOCK not in q) or q.startswith(WRITES)),
                    len(sql),
                )
                self.assertLess(team_lock, first_other, sql[: first_other + 1])


class AnsweringAtOnceTests(APITransactionTestCase):
    """Families answering in the same moment, each request on its own connection, as on a game-day morning.

    Without the lock some of these failed at commit (a lineup deleted under another family's answer) or left a
    hand-set quarter with the wrong players marked as there.
    """

    def setUp(self):
        for name in caches:
            caches[name].clear()
        self.team = Team.objects.create(name="Sea Turtles", coach_name="Coach Sam")
        self.players = [self.team.players.create(first_name=f"Kid {n}") for n in range(10)]
        self.game = self.team.events.create(
            kind="game", date=timezone.localdate() + timedelta(days=3), start=time(10), end=time(11), location="Park"
        )
        self.lineup = self.players[:4]
        self.families = []  # everyone whose child isn't in the lineup, and one whose child is
        for player in self.players[3:]:
            user = User.objects.create_user(f"family-{player.id}")
            member = self.team.members.create(user=user, role=Membership.FAMILY, confirmed=True)
            member.children.set([player])
            self.families.append((member, player))
        self.set_lineup()

    def set_lineup(self):
        services.save_quarter(self.game, 1, [p.id for p in self.lineup], False)

    def all_at_once(self, families, status):
        """Each family answers on its own thread, all let go at the same moment. Returns what each was told."""
        start, told = threading.Barrier(len(families)), []

        def answer(member, player):
            try:
                client = APIClient()
                client.force_authenticate(member.user)
                start.wait(timeout=5)
                response = client.post(
                    f"/api/teams/{self.team.id}/attendance/",
                    {"event": self.game.id, "player": player.id, "status": status},
                    format="json",
                )
                told.append(response.status_code)
            except Exception as problem:  # the test client raises what the server raised
                told.append(repr(problem))
            finally:
                connections.close_all()  # this thread's own connection

        threads = [threading.Thread(target=answer, args=family) for family in self.families if family in families]
        for thread in threads:
            thread.start()
        for thread in threads:
            thread.join(timeout=20)
        self.assertFalse(any(t.is_alive() for t in threads), "an answer never finished")
        return told

    def present(self):
        quarter = self.game.saved_quarters.get(number=1)
        return {p.id for p in quarter.present.all()}

    def test_many_families_answering_at_once_all_count(self):
        others = [(m, p) for m, p in self.families if p not in self.lineup]
        everyone = {p.id for p in self.players}
        for _ in range(3):
            self.assertEqual(self.all_at_once(others, "not_coming"), [200] * len(others))
            self.assertEqual(self.present(), {p.id for p in self.lineup})  # the hand-set quarter is kept
            self.assertEqual(self.all_at_once(others, "coming"), [200] * len(others))
            self.assertEqual(self.present(), everyone)
        # Now a child in the lineup can't come either, so the quarter is planned again. Nobody gets an error.
        self.assertEqual(self.all_at_once(self.families, "not_coming"), [200] * len(self.families))
        self.assertFalse(self.game.saved_quarters.exists())
        self.assertEqual(self.game.attendance.filter(status="not_coming").count(), len(self.families))

    def tearDown(self):
        connections.close_all()
