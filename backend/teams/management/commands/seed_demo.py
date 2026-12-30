from allauth.account.models import EmailAddress
from django.conf import settings
from django.contrib.auth import get_user_model
from django.core.management import call_command
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction

from teams.demo import sample_team
from teams.models import Team

PASSWORD, CODE = "demo-pass", "demo"


def demo_user(email, name):
    user, _ = get_user_model().objects.get_or_create(username=email, defaults={"email": email})
    user.first_name = name
    user.set_password(PASSWORD)
    user.save()
    EmailAddress.objects.update_or_create(user=user, email=email, defaults={"verified": True, "primary": True})
    return user


class Command(BaseCommand):
    help = "Make a sample team with made-up names. Running it again resets the sample team."

    @transaction.atomic
    def handle(self, *args, **options):
        if not settings.DEBUG:
            raise CommandError(
                "The sample team has a public password, so it only works with DEBUG=1. Online, set DEMO=1 instead: "
                "each visitor then gets a private copy with no password."
            )
        call_command("load_library", stdout=self.stdout, verbosity=options["verbosity"])
        Team.objects.filter(invite_code=CODE).delete()
        sample_team(demo_user("coach@example.com", "Sam"), demo_user("parent@example.com", "Alex"), invite_code=CODE)
        self.stdout.write(
            self.style.SUCCESS(
                "Sample team ready. Sign in at http://localhost:5173 with the password "
                f"{PASSWORD}:\n  coach@example.com   the coach\n  parent@example.com  a parent\n"
                f"Invite link: http://localhost:5173/join/{CODE}"
            )
        )
