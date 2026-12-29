from django.conf import settings
from django.contrib.auth import login, logout
from django.db import transaction
from django.http import HttpResponse
from django.shortcuts import get_object_or_404
from django.utils.decorators import method_decorator
from django.views.decorators.csrf import csrf_protect, ensure_csrf_cookie
from rest_framework import mixins, status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import APIException, NotFound, ValidationError
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.throttling import SimpleRateThrottle
from rest_framework.views import APIView

from . import demo, drafts, services
from .accounts import client_ip
from .calendar import calendar_feed
from .models import Demo, Event, Membership, Player, Team, TeamDrill, TeamPlan, new_code
from .serializers import (
    AttendanceInput,
    ChildrenInput,
    DraftInput,
    EventSerializer,
    FavoriteInput,
    ImportInput,
    JoinInput,
    MeInput,
    MemberInput,
    PlayerSerializer,
    QuarterInput,
    SnackInput,
    TeamDrillSerializer,
    TeamPlanSerializer,
    TeamSerializer,
    drill_keys,
)


def checked(serializer_class, request):
    serializer = serializer_class(data=request.data)
    serializer.is_valid(raise_exception=True)
    return serializer.validated_data


def me(user):
    teams = user.memberships.select_related("team").order_by("team__name")
    return {
        "name": user.first_name,
        "email": user.email,
        "demo": demo.is_demo(user),
        "teams": [{"id": m.team_id, "name": m.team.name, "role": m.role} for m in teams],
    }


@method_decorator(ensure_csrf_cookie, name="dispatch")
class StartView(APIView):
    """The app's first call: who is signed in, and which ways to sign in this site offers."""

    permission_classes = [AllowAny]

    def get(self, request):
        demo.purge_hourly()
        providers = list(settings.SOCIALACCOUNT_PROVIDERS)
        return Response(
            {
                "me": me(request.user) if request.user.is_authenticated else None,
                "providers": providers,
                "email_works": settings.EMAIL_WORKS,
                # Making an account with a password, and with Google or Apple. Each can be open without the other.
                "signup_open": settings.SIGNUP_OPEN,
                "provider_signup_open": settings.SIGNUP == "open" and bool(providers),
                "demo": settings.DEMO,
            }
        )


class DemoThrottle(SimpleRateThrottle):
    """A few sample teams an hour for one visitor's address. Nobody is signed in yet, so the address is all there is."""

    scope = "demo"

    def get_cache_key(self, request, view):
        return f"throttle-demo-{client_ip(request)}"


class DemoFull(APIException):
    status_code = 503
    default_detail = "Lots of people are trying the demo right now. Try again in a while."


@method_decorator(csrf_protect, name="dispatch")
class DemoView(APIView):
    """Try the app without signing up: a throwaway account with its own sample team, deleted a day later.

    Off unless DEMO=1. It doesn't go through sign-up, so it works while sign-up is closed.
    """

    permission_classes = [AllowAny]
    throttle_classes = [DemoThrottle]

    def post(self, request):
        if not settings.DEMO:
            raise NotFound
        if request.user.is_authenticated:
            raise ValidationError("Sign out first to try the demo.")
        demo.purge()
        if Demo.objects.count() >= settings.MAX_DEMO_ACCOUNTS:
            raise DemoFull
        zone = request.data.get("time_zone") if isinstance(request.data, dict) else None
        user, team = demo.start(zone)
        login(request, user, backend="django.contrib.auth.backends.ModelBackend")
        request.session[demo.SESSION] = True
        return Response({"me": me(user), "team": team.id}, status=status.HTTP_201_CREATED)


class MeView(APIView):
    def patch(self, request):
        request.user.first_name = checked(MeInput, request)["name"]
        request.user.save(update_fields=["first_name"])
        return Response(me(request.user))

    @transaction.atomic
    def delete(self, request):
        """Delete the account. Teams stay with their other coaches."""
        user = request.user
        for member in user.memberships.select_related("team"):
            services.keep_a_coach(member)
        logout(request)
        user.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


class JoinView(APIView):
    """Join a team with the code from its invite link."""

    throttle_scope = "join"

    def post(self, request):
        team = get_object_or_404(Team, invite_code=checked(JoinInput, request)["code"])
        Membership.objects.get_or_create(team=team, user=request.user)
        return Response({"id": team.id})


class CalendarView(APIView):
    """The feed Google Calendar or Apple Calendar follows. They can't sign in, so the code is the key."""

    authentication_classes = []
    permission_classes = [AllowAny]

    def get(self, request, code):
        team = get_object_or_404(Team, calendar_code=code)
        return HttpResponse(calendar_feed(team), content_type="text/calendar; charset=utf-8")


class CreateThrottleMixin:
    """Making new things has its own, tighter rate."""

    throttle_scope = None

    def get_throttles(self):
        if self.action == "create":
            self.throttle_scope = "create"
        return super().get_throttles()


class TeamViewSet(CreateThrottleMixin, viewsets.ModelViewSet):
    """The teams you belong to. Families can read their team page and answer for their own children.

    Each action that changes a team answers with the fresh team page.
    """

    serializer_class = TeamSerializer
    for_families = {
        "list", "retrieve", "create", "team_page", "attendance", "snack", "children", "favorite", "leave",
    }

    def get_queryset(self):
        teams = Team.objects.filter(members__user=self.request.user)
        if self.action not in self.for_families:
            teams = teams.filter(members__user=self.request.user, members__role=Membership.COACH)
        return teams

    def perform_create(self, serializer):
        with transaction.atomic():
            team = serializer.save(demo=demo.is_demo(self.request.user))
            team.members.create(user=self.request.user, role=Membership.COACH)

    def perform_destroy(self, team):
        team_id = team.id
        team.delete()
        services.forget_rotation([team_id])

    def perform_update(self, serializer):
        with transaction.atomic():
            services.fit_lineups(serializer.save())  # in case the number on the field changed

    def member(self):
        return self.get_object().members.select_related("team", "user").get(user=self.request.user)

    def page(self, member):
        return Response(services.team_page(member), headers={"Cache-Control": "private, no-store"})

    @action(detail=True, url_path="page")
    def team_page(self, request, pk=None):
        return self.page(self.member())

    @action(detail=True, methods=["post"])
    def attendance(self, request, pk=None):
        member, data = self.member(), checked(AttendanceInput, request)
        event = get_object_or_404(member.team.events, pk=data["event"])
        player = get_object_or_404(member.team.players, pk=data["player"])
        services.set_attendance(member, event, player, data["status"])
        return self.page(member)

    @action(detail=True, methods=["post"])
    def snack(self, request, pk=None):
        member, data = self.member(), checked(SnackInput, request)
        event = get_object_or_404(member.team.events, pk=data["event"], kind=Event.GAME)
        services.set_snack(member, event, data["bringing"])
        return self.page(member)

    @action(detail=True, methods=["post"])
    def children(self, request, pk=None):
        """Say which players are your children. A coach can also change this for another member."""
        member, data = self.member(), checked(ChildrenInput, request)
        other = get_object_or_404(member.team.members, pk=data.get("member", member.pk))
        services.set_children(member, other, list(member.team.players.filter(pk__in=data["children"])))
        return self.page(member)

    @action(detail=True, methods=["post"])
    def favorite(self, request, pk=None):
        """Mark a drill as a favorite, or stop. Everyone keeps their own list."""
        member, data = self.member(), checked(FavoriteInput, request)
        if data["drill"] not in drill_keys(member.team):
            raise ValidationError("That drill isn't in the bank.")
        with transaction.atomic():  # two quick taps must not undo each other
            favorites = Membership.objects.select_for_update().get(pk=member.pk).favorites
            member.favorites = [d for d in favorites if d != data["drill"]] + [data["drill"]] * data["favorite"]
            member.save(update_fields=["favorites"])
        return self.page(member)

    @action(detail=True)
    def writer(self, request, pk=None):
        """What a model needs to write a drill card, and which paid services this team may use."""
        team = self.get_object()
        return Response(
            {"system": drafts.instructions(team), "schema": drafts.SCHEMA, "services": drafts.services_for(team, request.user)}
        )

    @action(detail=True, methods=["post"])
    def draft(self, request, pk=None):
        """Have Claude or OpenAI write a drill card. Nothing is saved: the coach checks it first."""
        team, data = self.get_object(), checked(DraftInput, request)
        if data["service"] not in drafts.services_for(team, request.user):
            raise ValidationError("That isn't turned on for this team.")
        drafts.count_one(team)
        return Response(drafts.draft(team, data["service"], data["idea"]))

    @action(detail=True, methods=["post"])
    def leave(self, request, pk=None):
        services.leave(self.member())
        return Response(status=status.HTTP_204_NO_CONTENT)

    @action(detail=True, methods=["post"], url_path="new-link")
    def new_link(self, request, pk=None):
        """Turn off the old invite and calendar links, for example if one was posted somewhere public."""
        member = self.member()
        member.team.invite_code = new_code()
        member.team.calendar_code = new_code()
        member.team.save(update_fields=["invite_code", "calendar_code"])
        return self.page(member)

    @action(detail=True, methods=["post"])
    def season(self, request, pk=None):
        """Schedule the practice plans this team hasn't used yet, one a week from the date given."""
        member = self.member()
        if not isinstance(request.data, dict):
            raise ValidationError("Send the first practice's day, times and place.")
        serializer = EventSerializer(
            data={**request.data, "team": member.team_id, "kind": Event.PRACTICE}, context=self.get_serializer_context()
        )
        serializer.is_valid(raise_exception=True)
        services.schedule_season(member.team, serializer.validated_data)
        return self.page(member)

    @action(detail=True, methods=["post"], url_path="import", throttle_scope="import")
    def add_many(self, request, pk=None):
        """Add the players and days a coach checked, all of them or none."""
        member, data = self.member(), checked(ImportInput, request)
        rows = [(PlayerSerializer, row, row.get("first_name")) for row in data["players"]]
        rows += [(EventSerializer, row, row.get("date")) for row in data["events"]]
        with transaction.atomic():
            for serializer_class, row, name in rows:
                serializer = serializer_class(
                    data={**row, "team": member.team_id}, context=self.get_serializer_context()
                )
                if not serializer.is_valid():
                    problem = next(iter(serializer.errors.values()))[0]
                    raise ValidationError(f"{name or 'One row'}: {problem}")
                serializer.save()
            services.fit_lineups(member.team)
        return self.page(member)

    @action(detail=True, methods=["post"], url_path="member")
    def change_member(self, request, pk=None):
        """Make someone a coach or a family member, or remove them."""
        member, data = self.member(), checked(MemberInput, request)
        other = get_object_or_404(member.team.members, pk=data["member"])
        links_changed = services.change_member(member, other, data["role"])
        # After a removal the old invite and calendar links are off. The page has the new ones.
        return Response(
            {**services.team_page(member), "links_changed": links_changed}, headers={"Cache-Control": "private, no-store"}
        )


class CoachOnlyViewSet(
    CreateThrottleMixin,
    mixins.CreateModelMixin, mixins.UpdateModelMixin, mixins.DestroyModelMixin, viewsets.GenericViewSet
):
    model = None

    def get_queryset(self):
        return self.model.objects.filter(
            team__members__user=self.request.user, team__members__role=Membership.COACH
        )


class PlayerViewSet(CoachOnlyViewSet):
    """Lineups set by hand are checked again whenever the roster changes."""

    model = Player
    serializer_class = PlayerSerializer

    @transaction.atomic
    def perform_create(self, serializer):
        services.fit_lineups(serializer.save().team)

    @transaction.atomic
    def perform_destroy(self, player):
        player.delete()
        services.fit_lineups(player.team)


class TeamPlanViewSet(CoachOnlyViewSet):
    model = TeamPlan
    serializer_class = TeamPlanSerializer


class TeamDrillViewSet(CoachOnlyViewSet):
    model = TeamDrill
    serializer_class = TeamDrillSerializer

    def perform_destroy(self, drill):
        services.delete_drill(drill)


class EventViewSet(CoachOnlyViewSet):
    model = Event
    serializer_class = EventSerializer

    def game(self):
        return get_object_or_404(self.get_queryset(), pk=self.kwargs["pk"], kind=Event.GAME)

    def page(self, event):
        member = event.team.members.select_related("team", "user").get(user=self.request.user)
        return Response(services.team_page(member))

    @action(detail=True, methods=["post"])
    def quarter(self, request, pk=None):
        """Save one quarter's lineup, by hand or as played."""
        event, data = self.game(), checked(QuarterInput, request)
        services.save_quarter(event, data["number"], data["playing"], data["done"])
        return self.page(event)

    @action(detail=True, methods=["post"])
    def replan(self, request, pk=None):
        """Forget every saved quarter of this game and plan it again."""
        event = self.game()
        event.saved_quarters.all().delete()
        return self.page(event)
