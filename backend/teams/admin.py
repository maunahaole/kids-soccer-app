from django.contrib import admin

from .models import Attendance, Event, Membership, Player, Team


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
