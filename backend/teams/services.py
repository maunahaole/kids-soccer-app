from datetime import timedelta

from django.db import transaction
from django.utils import timezone
from rest_framework.exceptions import PermissionDenied, ValidationError

from library.models import PracticePlan

from .models import Attendance, Event, Membership
from .rotation import GameState, Saved, plan_season, totals


def build_rotation(team, players, events):
    """events must have attendance and saved quarters prefetched, as team_page does."""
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
    season = plan_season(ids, states, team.players_on_field)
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


def person(member):
    return member.user.first_name or "A family"


def team_page(member):
    """Everything one member may see of their team. Coach-only details are added only for a coach."""
    team = member.team
    players = list(team.players.all())
    events = list(
        team.events.select_related("snack_by__user").prefetch_related(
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
            "calendar_path": f"/api/calendar/{team.calendar_code}.ics",
        },
        "me": {"role": member.role, "children": [p.id for p in member.children.all()], "favorites": member.favorites},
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
        "today": timezone.localdate(),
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
                "is_me": m.id == member.id,
            }
            for m in team.members.select_related("user").prefetch_related("children")
        ]
    return page


@transaction.atomic
def delete_drill(drill):
    """Delete a team's drill, and leave its periods empty wherever it was used."""
    key, team = drill.key, drill.team
    for thing in [*team.plans.all(), *team.events.all()]:
        if key in thing.drills:
            thing.drills = ["" if d == key else d for d in thing.drills]
            thing.save(update_fields=["drills"])
    for member in team.members.all():
        if key in member.favorites:
            member.favorites.remove(key)
            member.save(update_fields=["favorites"])
    drill.delete()


@transaction.atomic
def set_attendance(member, event, player, status):
    """status "" clears the answer. Families answer for their own children, until the day or game has begun."""
    if not member.is_coach:
        if not member.children.filter(pk=player.pk).exists():
            raise PermissionDenied("You can only answer for your own children.")
        if event.date < timezone.localdate():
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
        # Lineups set by hand no longer fit who is there. Quarters already played stay.
        event.saved_quarters.filter(done=False).delete()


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
    if event.date < timezone.localdate():
        raise ValidationError("That game is over.")
    rows = Event.objects.filter(pk=event.pk)
    if bringing:
        if not rows.filter(snack_by=None).update(snack_by=member):
            raise ValidationError("Another family already took that date.")
    elif not (rows if member.is_coach else rows.filter(snack_by=member)).update(snack_by=None):
        raise PermissionDenied("That's another family's date.")


def keep_a_coach(member):
    """Call before a coach leaves or becomes a family member."""
    others = Membership.objects.filter(team=member.team, role=Membership.COACH).exclude(pk=member.pk)
    if member.is_coach and not others.exists():
        raise ValidationError(f"{member.team.name} needs a coach. Make someone else a coach first, or delete the team.")


@transaction.atomic
def schedule_season(team, first):
    """One practice a week from the first one's date. A practice already on that day gets the plan instead."""
    used = team.events.filter(plan__isnull=False).values("plan")
    for week, plan in enumerate(PracticePlan.objects.exclude(pk__in=used)):
        date = first["date"] + timedelta(weeks=week)
        practice = team.events.filter(kind=Event.PRACTICE, date=date, plan=None).first()
        if practice:
            if not practice.team_plan and not practice.drills:  # otherwise the coach already picked
                practice.plan = plan
                practice.save(update_fields=["plan"])
        else:
            Event.objects.create(**{**first, "date": date, "plan": plan})
