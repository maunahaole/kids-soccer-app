"""Fair playing time: who is on the field in each quarter of each game.

The planner goes through the season in order. For each game it first decides how many quarters
every player gets, favoring whoever is behind, and then searches for the lineups that

  1. never rest a player two quarters in a row, when that can be avoided,
  2. share out who starts and who finishes, and
  3. mix up who plays together.

A quarter the coach already saved stays as it is, and the rest of the season is planned around it.
A missed game is not made up later. This module knows nothing about Django, so it is easy to test.
"""

from dataclasses import dataclass, field
from itertools import combinations

QUARTERS = range(4)
EPS = 1e-9
# Small rosters are searched completely. This keeps big ones quick: they get the best plan found by then.
MAX_STEPS = 1_500


@dataclass
class Saved:
    on: list
    here: list
    done: bool = False


@dataclass
class GameState:
    out: set = field(default_factory=set)
    saved: dict = field(default_factory=dict)  # quarter index -> Saved


@dataclass
class Quarter:
    on: list
    rest: list
    done: bool = False
    saved: bool = False


def _share_quarters(here, free, spots, balance, saved):
    """How many of the unsaved quarters each player gets. The one who has played least goes first."""
    owed = {}
    for p in here:
        owed[p] = 0.4 * max(-1, min(1, balance[p]))
        for q in saved.values():
            if p in q.here:
                owed[p] += (p in q.on) - len(q.on) / len(q.here)
    count = dict.fromkeys(here, 0)
    for _ in range(spots * len(free)):
        pick = None
        for p in here:
            if count[p] < len(free) and (pick is None or owed[p] + count[p] < owed[pick] + count[pick] - EPS):
                pick = p
        count[pick] += 1
    return count


def _any_lineup(here, free, spots, count):
    """A valid lineup to fall back on: the players with the most quarters fill the emptiest ones."""
    room = dict.fromkeys(free, spots)
    pick = {}
    for p in sorted(here, key=lambda p: -count[p]):
        pick[p] = sorted(sorted(free, key=lambda i: -room[i])[: count[p]])
        for i in pick[p]:
            room[i] -= 1
    return pick


def _plan_game(here, free, spots, count, saved, starts, finishes, last_starters, together):
    options = {}
    for p in here:
        options[p] = []
        for mine in combinations(free, count[p]):
            playing = [
                (p in saved[i].on if p in saved[i].here else True) if i in saved else i in mine for i in QUARTERS
            ]
            cost = 20 * sum(not a and not b for a, b in zip(playing, playing[1:]))
            if 0 in mine:
                cost += 3 * starts[p] + (p in last_starters)
            if 3 in mine:
                cost += finishes[p]
            options[p].append((cost, mine))
        options[p].sort(key=lambda o: o[0])

    # The least the players from n on can still add, used to give up early on a bad branch.
    least = [0] * (len(here) + 1)
    for n in reversed(range(len(here))):
        least[n] = least[n + 1] + options[here[n]][0][0]

    best, best_cost, steps = None, float("inf"), 0
    room = dict.fromkeys(free, spots)
    pick = {}

    def search(n, cost):
        nonlocal best, best_cost, steps
        steps += 1
        if steps > MAX_STEPS or cost + least[n] >= best_cost - EPS:
            return
        if n == len(here):
            for i in free:
                team = [p for p in here if i in pick[p]]
                cost += sum(0.05 * together.get(frozenset(pair), 0) for pair in combinations(team, 2))
            if cost < best_cost - EPS:
                best_cost, best = cost, dict(pick)
            return
        p = here[n]
        for extra, mine in options[p]:
            if any(not room[i] for i in mine):
                continue
            for i in mine:
                room[i] -= 1
            pick[p] = mine
            if all(room[i] <= len(here) - n - 1 for i in free):
                search(n + 1, cost + extra)
            for i in mine:
                room[i] += 1

    search(0, 0)
    return best or _any_lineup(here, free, spots, count)


def plan_season(players, games, on_field=4):
    """players: ids in roster order. games: a GameState per game, in date order. Returns 4 Quarters per game."""
    balance = dict.fromkeys(players, 0)
    starts = dict.fromkeys(players, 0)
    finishes = dict.fromkeys(players, 0)
    together, last_starters, season = {}, [], []

    for game in games:
        here = [p for p in players if p not in game.out]
        saved = {
            i: Saved([p for p in q.on if p in balance], [p for p in q.here if p in balance], q.done)
            for i, q in game.saved.items()
        }
        free = [i for i in QUARTERS if i not in saved]
        spots = min(on_field, len(here))
        count = _share_quarters(here, free, spots, balance, saved)
        pick = _plan_game(here, free, spots, count, saved, starts, finishes, last_starters, together)

        quarters = []
        for i in QUARTERS:
            q = saved.get(i)
            on = q.on if q else [p for p in here if i in pick[p]]
            present = q.here if q else here
            share = len(on) / len(present) if present else 0
            for p in present:
                extra = (p in on) - share
                balance[p] += extra
                if i == 0:
                    starts[p] += extra
                if i == 3:
                    finishes[p] += extra
            for pair in combinations(on, 2):
                together[frozenset(pair)] = together.get(frozenset(pair), 0) + 1
            quarters.append(Quarter(on, [p for p in present if p not in on], bool(q and q.done), q is not None))
        last_starters = quarters[0].on
        season.append(quarters)
    return season


def totals(players, season):
    """Quarters, games and starts for each player over the season."""
    return {
        p: {
            "quarters": sum(p in q.on for game in season for q in game),
            "games": sum(any(p in q.on or p in q.rest for q in game) for game in season),
            "starts": sum(p in game[0].on for game in season),
        }
        for p in players
    }
