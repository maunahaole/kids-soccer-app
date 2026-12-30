import hashlib
import json
from datetime import timedelta
from pathlib import Path
from zoneinfo import ZoneInfo

from django.conf import settings
from django.core.cache import caches
from django.db import transaction
from django.utils import timezone
from rest_framework.exceptions import PermissionDenied, ValidationError

from library.models import PracticePlan

from . import rotation
from .models import Attendance, Demo, Event, Membership, SavedQuarter, TeamPlan, new_code
from .rotation import GameState, Saved, plan_season, totals

# A plan worked out by an older rotation.py must not be served after the file changes.
PLANNER = hashlib.sha256(Path(rotation.__file__).read_bytes()).hexdigest()
A_DAY = 24 * 60 * 60


def today(team):
    """The date where the team plays, which is not always the server's."""
    return timezone.localdate(timezone=ZoneInfo(team.time_zone))


def build_rotation(team, players, events):
    """events must have attendance and saved quarters prefetched, as team_page does.

    Planning a season takes far longer than reading the page, so the plan is kept until something it is
    made from changes: the roster, who is coming, a saved quarter, the games, or how many play at a time.
    """
    ids = [p.id for p in players]
    games = [e for e in events if e.kind == Event.GAME]
    states = [
        GameState(
            out={a.player_id for a in g.attendance.all() if a.status == Attendance.NOT_COMING},
            saved={
                q.number - 1: Saved([p.id for p in q.playing.all()], [p.id for p in q.present.all()], q.done)
                for q in g.saved_quarters.all()
            },
        )
        for g in games
    ]
    saved = [sorted((n, sorted(q.on), sorted(q.here), q.done) for n, q in s.saved.items()) for s in states]
    made_from = [PLANNER, ids, team.players_on_field, [g.id for g in games], [sorted(s.out) for s in states], saved]
    made_from = hashlib.sha256(json.dumps(made_from).encode()).hexdigest()
    plans = caches["plans"]  # not the cache that counts sign-in tries: see settings.CACHES
    kept = plans.get(f"rotation-{team.id}")
    if kept and kept["made_from"] == made_from:
        return kept["plan"]
    plan = plan_rotation(ids, games, states, team.players_on_field)
    plans.set(f"rotation-{team.id}", {"made_from": made_from, "plan": plan}, A_DAY)
    return plan


def forget_rotation(team_ids):
    """Call after teams are deleted, so their plans don't sit in the cache until they run out."""
    caches["plans"].delete_many([f"rotation-{i}" for i in team_ids])


def plan_rotation(ids, games, states, on_field):
    season = plan_season(ids, states, on_field)
    return {
        "games": [
            {
                "event": g.id,
                "out": [i for i in ids if i in s.out],
                "quarters": [
                    {"number": n, "on": q.on, "rest": q.rest, "done": q.done, "saved": q.saved}
                    for n, q in enumerate(quarters, 1)
                ],
            }
            for g, s, quarters in zip(games, states, season)
        ],
        "totals": [{"player": i, **t} for i, t in totals(ids, season).items()],
    }


def demo_account(user):
    return Demo.objects.filter(user=user).exists()


def person(member):
    return member.user.first_name or "A family"


def family_of(member):
    """The first names of a member's players, once a coach has confirmed them, so "Alex" reads as Aria's family."""
    if not member.confirmed:
        return []
    return [p.first_name for p in member.children.all()]


def team_page(member):
    """Everything one member may see of their team. Coach-only details are added only for a coach."""
    team = member.team
    players = list(team.players.all())
    events = list(
        team.events.select_related("snack_by__user").prefetch_related(
            "snack_by__children",
            "attendance", "saved_quarters__playing", "saved_quarters__present"
        )
    )
    page = {
        "team": {
            "id": team.id,
            "name": team.name,
            "coach_name": team.coach_name,
            "contact_email": team.contact_email,
            "players_on_field": team.players_on_field,
            "what_to_bring": team.what_to_bring,
            "time_zone": team.time_zone,
            "calendar_path": f"/api/calendar/{team.calendar_code}.ics",
        },
        "me": {
            "role": member.role,
            "children": [p.id for p in member.children.all()],
            "confirmed": member.confirmed,
            "favorites": member.favorites,
        },
        "players": [{"id": p.id, "first_name": p.first_name} for p in players],
        "events": [
            {
                "id": e.id,
                "kind": e.kind,
                "date": e.date,
                "start": e.start.strftime("%H:%M"),
                "end": e.end.strftime("%H:%M"),
                "arrive_minutes": e.arrive_minutes,
                "location": e.location,
                "address": e.address,
                "note": e.note,
                "plan": e.plan_id,
                "team_plan": e.team_plan_id,
                "drills": e.drills,
                "snack": person(e.snack_by) if e.snack_by else "",
                "snack_for": family_of(e.snack_by) if e.snack_by else [],
                "snack_is_mine": e.snack_by_id == member.id,
                "attendance": {a.player_id: a.status for a in e.attendance.all()},
                **({"opponent": e.opponent} if member.is_coach else {}),
            }
            for e in events
        ],
        "plans": [{"id": p.id, "plan": p.plan_id, "name": p.name, "drills": p.drills} for p in team.plans.all()],
        "drills": [
            {
                "id": d.id,
                "key": d.key,
                "name": d.name,
                "setup": d.setup,
                "how": d.how,
                "learning": d.learning,
                "cues": d.cues,
                "picture": d.picture,
            }
            for d in team.drills.all()
        ],
        "rotation": build_rotation(team, players, events),
        "today": today(team),
    }
    if member.is_coach:
        page["team"]["invite_code"] = team.invite_code
        page["members"] = [
            {
                "id": m.id,
                "name": person(m),
                "email": m.user.email,
                "role": m.role,
                "children": [p.id for p in m.children.all()],
                "confirmed": m.confirmed,
                "is_me": m.id == member.id,
            }
            for m in team.members.select_related("user").prefetch_related("children")
        ]
    return page


def forget_drills(keys, plans, events, members):
    """Leave a period empty wherever one of these drills was used, and take it off favorite lists."""
    keys = set(keys)
    for thing in [*plans, *events]:
        if keys.intersection(thing.drills):
            thing.drills = ["" if d in keys else d for d in thing.drills]
            thing.save(update_fields=["drills"])
    for member in members:
        if keys.intersection(member.favorites):
            member.favorites = [d for d in member.favorites if d not in keys]
            member.save(update_fields=["favorites"])


@transaction.atomic
def delete_drill(drill):
    """Delete a team's drill, and leave its periods empty wherever it was used."""
    team = drill.team
    forget_drills([drill.key], team.plans.all(), team.events.all(), team.members.all())
    drill.delete()


def forget_library_drills(keys):
    """The same for every team, when drills leave the coaching library."""
    if keys:
        used = Event.objects.exclude(drills=[])
        forget_drills(keys, TeamPlan.objects.all(), used, Membership.objects.exclude(favorites=[]))


@transaction.atomic
def set_attendance(member, event, player, status):
    """status "" clears the answer. Families answer for their own children, once a coach has agreed whose
    they are, until the day or game has begun."""
    if not member.is_coach:
        if not member.children.filter(pk=player.pk).exists():
            raise PermissionDenied("You can only answer for your own children.")
        if not member.confirmed:
            raise PermissionDenied("Your coach hasn't confirmed which players are yours yet. Then you can answer.")
        if event.date < today(event.team):
            raise ValidationError("That day is over.")
        if event.saved_quarters.filter(done=True).exists():
            raise ValidationError("That game has started. Please tell the coach.")
    old = Attendance.objects.filter(event=event, player=player).first()
    if status:
        Attendance.objects.update_or_create(event=event, player=player, defaults={"status": status})
    elif old:
        old.delete()
    was_out = bool(old and old.status == Attendance.NOT_COMING)
    if was_out != (status == Attendance.NOT_COMING):
        fit_lineups(event.team, event)


@transaction.atomic
def fit_lineups(team, event=None):
    """Call after the roster, who is coming, or how many play at a time has changed.

    A lineup the coach set by hand stays while it still works: everyone in it is at the game and it is the
    right size. One that no longer works is forgotten, and the planner fills that quarter again.
    Quarters already played are what happened, and stay as they are.
    """
    players = {p.id for p in team.players.all()}
    quarters = SavedQuarter.objects.filter(event__team=team, done=False)
    if event:
        quarters = quarters.filter(event=event)
    for quarter in quarters.prefetch_related("playing", "event__attendance"):
        out = {a.player_id for a in quarter.event.attendance.all() if a.status == Attendance.NOT_COMING}
        present = players - out
        playing = {p.id for p in quarter.playing.all()}
        if playing <= present and len(playing) == min(team.players_on_field, len(present)):
            quarter.present.set(present)
        else:
            quarter.delete()


@transaction.atomic
def save_quarter(event, number, playing, done):
    team = event.team
    out = set(event.attendance.filter(status=Attendance.NOT_COMING).values_list("player_id", flat=True))
    present = [p for p in team.players.all() if p.id not in out]
    if len(set(playing)) != len(playing) or not set(playing) <= {p.id for p in present}:
        raise ValidationError("Pick players from this team who are at the game.")
    needed = min(team.players_on_field, len(present))
    if len(playing) != needed:
        raise ValidationError(f"Pick exactly {needed} players.")
    quarter, _ = event.saved_quarters.update_or_create(number=number, defaults={"done": done})
    quarter.playing.set(playing)
    quarter.present.set(present)


def set_snack(member, event, bringing):
    """Take an open snack date, or give one back. The filter keeps two families from both getting it."""
    if event.date < today(event.team):
        raise ValidationError("That game is over.")
    rows = Event.objects.filter(pk=event.pk)
    if bringing:
        if not rows.filter(snack_by=None).update(snack_by=member):
            raise ValidationError("Another family already took that date.")
    elif not (rows if member.is_coach else rows.filter(snack_by=member)).update(snack_by=None):
        raise PermissionDenied("That's another family's date.")


def coaches(team):
    """The team's coaches as they are right now. Inside a transaction the rows are held until it ends,
    so two coaches who leave or demote each other at the same moment can't both get through."""
    return {m.pk for m in Membership.objects.select_for_update().filter(team=team, role=Membership.COACH)}


def keep_a_coach(member):
    """Call before a coach leaves or becomes a family member, inside a transaction."""
    if coaches(member.team) == {member.pk}:
        raise ValidationError(f"{member.team.name} needs a coach. Make someone else a coach first, or delete the team.")


@transaction.atomic
def leave(member):
    keep_a_coach(member)
    member.delete()


@transaction.atomic
def change_member(member, other, role):
    """Make someone a coach or a family member, or remove them. Says whether the team's links changed."""
    if member.pk not in coaches(member.team):
        raise PermissionDenied("You are no longer a coach of this team.")
    if other.pk == member.pk:
        raise PermissionDenied("Ask another coach to change your own role.")
    if role != "remove":
        # Demo accounts are deleted after a day, and a real team must not be left to one.
        if role == Membership.COACH and not member.team.demo and demo_account(other.user):
            raise ValidationError("That is a demo account, which is deleted after a day. It can't coach a real team.")
        other.role = role
        other.save(update_fields=["role"])
        return False
    other.delete()
    # They still have the invite link and the calendar link, so both stop working.
    team = member.team
    team.invite_code, team.calendar_code = new_code(), new_code()
    team.save(update_fields=["invite_code", "calendar_code"])
    return True


@transaction.atomic
def set_children(member, other, players):
    """Pick whose children these are. Family members pick their own, up to a limit, and a coach can pick for anyone.

    What a family member picks counts only once a coach has agreed to it. Anyone with the invite link can join
    and pick, so without that a stranger could answer for the whole team. A coach's own pick for someone is
    agreed already. Taking a player off your own list needs no second look.
    """
    most = settings.MAX_CHILDREN_PER_FAMILY
    if other.pk == member.pk:
        other = member  # one object, so the page the caller builds next shows what was just saved
    if member.is_coach:
        other.confirmed = True
    else:
        if other.pk != member.pk:
            raise PermissionDenied("Only a coach can pick for someone else.")
        if len(players) > most:
            raise ValidationError(f"You can pick up to {most} children. Ask your coach if you have more on the team.")
        if not {p.pk for p in players} <= set(other.children.values_list("pk", flat=True)):
            other.confirmed = False
    other.save(update_fields=["confirmed"])
    other.children.set(players)


@transaction.atomic
def schedule_season(team, first):
    """One practice a week from the first one's date. A practice already on that day gets the plan instead."""
    used = team.events.filter(plan__isnull=False).values("plan")
    most = settings.MAX_EVENTS_PER_TEAM
    for week, plan in enumerate(PracticePlan.objects.exclude(pk__in=used)):
        date = first["date"] + timedelta(weeks=week)
        practice = team.events.filter(kind=Event.PRACTICE, date=date, plan=None).first()
        if practice:
            if not practice.team_plan and not practice.drills:  # otherwise the coach already picked
                practice.plan = plan
                practice.save(update_fields=["plan"])
        elif team.events.count() >= most:
            raise ValidationError(f"A team can have {most} games and practices. Delete old ones first.")
        else:
            Event.objects.create(**{**first, "date": date, "plan": plan})
