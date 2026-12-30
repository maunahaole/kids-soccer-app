import secrets
from functools import cache
from zoneinfo import available_timezones

from django.conf import settings
from django.core.exceptions import ValidationError
from django.core.validators import MaxValueValidator, MinValueValidator
from django.db import models
from django.db.models import F, Q

QUARTERS = 4
# A practice has free play before it starts (period 0), then six periods of 10 minutes.
# After them come a cool-down and cleanup, which are the same every time.
PERIODS = 7
# What can go in a period besides the drills in the library.
FREE_PLAY, MATCH = "free", "match"


def new_code():
    return secrets.token_urlsafe(16)


def server_time_zone():
    return settings.TIME_ZONE


@cache
def time_zones():
    # Only real places and UTC. Linux also lists files such as "localtime", which mean
    # "whatever this server uses" and would change a team's times if the app moved.
    return {name for name in available_timezones() if "/" in name or name == "UTC"}


def a_time_zone(name):
    if name not in time_zones():
        raise ValidationError("Pick a time zone from the list, such as Pacific/Honolulu.")


class Team(models.Model):
    name = models.CharField(max_length=80)
    coach_name = models.CharField(max_length=80)
    contact_email = models.EmailField(blank=True)
    players_on_field = models.PositiveSmallIntegerField(
        default=4, validators=[MinValueValidator(1), MaxValueValidator(11)]
    )
    what_to_bring = models.CharField(max_length=240, blank=True)
    # Games are stored as a day and a clock time where the team plays. This says where that is,
    # for the calendar feed and for when a day counts as over.
    time_zone = models.CharField(max_length=64, default=server_time_zone, validators=[a_time_zone])
    # Whoever has the invite link can join and see first names and the schedule, so the code can't be guessed.
    invite_code = models.CharField(max_length=40, unique=True, default=new_code, editable=False)
    # The calendar link gets its own code: it is handed to Google or Apple, and must not let anyone join.
    calendar_code = models.CharField(max_length=40, unique=True, default=new_code, editable=False)
    # Made by a demo account. Only these are deleted when old demo accounts are cleared out.
    demo = models.BooleanField(default=False, editable=False)

    class Meta:
        ordering = ["name"]

    def __str__(self):
        return self.name


class Player(models.Model):
    team = models.ForeignKey(Team, related_name="players", on_delete=models.CASCADE)
    first_name = models.CharField(max_length=40, help_text="First name only. Families can see it.")

    class Meta:
        ordering = ["first_name", "id"]
        constraints = [models.UniqueConstraint(fields=["team", "first_name"], name="one_name_per_team")]

    def __str__(self):
        return self.first_name


class Membership(models.Model):
    COACH, FAMILY = "coach", "family"
    ROLES = [(COACH, "Coach"), (FAMILY, "Family")]

    team = models.ForeignKey(Team, related_name="members", on_delete=models.CASCADE)
    user = models.ForeignKey(settings.AUTH_USER_MODEL, related_name="memberships", on_delete=models.CASCADE)
    role = models.CharField(max_length=10, choices=ROLES, default=FAMILY)
    children = models.ManyToManyField(Player, related_name="families", blank=True)
    # A family member says which players are theirs, and answers for them once a coach has agreed.
    confirmed = models.BooleanField(default=False, help_text="A coach has agreed to this person's players.")
    favorites = models.JSONField(default=list, blank=True, help_text="The keys of this person's favorite drills.")

    class Meta:
        ordering = ["id"]
        constraints = [models.UniqueConstraint(fields=["team", "user"], name="one_membership_per_team")]

    def __str__(self):
        return f"{self.user} in {self.team}"

    @property
    def is_coach(self):
        return self.role == self.COACH


class Demo(models.Model):
    """An account the site made for a visitor who is trying the sample team. It has no password and no real
    email address, and purge_demo deletes it, with the demo teams only such accounts coach, after a day."""

    user = models.OneToOneField(settings.AUTH_USER_MODEL, related_name="demo", on_delete=models.CASCADE)
    made = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return f"{self.user} since {self.made:%Y-%m-%d %H:%M}"


def is_demo(user):
    """The one copy of this check, next to Demo, so that nothing has to import demo or services for it."""
    return bool(user and user.pk) and Demo.objects.filter(user_id=user.pk).exists()


class TeamPlan(models.Model):
    """A practice plan a coach made: the team's own version of a weekly plan, or a custom one from scratch."""

    team = models.ForeignKey(Team, related_name="plans", on_delete=models.CASCADE)
    plan = models.ForeignKey(
        "library.PracticePlan", null=True, blank=True, on_delete=models.CASCADE, help_text="The weekly plan it changes."
    )
    name = models.CharField(max_length=60, blank=True, help_text="Only for a custom plan.")
    drills = models.JSONField(help_text="A drill's key for each period, 0 to 6.")

    class Meta:
        ordering = ["id"]
        constraints = [models.UniqueConstraint(fields=["team", "plan"], name="one_version_per_plan")]

    def __str__(self):
        return self.name or str(self.plan)


class TeamDrill(models.Model):
    """A drill card a coach made. Practices and plans name it by its key, like the drills in the library."""

    MOVES = ["across", "around", "passing", "keepaway", "shooting", "knock", "chase", "duel", "relay", "game"]
    CONES = ["none", "gates", "zones", "square", "weave"]
    PINNIES = ["one", "two"]

    team = models.ForeignKey(Team, related_name="drills", on_delete=models.CASCADE)
    name = models.CharField(max_length=60)
    setup = models.CharField(max_length=300)
    how = models.CharField(max_length=700)
    learning = models.CharField(max_length=160, blank=True)
    cues = models.JSONField(default=list, blank=True)
    picture = models.JSONField(help_text="How to draw it: move, cones, pinnies, and what the coach in the picture says.")

    class Meta:
        ordering = ["id"]

    def __str__(self):
        return self.name

    @property
    def key(self):
        return f"team-{self.id}"


class Event(models.Model):
    GAME, PRACTICE = "game", "practice"
    KINDS = [(GAME, "Game"), (PRACTICE, "Practice")]

    team = models.ForeignKey(Team, related_name="events", on_delete=models.CASCADE)
    kind = models.CharField(max_length=10, choices=KINDS)
    date = models.DateField()
    start = models.TimeField()
    end = models.TimeField()
    arrive_minutes = models.PositiveSmallIntegerField(
        default=0, validators=[MaxValueValidator(240)], help_text="Minutes to arrive before the start."
    )
    location = models.CharField(max_length=120)
    address = models.CharField(max_length=200, blank=True)
    note = models.CharField(max_length=200, blank=True)
    opponent = models.CharField(max_length=80, blank=True, help_text="Only the coach sees this.")
    plan = models.ForeignKey("library.PracticePlan", null=True, blank=True, on_delete=models.SET_NULL)
    team_plan = models.ForeignKey(TeamPlan, null=True, blank=True, related_name="events", on_delete=models.SET_NULL)
    drills = models.JSONField(
        default=list, blank=True, help_text="A drill's key for each period, 0 to 6. Empty means the plan's own drills."
    )
    snack_by = models.ForeignKey(Membership, null=True, blank=True, related_name="snacks", on_delete=models.SET_NULL)

    class Meta:
        ordering = ["date", "start", "id"]
        constraints = [models.CheckConstraint(condition=Q(end__gt=F("start")), name="ends_after_it_starts")]

    def __str__(self):
        return f"{self.get_kind_display()} {self.date}"


class DraftDay(models.Model):
    """How many paid drill cards a team asked for on one day. Each one costs the owner of the key money."""

    team = models.ForeignKey(Team, related_name="draft_days", on_delete=models.CASCADE)
    day = models.DateField()
    count = models.PositiveIntegerField(default=0)

    class Meta:
        constraints = [models.UniqueConstraint(fields=["team", "day"], name="one_count_per_day")]


class Attendance(models.Model):
    COMING, NOT_COMING = "coming", "not_coming"
    STATUSES = [(COMING, "Coming"), (NOT_COMING, "Not coming")]

    event = models.ForeignKey(Event, related_name="attendance", on_delete=models.CASCADE)
    player = models.ForeignKey(Player, related_name="attendance", on_delete=models.CASCADE)
    status = models.CharField(max_length=12, choices=STATUSES)

    class Meta:
        verbose_name_plural = "attendance"
        constraints = [models.UniqueConstraint(fields=["event", "player"], name="one_answer_per_event")]


class SavedQuarter(models.Model):
    """A quarter the coach set by hand or already played. Every other quarter is planned from scratch."""

    event = models.ForeignKey(Event, related_name="saved_quarters", on_delete=models.CASCADE)
    number = models.PositiveSmallIntegerField(validators=[MinValueValidator(1), MaxValueValidator(QUARTERS)])
    playing = models.ManyToManyField(Player, related_name="+")
    present = models.ManyToManyField(Player, related_name="+")
    done = models.BooleanField(default=False)

    class Meta:
        ordering = ["number"]
        constraints = [models.UniqueConstraint(fields=["event", "number"], name="one_lineup_per_quarter")]
