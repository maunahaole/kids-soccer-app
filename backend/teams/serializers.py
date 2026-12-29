from django.conf import settings
from rest_framework import serializers

from library.models import Drill

from .models import FREE_PLAY, MATCH, PERIODS, QUARTERS, Attendance, Event, Membership, Player, Team, TeamDrill, TeamPlan


class OwnTeamMixin:
    """A coach can only add things to their own team, and things don't move between teams."""

    def validate_team(self, team):
        user = self.context["request"].user
        if not team.members.filter(user=user, role=Membership.COACH).exists():
            raise serializers.ValidationError("That isn't your team.")
        if self.instance and self.instance.team_id != team.id:
            raise serializers.ValidationError("This can't move to another team.")
        return team


def check_room(rows, most, message):
    """Refuse a new row once a team or person holds as many as the settings allow."""
    if rows.count() >= most:
        raise serializers.ValidationError(message)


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
    class Meta:
        model = Player
        fields = ["id", "team", "first_name"]
        validators = []  # validate says it in plain words instead

    def validate(self, data):
        team = data.get("team") or self.instance.team
        name = data.get("first_name")
        if not self.instance:
            most = settings.MAX_PLAYERS_PER_TEAM
            check_room(team.players, most, f"A team can have {most} players. Remove one first.")
        # Lineups show first names only, so two players with one name couldn't be told apart.
        same = team.players.filter(first_name__iexact=name).exclude(pk=getattr(self.instance, "pk", None))
        if name and same.exists():
            raise serializers.ValidationError(
                f"There is already a {same[0].first_name} on this team. Add a last initial, like {name} B."
            )
        return data


def drill_keys(team):
    return {FREE_PLAY, MATCH, *Drill.objects.values_list("key", flat=True), *(d.key for d in team.drills.all())}


def check_drills(drills, team):
    if not isinstance(drills, list) or len(drills) != PERIODS or not all(isinstance(d, str) for d in drills):
        raise serializers.ValidationError({"drills": f"Send one drill for each of the {PERIODS} periods."})
    if not {"", *drill_keys(team)}.issuperset(drills):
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
        if not self.instance:
            most = settings.MAX_EVENTS_PER_TEAM
            check_room(team.events, most, f"A team can have {most} games and practices. Delete old ones first.")
        if data.get("drills", []) != []:
            check_drills(data["drills"], team)
        team_plan = data.get("team_plan")
        if team_plan and team_plan.team != team:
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
