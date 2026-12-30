"""Trying the app without an account.

A visitor gets a throwaway account and their own copy of the sample team, so nobody can spoil it for the
next visitor. Both are deleted a day later. seed_demo makes the same team for local development.
"""

import secrets
from datetime import time, timedelta
from importlib import import_module

from django.conf import settings
from django.contrib.auth import get_user_model
from django.core.cache import cache
from django.db import transaction
from django.utils import timezone

from library.models import PracticePlan

from . import services
from .models import Attendance, Demo, Event, Membership, Team, time_zones
from .rotation import GameState, plan_season

# No real address ends in .invalid, so mail to a demo account could never reach anyone.
DOMAIN = "demo.invalid"
PLAYERS = ["Aria", "Beck", "Cleo", "Dash", "Ellie", "Finn"]
GAME_TIMES = [(12, 13), (12, 13), (10, 11), (12, 13), (10, 11), (9, 10), (13, 14), (12, 13)]
# Set in a visitor's session, so only demo sessions pay for the look at how old the account is.
SESSION = "demo"
AN_HOUR = 60 * 60


def old(hours=None):
    hours = settings.DEMO_HOURS if hours is None else hours
    return Demo.objects.filter(made__lt=timezone.now() - timedelta(hours=hours))


def is_over(user):
    return bool(user and user.pk) and old().filter(user_id=user.pk).exists()


def sample_team(coach, parent, **fields):
    """The Sea Turtles, a few weeks into their season whatever day this runs: two practices and a game are
    behind them, and the next game has answers, a snack and one lineup set by hand."""
    team = Team.objects.create(
        name="Sea Turtles",
        coach_name="Coach Sam",
        contact_email="coach@example.com",
        what_to_bring="Covered shoes, shin guards covered by socks, a size 3 ball and water",
        **fields,
    )
    players = [team.players.create(first_name=n) for n in PLAYERS]
    team.members.create(user=coach, role=Membership.COACH)
    family = team.members.create(user=parent, confirmed=True)
    family.children.set(players[:1])

    today = services.today(team)
    last_saturday = today - timedelta((today.weekday() - 5) % 7 or 7)
    first_practice = last_saturday - timedelta(days=10)  # a Wednesday
    for plan in PracticePlan.objects.all():
        team.events.create(
            kind=Event.PRACTICE,
            date=first_practice + timedelta(weeks=plan.week - 1),
            start=time(17),
            end=time(18),
            location="Sample Park",
            address="100 Example St",
            note="Meet by the big tree",
            plan=plan,
        )
    played, coming, *_ = [
        team.events.create(
            kind=Event.GAME,
            date=last_saturday + timedelta(weeks=i),
            start=time(a),
            end=time(b),
            arrive_minutes=15,
            location="Example Fields",
            address="200 Example Ave",
            note="Field 4",
            opponent=f"Sample Team {i % 4 + 1}",
            snack_by=family if i == 1 else None,
        )
        for i, (a, b) in enumerate(GAME_TIMES)
    ]
    ids = [p.id for p in players]
    for number, quarter in enumerate(plan_season(ids, [GameState()], team.players_on_field)[0], 1):
        services.save_quarter(played, number, quarter.on, done=True)
    for player in players[:3]:
        coming.attendance.create(player=player, status=Attendance.COMING)
    coming.attendance.create(player=players[4], status=Attendance.NOT_COMING)
    services.save_quarter(coming, 1, ids[:4], done=False)
    return team


def visitor(name):
    """An account nobody can sign in to again: no password, and an address that doesn't exist."""
    email = f"demo-{secrets.token_urlsafe(12)}@{DOMAIN}"
    user = get_user_model().objects.create_user(email, email=email, first_name=name)  # no password given: unusable
    Demo.objects.create(user=user)
    return user


@transaction.atomic
def start(time_zone=None):
    """Make a visitor and their own sample team. Returns the visitor, who is its coach, and the team."""
    if not isinstance(time_zone, str) or time_zone not in time_zones():
        time_zone = settings.TIME_ZONE
    coach = visitor("Sam")
    return coach, sample_team(coach, visitor("Alex"), time_zone=time_zone, demo=True)


@transaction.atomic
def purge(hours=None):
    """Delete demo accounts older than this, and the demo teams they leave without a coach. Returns how many accounts.

    Only a team a demo account made is ever deleted here. A real team stays whatever a visitor did in it,
    and so does a sample team once a real person coaches it.
    """
    gone = old(hours).values("user")
    users = get_user_model().objects.filter(pk__in=gone)
    count = users.count()
    if count:
        kept = Membership.objects.filter(role=Membership.COACH).exclude(user__in=gone).values("team")
        teams = Team.objects.filter(demo=True, members__user__in=gone, members__role=Membership.COACH).exclude(pk__in=kept)
        ids = list(teams.values_list("pk", flat=True))
        # The lock services.lock_team takes, in one order, so this and a family answering in one of these teams
        # right now take turns instead of deadlocking.
        list(Team.objects.filter(pk__in=ids).order_by("pk").select_for_update(no_key=True).values_list("pk"))
        Team.objects.filter(pk__in=ids).delete()
        services.forget_rotation(ids)
        users.delete()
    # A demo session runs out when its account does (DemoView sets that), and nothing runs on a timer, so run-out
    # sessions are cleared here, everyone's: one indexed delete, each time a demo starts and at most hourly otherwise.
    import_module(settings.SESSION_ENGINE).SessionStore.clear_expired()
    return count


def purge_hourly():
    """Called when anyone opens the app, so old demos go even when nobody starts a new one. An hour between
    looks keeps it to one cheap question for everyone else."""
    if settings.DEMO and cache.add("demo-purged", 1, AN_HOUR):
        purge()
