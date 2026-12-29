from django.contrib import admin

from .models import Activity, Drill, PracticePlan, Shape, Skill


class ActivityInline(admin.TabularInline):
    model = Activity
    extra = 0


@admin.register(PracticePlan)
class PracticePlanAdmin(admin.ModelAdmin):
    inlines = [ActivityInline]


admin.site.register([Drill, Skill, Shape])
