from rest_framework import serializers

from .models import Activity, Drill, PracticePlan, Shape, Skill


class DrillSerializer(serializers.ModelSerializer):
    class Meta:
        model = Drill
        fields = ["key", "name", "setup", "how", "video"]


class ActivitySerializer(serializers.ModelSerializer):
    drill = serializers.SlugRelatedField(slug_field="key", read_only=True)

    class Meta:
        model = Activity
        fields = ["drill", "title", "picture", "today", "learning", "cues"]


class PracticePlanSerializer(serializers.ModelSerializer):
    activities = ActivitySerializer(many=True, read_only=True)

    class Meta:
        model = PracticePlan
        fields = ["id", "week", "skill", "tip", "question", "match_learning", "match_cues", "activities"]


class SkillSerializer(serializers.ModelSerializer):
    class Meta:
        model = Skill
        fields = ["key", "name", "cue", "why", "steps", "fix", "video", "weeks"]


class ShapeSerializer(serializers.ModelSerializer):
    class Meta:
        model = Shape
        fields = ["key", "group", "name", "how", "setup", "when", "fourth"]
