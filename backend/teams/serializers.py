from django.conf import settings
from rest_framework import serializers

from library.models import Drill

from .models import FREE_PLAY, MATCH, PERIODS, QUARTERS, Attendance, Event, Membership, Player, Team, TeamDrill, TeamPlan


class OwnTeamMixin:
    """A coach can only add things to their own team, and things don't move between teams."""

    def imported(self, team):
        """An import gives its team in the context once it has checked, for all its rows at once, that the team
        is the coach's own and has room for them. Each row then skips those checks instead of asking again."""
        return team is not None and team == self.context.get("team")

    def validate_team(self, team):
        user = self.context["request"].user
        if not self.imported(team) and not team.members.filter(user=user, role=Membership.COACH).exists():
            raise serializers.ValidationError("That isn't your team.")
        if self.instance and self.instance.team_id != team.id:
            raise serializers.ValidationError("This can't move to another team.")
        return team


class TeamField(serializers.PrimaryKeyRelatedField):
    """A row's team. An import gives the team in the context, so each row doesn't look it up again."""

    def to_internal_value(self, data):
        team = self.context.get("team")
        if team is not None and str(data) == str(team.pk):
            return team
        return super().to_internal_value(data)


def row_problem(name, problem):
    """How an import says which row is wrong: by the player's name or the day."""
    return f"{name or 'One row'}: {problem}"


def check_room(rows, most, message, names=None):
    """Refuse a new row once a team or person holds as many as the settings allow.
    An import checks all its rows at once: names are theirs, and the first one that doesn't fit is named."""
    held = rows.count()
    if held + (1 if names is None else len(names)) > most:
        raise serializers.ValidationError(message if names is None else row_problem(names[max(most - held, 0)], message))


def room_for_players(team, names=None):
    """The limit on players, for a single create and an import."""
    most = settings.MAX_PLAYERS_PER_TEAM
    check_room(team.players, most, f"A team can have {most} players. Remove one first.", names)


def room_for_events(team, names=None):
    """The limit on games and practices, for a single create, an import and a season."""
    most = settings.MAX_EVENTS_PER_TEAM
    check_room(team.events, most, f"A team can have {most} games and practices. Delete old ones first.", names)


class TeamSerializer(serializers.ModelSerializer):
    class Meta:
        model = Team
        fields = [
            "id",
            "name",
            "coach_name",
            "contact_email",
            "players_on_field",
            "what_to_bring",
            "time_zone",
        ]

    def validate(self, data):
        if not self.instance:
            most = settings.MAX_TEAMS_PER_COACH
            coaching = self.context["request"].user.memberships.filter(role=Membership.COACH)
            check_room(coaching, most, f"You can coach {most} teams. Delete one you don't need first.")
        return data


class PlayerSerializer(OwnTeamMixin, serializers.ModelSerializer):
    team = TeamField(queryset=Team.objects.all())

    class Meta:
        model = Player
        fields = ["id", "team", "first_name"]
        validators = []  # validate says it in plain words instead

    def validate(self, data):
        team = data.get("team") or self.instance.team
        name = data.get("first_name")
        if not self.imported(team):
            # Lock before counting or comparing names, so two coaches adding a Zoe, or the last free place,
            # at the same moment can't both get through. An import already holds it.
            from .services import lock_team  # services imports this module

            lock_team(team)
        if not self.instance and not self.imported(team):
            room_for_players(team)
        # Lineups show first names only, so two players with one name couldn't be told apart.
        same = team.players.filter(first_name__iexact=name).exclude(pk=getattr(self.instance, "pk", None))
        if name and same.exists():
            raise serializers.ValidationError(
                f"There is already a {same[0].first_name} on this team. Add a last initial, like {name} B."
            )
        return data


def drill_keys(team):
    return {FREE_PLAY, MATCH, *Drill.objects.values_list("key", flat=True), *(d.key for d in team.drills.all())}


def check_drills(drills, team, keys=None):
    """keys is what drill_keys(team) gives, when an import has read the menu once for all its rows."""
    if not isinstance(drills, list) or len(drills) != PERIODS or not all(isinstance(d, str) for d in drills):
        raise serializers.ValidationError({"drills": f"Send one drill for each of the {PERIODS} periods."})
    if not {"", *(drill_keys(team) if keys is None else keys)}.issuperset(drills):
        raise serializers.ValidationError({"drills": "That drill isn't in the menu."})


class PictureSerializer(serializers.Serializer):
    move = serializers.ChoiceField(choices=TeamDrill.MOVES)
    cones = serializers.ChoiceField(choices=TeamDrill.CONES)
    pinnies = serializers.ChoiceField(choices=TeamDrill.PINNIES)
    say = serializers.CharField(max_length=28, allow_blank=True)


class TeamDrillSerializer(OwnTeamMixin, serializers.ModelSerializer):
    cues = serializers.ListField(child=serializers.CharField(max_length=80), max_length=3)
    picture = PictureSerializer()

    class Meta:
        model = TeamDrill
        fields = ["id", "key", "team", "name", "setup", "how", "learning", "cues", "picture"]

    def validate(self, data):
        if not self.instance:
            most = settings.MAX_DRILLS_PER_TEAM
            check_room(data["team"].drills, most, f"A team can have {most} drills of its own. Delete one first.")
        if "picture" in data:
            # A change to one part of the picture keeps the other parts. The front end needs all four to draw it.
            picture = {**(self.instance.picture if self.instance else {}), **data["picture"]}
            if set(picture) != set(PictureSerializer().fields):
                raise serializers.ValidationError({"picture": "Send the whole picture: move, cones, pinnies and say."})
            data["picture"] = picture
        return data

    def create(self, data):
        return TeamDrill.objects.create(**data)

    def update(self, drill, data):
        for name, value in data.items():
            setattr(drill, name, value)
        drill.save()
        return drill


class TeamPlanSerializer(OwnTeamMixin, serializers.ModelSerializer):
    class Meta:
        model = TeamPlan
        fields = ["id", "team", "plan", "name", "drills"]
        validators = []  # the view replaces an earlier version instead

    def validate(self, data):
        if "drills" in data:
            check_drills(data["drills"], data.get("team") or self.instance.team)
        if not self.instance and not data.get("plan") and not data.get("name"):
            raise serializers.ValidationError({"name": "Give the plan a name."})
        if self.instance:
            data.pop("plan", None)  # a version stays with its weekly plan
        elif not (data.get("plan") and data["team"].plans.filter(plan=data["plan"]).exists()):  # that one is replaced
            most = settings.MAX_PLANS_PER_TEAM
            check_room(data["team"].plans, most, f"A team can have {most} plans of its own. Delete one first.")
        return data

    def create(self, data):
        if not data.get("plan"):
            return super().create(data)
        team, plan = data.pop("team"), data.pop("plan")
        return TeamPlan.objects.update_or_create(team=team, plan=plan, defaults=data)[0]


class EventSerializer(OwnTeamMixin, serializers.ModelSerializer):
    team = TeamField(queryset=Team.objects.all())

    class Meta:
        model = Event
        fields = [
            "id",
            "team",
            "kind",
            "date",
            "start",
            "end",
            "arrive_minutes",
            "location",
            "address",
            "note",
            "opponent",
            "plan",
            "team_plan",
            "drills",
        ]

    def validate_date(self, date):
        # Far-off years can't be turned into calendar times, and nobody plans a game for them.
        if not 2000 <= date.year <= 2100:
            raise serializers.ValidationError("Pick a year between 2000 and 2100.")
        return date

    def validate(self, data):
        team = data.get("team") or self.instance.team
        if not self.instance and not self.imported(team):
            room_for_events(team)
        if data.get("drills", []) != []:
            check_drills(data["drills"], team, self.context.get("drill_keys"))
        team_plan = data.get("team_plan")
        if team_plan and team_plan.team_id != team.id:
            raise serializers.ValidationError({"team_plan": "That isn't your team's plan."})
        start = data.get("start") or self.instance.start
        end = data.get("end") or self.instance.end
        if end <= start:
            raise serializers.ValidationError({"end": "It has to end after it starts."})
        return data


def an_id():
    """A row's number. Anything bigger can't be looked up in the database."""
    return serializers.IntegerField(min_value=1, max_value=2**31 - 1)


class FavoriteInput(serializers.Serializer):
    drill = serializers.CharField()
    favorite = serializers.BooleanField()


class DraftInput(serializers.Serializer):
    service = serializers.CharField()
    idea = serializers.CharField(max_length=1000)


class ImportInput(serializers.Serializer):
    players = serializers.ListField(child=serializers.DictField(), max_length=40)
    events = serializers.ListField(child=serializers.DictField(), max_length=150)


class AttendanceInput(serializers.Serializer):
    event = an_id()
    player = an_id()
    status = serializers.ChoiceField(choices=Attendance.STATUSES, allow_blank=True)


class SnackInput(serializers.Serializer):
    event = an_id()
    bringing = serializers.BooleanField()


class QuarterInput(serializers.Serializer):
    number = serializers.IntegerField(min_value=1, max_value=QUARTERS)
    playing = serializers.ListField(child=an_id(), max_length=11)
    done = serializers.BooleanField(default=False)


class ChildrenInput(serializers.Serializer):
    children = serializers.ListField(child=an_id(), max_length=100)
    # A coach can pick for someone else, or undo what they picked.
    member = serializers.IntegerField(required=False, min_value=1, max_value=2**31 - 1)


class MemberInput(serializers.Serializer):
    member = an_id()
    role = serializers.ChoiceField(choices=[*Membership.ROLES, ("remove", "Remove")])


class JoinInput(serializers.Serializer):
    code = serializers.CharField(max_length=40)


class MeInput(serializers.Serializer):
    name = serializers.CharField(max_length=40)
