from itertools import pairwise
from unittest import TestCase

from teams.rotation import GameState, Saved, plan_season, totals

PLAYERS = list("ABCDEF")


def season(games=8, **changes):
    states = [GameState() for _ in range(games)]
    for number, state in changes.items():
        states[int(number[1:])] = state
    return states


class RotationTests(TestCase):
    def test_a_full_season_is_fair(self):
        for size, on_field in ((6, 4), (7, 4), (9, 5), (12, 7)):
            players = list(range(size))
            plan = plan_season(players, season(), on_field)
            self.assertTrue(all(len(q.on) == on_field for game in plan for q in game))
            quarters = [t["quarters"] for t in totals(players, plan).values()]
            self.assertLessEqual(max(quarters) - min(quarters), 1)

    def test_nobody_rests_two_quarters_in_a_row(self):
        for game in plan_season(PLAYERS, season()):
            for a, b in pairwise(game):
                self.assertFalse(set(a.rest) & set(b.rest))

    def test_an_absent_player_is_left_out_and_does_not_get_extra_time_later(self):
        plan = plan_season(PLAYERS, season(g1=GameState(out={"A"})))
        self.assertTrue(all("A" not in q.on + q.rest for q in plan[1]))
        self.assertEqual({sum("A" in q.on for q in game) for game in plan[2:]}, {2, 3})

    def test_saved_quarters_stay_and_the_rest_is_planned_around_them(self):
        saved = Saved(list("ABCD"), PLAYERS, done=True)
        plan = plan_season(PLAYERS, season(g0=GameState(saved={0: saved})))
        self.assertEqual(plan[0][0].on, list("ABCD"))
        self.assertTrue(plan[0][0].done)
        self.assertLessEqual({"E", "F"}, set(plan[0][1].on))

    def test_small_and_empty_rosters(self):
        self.assertEqual(plan_season([], season())[0][0].on, [])
        self.assertEqual(plan_season(["A", "B"], season())[0][0].on, ["A", "B"])
        self.assertEqual(plan_season(PLAYERS, season(g0=GameState(out=set(PLAYERS))))[0][0].on, [])

    def test_a_removed_player_drops_out_of_saved_quarters(self):
        plan = plan_season(list("ABCDE"), season(g0=GameState(saved={0: Saved(list("ABCF"), PLAYERS)})))
        self.assertEqual(plan[0][0].on, list("ABC"))
