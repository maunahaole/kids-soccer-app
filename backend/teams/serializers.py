from rest_framework import serializers

from library.models import Drill

from .models import FREE_PLAY, MATCH, PERIODS, QUARTERS, Attendance, Event, Membership, Player, Team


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
            "drills",
        ]

    def validate_drills(self, drills):
        if drills == []:
            return drills
        if not isinstance(drills, list) or len(drills) != PERIODS or not all(isinstance(d, str) for d in drills):
            raise serializers.ValidationError(f"Send one drill for each of the {PERIODS} periods.")
        known = {"", FREE_PLAY, MATCH, *Drill.objects.values_list("key", flat=True)}
        if not known.issuperset(drills):
            raise serializers.ValidationError("That drill isn't in the menu.")
        return drills

    def validate(self, data):
        start = data.get("start") or self.instance.start
        end = data.get("end") or self.instance.end
        if end <= start:
            raise serializers.ValidationError({"end": "It has to end after it starts."})
        return data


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
