import json
from pathlib import Path

from django.core.management.base import BaseCommand
from django.db import transaction

from library.models import Drill, PracticePlan, Shape, Skill

CONTENT = Path(__file__).resolve().parents[2] / "content" / "library.json"


class Command(BaseCommand):
    help = "Load the drills, skills, shapes and practice plans. Safe to run again: it updates what is there."

    @transaction.atomic
    def handle(self, *args, **options):
        data = json.loads(CONTENT.read_text(encoding="utf-8"))
        for row in data["drills"]:
            Drill.objects.update_or_create(key=row.pop("key"), defaults=row)
        for model, name in ((Skill, "skills"), (Shape, "shapes")):
            for order, row in enumerate(data[name]):
                model.objects.update_or_create(key=row.pop("key"), defaults={**row, "order": order})
        drills = {d.key: d for d in Drill.objects.all()}
        for row in data["plans"]:
            activities = row.pop("activities")
            plan, _ = PracticePlan.objects.update_or_create(week=row.pop("week"), defaults=row)
            plan.activities.all().delete()
            for order, a in enumerate(activities, 1):
                plan.activities.create(order=order, **{**a, "drill": drills[a["drill"]]})
        self.stdout.write(self.style.SUCCESS("Coaching library loaded."))
