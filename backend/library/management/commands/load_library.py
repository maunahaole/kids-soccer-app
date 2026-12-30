import json
from pathlib import Path

from django.core.management.base import BaseCommand, CommandError
from django.db import transaction

from library.models import Drill, PracticePlan, Shape, Skill
from teams.models import PERIODS
from teams.services import forget_library_drills

CONTENT = Path(__file__).resolve().parents[2] / "content" / "library.json"


class Command(BaseCommand):
    help = "Load the drills, skills, shapes and practice plans. Safe to run again: it updates what is there."

    @transaction.atomic
    def handle(self, *args, **options):
        data = json.loads(CONTENT.read_text(encoding="utf-8"))
        # The app shows a weekly plan as free play, its activities, then the match twice (frontend/src/periods.js),
        # which is one drill for each period only with exactly this many. Stop here, before the deploy goes live.
        activities = PERIODS - 3
        for row in data["plans"]:
            if len(row["activities"]) != activities:
                raise CommandError(
                    f"Week {row['week']} has {len(row['activities'])} activities. Every weekly plan needs {activities}."
                )
        kept = {name: [row["key"] for row in data[name]] for name in ("drills", "skills", "shapes")}
        weeks = [row["week"] for row in data["plans"]]
        for row in data["drills"]:
            Drill.objects.update_or_create(key=row.pop("key"), defaults=row)
        for model, name in ((Skill, "skills"), (Shape, "shapes")):
            for order, row in enumerate(data[name]):
                model.objects.update_or_create(key=row.pop("key"), defaults={**row, "order": order})
            model.objects.exclude(key__in=kept[name]).delete()
        drills = {d.key: d for d in Drill.objects.all()}
        for row in data["plans"]:
            activities = row.pop("activities")
            plan, _ = PracticePlan.objects.update_or_create(week=row.pop("week"), defaults=row)
            plan.activities.all().delete()
            for order, a in enumerate(activities, 1):
                plan.activities.create(order=order, **{**a, "drill": drills[a["drill"]]})
        # What left the file leaves the app too. A team's own version of a week that is gone goes with it,
        # and a period that used a drill that is gone is left empty.
        PracticePlan.objects.exclude(week__in=weeks).delete()
        gone = Drill.objects.exclude(key__in=kept["drills"])
        forget_library_drills(list(gone.values_list("key", flat=True)))
        gone.delete()  # last, because a drill can't go while a plan still uses it
        if options["verbosity"] > 0:
            self.stdout.write(self.style.SUCCESS("Coaching library loaded."))
