import random
import time
from itertools import combinations, pairwise, product
from unittest import TestCase

from teams.rotation import GameState, Saved, plan_season, totals

PLAYERS = list("ABCDEF")


def season(games=8, **changes):
    states = [GameState() for _ in range(games)]
    for number, state in changes.items():
        states[int(number[1:])] = state
    return states


def rests_in_a_row(game):
    """Each player's count of resting two quarters running in one game."""
    count = {}
    for a, b in pairwise(game):
        for p in set(a.rest) & set(b.rest):
            count[p] = count.get(p, 0) + 1
    return count


def fewest_rests_in_a_row(quarters):
    """Tried every way: the fewest there can be when the players get this many quarters each."""
    spots = sum(quarters) // 4
    best = None
    for picks in product(*(list(combinations(range(4), n)) for n in quarters)):
        if all(sum(i in mine for mine in picks) == spots for i in range(4)):
            rests = sum(a not in mine and b not in mine for mine in picks for a, b in pairwise(range(4)))
            best = rests if best is None else min(best, rests)
    return best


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


class EveryRosterTests(TestCase):
    """The same rules for every roster from 4 to 20 players and every field size from 3 to 11."""

    sizes = [(size, on_field) for size in range(4, 21) for on_field in range(3, 12)]

    def test_the_rules_hold_with_players_missing_at_random(self):
        absent = random.Random(7)
        for size, on_field in self.sizes:
            players = list(range(size))
            games = [GameState(out={p for p in players if absent.random() < 0.2}) for _ in range(6)]
            for state, game in zip(games, plan_season(players, games, on_field)):
                here = [p for p in players if p not in state.out]
                where = f"{size} players, {on_field} on the field, missing {sorted(state.out)}"
                for q in game:
                    self.assertEqual(len(q.on), min(on_field, len(here)), where)
                    self.assertEqual(len(set(q.on)), len(q.on), where)
                    self.assertEqual(sorted(q.on + q.rest), here, where)
                quarters = [sum(p in q.on for q in game) for p in here]
                if quarters:
                    self.assertLessEqual(max(quarters) - min(quarters), 1, where)
                # Whenever everyone at the game plays at least half of it, nobody has to rest twice in a row.
                if quarters and min(quarters) >= 2:
                    self.assertEqual(rests_in_a_row(game), {}, where)

    def test_a_season_is_shared_evenly_whatever_the_roster_order(self):
        early = late = 0
        for size, on_field in self.sizes:
            players = list(range(size))
            plan = plan_season(players, season(12), on_field)
            where = f"{size} players, {on_field} on the field"
            for what in ("quarters", "starts"):
                counts = [t[what] for t in totals(players, plan).values()]
                self.assertLessEqual(max(counts) - min(counts), 1 if what == "quarters" else 2, where)
            rests = dict.fromkeys(players, 0)
            for game in plan:
                for p, n in rests_in_a_row(game).items():
                    rests[p] += n
            self.assertLessEqual(max(rests.values()) - min(rests.values()), 2, where)
            early += sum(rests[p] for p in players[: size // 2])
            late += sum(rests[p] for p in players[-(size // 2) :])
        # The players at the end of the roster don't rest twice in a row more than the ones at the front.
        self.assertLess(abs(early - late), 0.05 * (early + late))

    def test_resting_twice_in_a_row_happens_as_little_as_it_can(self):
        for size in range(2, 8):
            for on_field in range(1, min(size, 5)):
                game = plan_season(list(range(size)), season(1), on_field)[0]
                quarters = [sum(p in q.on for q in game) for p in range(size)]
                self.assertEqual(
                    sum(rests_in_a_row(game).values()), fewest_rests_in_a_row(quarters), f"{size} players, {on_field}"
                )

    def test_planning_is_quick_and_a_huge_roster_does_not_break_it(self):
        start = time.perf_counter()
        plan_season(list(range(12)), season(30), 7)
        usual = time.perf_counter() - start
        plan_season(list(range(30)), season(30), 11)  # the most players and the biggest field a team can have
        plan_season(list(range(1500)), season(1), 4)  # used to stop with a RecursionError
        self.assertLess(usual, 1)
        self.assertLess(time.perf_counter() - start, 10)
