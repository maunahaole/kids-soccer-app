"""Fair playing time: who is on the field in each quarter of each game.

The planner goes through the season in order. For each game it first decides how many quarters
every player gets, favoring whoever is behind, and then finds the lineups that

  1. never rest a player two quarters in a row, when that can be avoided,
  2. share out who starts and who finishes, and
  3. mix up who plays together.

Rule 1 is exact: with the quarters each player was given, no other lineup has fewer back-to-back rests.
When some can't be avoided, they go to whoever has had the fewest, not to the end of the roster.

A quarter the coach already saved stays as it is, and the rest of the season is planned around it.
A missed game is not made up later. This module knows nothing about Django, so it is easy to test.
"""

from dataclasses import dataclass, field
from itertools import combinations, pairwise

QUARTERS = range(4)
EPS = 1e-6
# Resting two quarters in a row costs more than everything else in a game put together, so rule 1 always wins.
REST_TWICE = 1_000_000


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
        pick[p] = tuple(sorted(sorted(free, key=lambda i: -room[i])[: count[p]]))
        for i in pick[p]:
            room[i] -= 1
    return pick


def _fill(here, free, spots, options):
    """The cheapest way to give every player one of their options so that each free quarter is exactly full.

    It takes the players one at a time. For every way the quarters can be filled so far it keeps only the
    cheapest way to get there, so it finds the best answer without trying every combination, and without
    a limit on how long it looks. options: for each player, {quarters: cost}. None means it can't be done.

    What is still open is kept as one whole number so that trying an option is a single subtraction:
    16 bits for the places left in each quarter, then 16 bits for the rests left in each quarter.
    Every count has its top bit set. Taking one from a count that is at zero clears that bit,
    which is how an option that doesn't fit is spotted.
    """

    def pack(counts):
        return sum(int(n) << (16 * k) for k, n in enumerate(counts))

    top_bits = pack([1 << 15] * 2 * len(free))
    start = top_bits + pack([spots] * len(free) + [len(here) - spots] * len(free))
    steps = [{start: (0, None, None)}]  # what is still open: cost so far, what was open before, quarters
    for p in here:
        choices = [
            (cost, mine, pack([i in mine for i in free] + [i not in mine for i in free]))
            for mine, cost in options[p].items()
        ]
        step = {}
        for is_open, (so_far, _, _) in steps[-1].items():
            for cost, mine, takes in choices:
                left = is_open - takes
                if left & top_bits != top_bits:
                    continue
                if left not in step or so_far + cost < step[left][0] - EPS:
                    step[left] = (so_far + cost, is_open, mine)
        steps.append(step)
    if top_bits not in steps[-1]:
        return None
    pick, left = {}, top_bits
    for p, step in zip(reversed(here), reversed(steps)):
        _, left, pick[p] = step[left]
    return pick


def _mix(here, free, pick, options, together):
    """Rule 3: two players trade quarters when that splits up pairs who have played together a lot."""
    on = {i: {p for p in here if i in pick[p]} for i in free}
    for _ in range(2):
        for a, b in combinations(here, 2):
            if pick[a] == pick[b] or pick[b] not in options[a] or pick[a] not in options[b]:
                continue
            change = options[a][pick[b]] + options[b][pick[a]] - options[a][pick[a]] - options[b][pick[b]]
            trade = [i for i in free if (i in pick[a]) != (i in pick[b])]
            for i in trade:
                goes, comes = (a, b) if i in pick[a] else (b, a)
                change += 0.05 * sum(together[comes][m] - together[goes][m] for m in on[i] if m != goes)
            if change < -EPS:
                for i in trade:
                    on[i] ^= {a, b}
                pick[a], pick[b] = pick[b], pick[a]


def _plan_game(here, free, spots, count, saved, starts, finishes, last_starters, together, benched):
    options = {}
    for p in here:
        options[p] = {}
        for mine in combinations(free, count[p]):
            playing = [
                (p in saved[i].on if p in saved[i].here else True) if i in saved else i in mine for i in QUARTERS
            ]
            # When someone has to rest twice in a row, it is whoever has done that least so far.
            cost = (REST_TWICE + 50 * benched[p]) * sum(not a and not b for a, b in pairwise(playing))
            if 0 in mine:
                cost += 3 * starts[p] + (p in last_starters)
            if 3 in mine:
                cost += finishes[p]
            options[p][mine] = cost
    pick = _fill(here, free, spots, options)
    if pick is None:
        pick = _any_lineup(here, free, spots, count)
    _mix(here, free, pick, options, together)
    return pick


def lineup_size(on_field, here):
    """How many play in a quarter: the number on the field, or everyone at the game when fewer came.
    The planner and the checks on a lineup set by hand use this one rule, so they never disagree."""
    return min(on_field, len(here))


def plan_season(players, games, on_field=4):
    """players: ids in roster order. games: a GameState per game, in date order. Returns 4 Quarters per game."""
    balance = dict.fromkeys(players, 0)
    starts = dict.fromkeys(players, 0)
    finishes = dict.fromkeys(players, 0)
    benched = dict.fromkeys(players, 0)  # times each player rested two quarters in a row
    together = {p: dict.fromkeys(players, 0) for p in players}
    last_starters, season = [], []

    for game in games:
        here = [p for p in players if p not in game.out]
        saved = {
            i: Saved([p for p in q.on if p in balance], [p for p in q.here if p in balance], q.done)
            for i, q in game.saved.items()
        }
        free = [i for i in QUARTERS if i not in saved]
        spots = lineup_size(on_field, here)
        count = _share_quarters(here, free, spots, balance, saved)
        pick = _plan_game(here, free, spots, count, saved, starts, finishes, last_starters, together, benched)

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
            for a, b in combinations(on, 2):
                together[a][b] += 1
                together[b][a] += 1
            quarters.append(Quarter(on, [p for p in present if p not in on], bool(q and q.done), q is not None))
        for a, b in pairwise(quarters):
            for p in set(a.rest) & set(b.rest):
                benched[p] += 1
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
