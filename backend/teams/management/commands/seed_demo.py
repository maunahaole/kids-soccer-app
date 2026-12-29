from datetime import date, time, timedelta

from allauth.account.models import EmailAddress
from django.conf import settings
from django.contrib.auth import get_user_model
from django.core.management import call_command
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction
from django.utils import timezone

from library.models import PracticePlan
from teams.models import Attendance, Event, Membership, Team

PASSWORD, CODE = "demo-pass", "demo"
PLAYERS = ["Aria", "Beck", "Cleo", "Dash", "Ellie", "Finn"]
GAME_TIMES = [(12, 13), (12, 13), (10, 11), (12, 13), (10, 11), (9, 10), (13, 14), (12, 13)]


def demo_user(email, name):
    user, _ = get_user_model().objects.get_or_create(username=email, defaults={"email": email})
    user.first_name = name
    user.set_password(PASSWORD)
    user.save()
    EmailAddress.objects.update_or_create(user=user, email=email, defaults={"verified": True, "primary": True})
    return user


def next_weekday(day: date, weekday: int) -> date:
    return day + timedelta((weekday - day.weekday()) % 7)


class Command(BaseCommand):
    help = "Make a sample team with made-up names. Running it again resets the sample team."

    @transaction.atomic
    def handle(self, *args, **options):
        if not settings.DEBUG:
            raise CommandError("The sample team has a public password, so it only works with DEBUG=1.")
        call_command("load_library")
        Team.objects.filter(invite_code=CODE).delete()
        team = Team.objects.create(
            name="Sea Turtles",
            coach_name="Coach Sam",
            contact_email="coach@example.com",
            what_to_bring="Covered shoes, shin guards covered by socks, a size 3 ball and water",
            invite_code=CODE,
        )
        players = [team.players.create(first_name=n) for n in PLAYERS]
        team.members.create(user=demo_user("coach@example.com", "Sam"), role=Membership.COACH)
        parent = team.members.create(user=demo_user("parent@example.com", "Alex"))
        parent.children.set(players[:1])

        # Always a season that is just about to start, whatever day this runs.
        first = next_weekday(timezone.localdate(), 2)
        for plan in PracticePlan.objects.all():
            team.events.create(
                kind=Event.PRACTICE,
                date=first + timedelta(weeks=plan.week - 1),
                start=time(17),
                end=time(18),
                location="Sample Park",
                address="100 Example St",
                note="Meet by the big tree",
                plan=plan,
            )
        saturday = next_weekday(first + timedelta(weeks=1), 5)
        games = [
            team.events.create(
                kind=Event.GAME,
                date=saturday + timedelta(weeks=i),
                start=time(a),
                end=time(b),
                arrive_minutes=15,
                location="Example Fields",
                address="200 Example Ave",
                note="Field 4",
                opponent=f"Sample Team {i % 4 + 1}",
            )
            for i, (a, b) in enumerate(GAME_TIMES)
        ]
        games[1].attendance.create(player=players[4], status=Attendance.NOT_COMING)
        games[0].snack_by = parent
        games[0].save()
        self.stdout.write(
            self.style.SUCCESS(
                "Sample team ready. Sign in at http://localhost:5173 with the password "
                f"{PASSWORD}:\n  coach@example.com   the coach\n  parent@example.com  a parent\n"
                f"Invite link: http://localhost:5173/join/{CODE}"
            )
        )
