"""Shared coaching content: drills, skills, 3v3 shapes and practice plans. No team or family data lives here."""

from django.db import models


class Drill(models.Model):
    key = models.SlugField(unique=True, help_text="Also names the moving picture in the front end.")
    name = models.CharField(max_length=80)
    setup = models.TextField()
    how = models.TextField()
    video = models.CharField(max_length=40, blank=True, help_text="Last part of an https://aysou.video/ link.")

    def __str__(self):
        return self.name


class PracticePlan(models.Model):
    week = models.PositiveSmallIntegerField(unique=True)
    skill = models.CharField(max_length=80)
    tip = models.CharField(max_length=160)
    question = models.CharField(max_length=200, help_text="Something to ask on the way home.")
    match_learning = models.CharField(max_length=200)
    match_cues = models.JSONField(default=list)

    class Meta:
        ordering = ["week"]

    def __str__(self):
        return f"Week {self.week}: {self.skill}"


class Activity(models.Model):
    plan = models.ForeignKey(PracticePlan, related_name="activities", on_delete=models.CASCADE)
    drill = models.ForeignKey(Drill, on_delete=models.PROTECT)
    order = models.PositiveSmallIntegerField()
    title = models.CharField(max_length=80, blank=True, help_text="Used instead of the drill's name.")
    picture = models.SlugField(blank=True, help_text="Used instead of the drill's own picture.")
    today = models.CharField(max_length=240, blank=True, help_text="What is different this week.")
    learning = models.CharField(max_length=200)
    cues = models.JSONField(default=list)

    class Meta:
        ordering = ["order"]
        verbose_name_plural = "activities"

    def __str__(self):
        return f"{self.plan} / {self.title or self.drill}"


class Skill(models.Model):
    key = models.SlugField(unique=True)
    order = models.PositiveSmallIntegerField(default=0)
    name = models.CharField(max_length=80)
    cue = models.CharField(max_length=160)
    why = models.CharField(max_length=240)
    steps = models.JSONField(default=list)
    fix = models.CharField(max_length=240)
    video = models.CharField(max_length=40, blank=True)
    weeks = models.JSONField(default=list, help_text="Weeks of the practice plan that teach it.")

    class Meta:
        ordering = ["order"]

    def __str__(self):
        return self.name


class Shape(models.Model):
    GROUPS = [("offense", "Offense"), ("defense", "Defense"), ("sets", "Set pieces")]
    key = models.SlugField(unique=True)
    order = models.PositiveSmallIntegerField(default=0)
    group = models.CharField(max_length=10, choices=GROUPS)
    name = models.CharField(max_length=80)
    how = models.TextField()
    setup = models.TextField()
    when = models.TextField()
    fourth = models.TextField(help_text="What the fourth player does, or a reminder for a set piece.")

    class Meta:
        ordering = ["order"]

    def __str__(self):
        return self.name
