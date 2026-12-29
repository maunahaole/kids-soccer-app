from rest_framework import serializers

from library.models import Drill

from .models import FREE_PLAY, MATCH, PERIODS, QUARTERS, Attendance, Event, Membership, Player, Team, TeamPlan


class OwnTeamMixin:
    """A coach can only add things to their own team, and things don't move between teams."""

    def validate_team(self, team):
        user = self.context["request"].user
        if not team.members.filter(user=user, role=Membership.COACH).exists():
            raise serializers.ValidationError("That isn't your team.")
        if self.instance and self.instance.team_id != team.id:
            raise serializers.ValidationError("This can't move to another team.")
        return team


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
        ]


class PlayerSerializer(OwnTeamMixin, serializers.ModelSerializer):
    class Meta:
        model = Player
        fields = ["id", "team", "first_name"]


def drill_keys():
    return {FREE_PLAY, MATCH, *Drill.objects.values_list("key", flat=True)}


def check_drills(drills):
    if not isinstance(drills, list) or len(drills) != PERIODS or not all(isinstance(d, str) for d in drills):
        raise serializers.ValidationError(f"Send one drill for each of the {PERIODS} periods.")
    if not {"", *drill_keys()}.issuperset(drills):
        raise serializers.ValidationError("That drill isn't in the menu.")
    return drills


class TeamPlanSerializer(OwnTeamMixin, serializers.ModelSerializer):
    class Meta:
        model = TeamPlan
        fields = ["id", "team", "plan", "name", "drills"]
        validators = []  # the view replaces an earlier version instead

    def validate_drills(self, drills):
        return check_drills(drills)

    def validate(self, data):
        if not self.instance and not data.get("plan") and not data.get("name"):
            raise serializers.ValidationError({"name": "Give the plan a name."})
        if self.instance:
            data.pop("plan", None)  # a version stays with its weekly plan
        return data

    def create(self, data):
        if not data.get("plan"):
            return super().create(data)
        team, plan = data.pop("team"), data.pop("plan")
        return TeamPlan.objects.update_or_create(team=team, plan=plan, defaults=data)[0]


class EventSerializer(OwnTeamMixin, serializers.ModelSerializer):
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

    def validate_drills(self, drills):
        return drills if drills == [] else check_drills(drills)

    def validate(self, data):
        team_plan = data.get("team_plan")
        if team_plan and team_plan.team != (data.get("team") or self.instance.team):
            raise serializers.ValidationError({"team_plan": "That isn't your team's plan."})
        start = data.get("start") or self.instance.start
        end = data.get("end") or self.instance.end
        if end <= start:
            raise serializers.ValidationError({"end": "It has to end after it starts."})
        return data


class FavoriteInput(serializers.Serializer):
    drill = serializers.CharField()
    favorite = serializers.BooleanField()

    def validate_drill(self, drill):
        if drill not in drill_keys():
            raise serializers.ValidationError("That drill isn't in the bank.")
        return drill


class ImportInput(serializers.Serializer):
    players = serializers.ListField(child=serializers.DictField(), max_length=40)
    events = serializers.ListField(child=serializers.DictField(), max_length=150)


class AttendanceInput(serializers.Serializer):
    event = serializers.IntegerField()
    player = serializers.IntegerField()
    status = serializers.ChoiceField(choices=Attendance.STATUSES, allow_blank=True)


class SnackInput(serializers.Serializer):
    event = serializers.IntegerField()
    bringing = serializers.BooleanField()


class QuarterInput(serializers.Serializer):
    number = serializers.IntegerField(min_value=1, max_value=QUARTERS)
    playing = serializers.ListField(child=serializers.IntegerField())
    done = serializers.BooleanField(default=False)


class ChildrenInput(serializers.Serializer):
    children = serializers.ListField(child=serializers.IntegerField())


class MemberInput(serializers.Serializer):
    member = serializers.IntegerField()
    role = serializers.ChoiceField(choices=[*Membership.ROLES, ("remove", "Remove")])


class JoinInput(serializers.Serializer):
    code = serializers.CharField(max_length=40)


class MeInput(serializers.Serializer):
    name = serializers.CharField(max_length=40)
