from django.conf import settings
from django.core.management.base import BaseCommand

from teams import demo


class Command(BaseCommand):
    help = "Delete old demo accounts and their sample teams. The demo also does this whenever a visitor starts one."

    def add_arguments(self, parser):
        parser.add_argument("--hours", type=float, default=settings.DEMO_HOURS, help="How old, in hours. 0 deletes all.")

    def handle(self, *args, **options):
        self.stdout.write(f"Deleted {demo.purge(options['hours'])} demo accounts.")
