from django.contrib import admin

from .models import Attendance, Demo, Event, Membership, Player, Team, TeamDrill, TeamPlan


class MembershipInline(admin.TabularInline):
    model = Membership
    extra = 0


class PlayerInline(admin.TabularInline):
    model = Player
    extra = 0


@admin.register(Team)
class TeamAdmin(admin.ModelAdmin):
    inlines = [MembershipInline, PlayerInline]


@admin.register(Event)
class EventAdmin(admin.ModelAdmin):
    list_display = ["date", "kind", "team", "start", "location"]
    list_filter = ["team", "kind"]


admin.site.register(Attendance)


@admin.register(Demo)
class DemoAdmin(admin.ModelAdmin):
    list_display = ["user", "made"]


@admin.register(TeamPlan)
class TeamPlanAdmin(admin.ModelAdmin):
    list_display = ["__str__", "team"]
    list_filter = ["team"]


@admin.register(TeamDrill)
class TeamDrillAdmin(admin.ModelAdmin):
    list_display = ["name", "team"]
    list_filter = ["team"]
