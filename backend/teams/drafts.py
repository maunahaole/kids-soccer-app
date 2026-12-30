"""Writing a drill card from a coach's idea.

The coach's own browser asks Ollama, with the instructions and schema from here. Claude and OpenAI are asked from
this server, so their keys never reach a browser. Only the coach's idea and the number of players are sent.
"""

import json
import logging

from django.conf import settings
from django.db.models import F
from django.utils import timezone
from rest_framework.exceptions import APIException, Throttled

from . import demo
from .models import DraftDay, TeamDrill

log = logging.getLogger(__name__)
SECONDS = 60  # each try, and there is one more
# A card is a few hundred tokens. The model's own thinking counts toward this too, so it isn't lower.
MAX_TOKENS = 3000

TEXT = {"type": "string"}


def _object(**fields):
    return {"type": "object", "properties": fields, "required": list(fields), "additionalProperties": False}


SCHEMA = _object(
    name=TEXT,
    setup=TEXT,
    how=TEXT,
    learning=TEXT,
    cues={"type": "array", "items": TEXT},
    picture=_object(
        move={"type": "string", "enum": TeamDrill.MOVES},
        cones={"type": "string", "enum": TeamDrill.CONES},
        pinnies={"type": "string", "enum": TeamDrill.PINNIES},
        say=TEXT,
    ),
)

INSTRUCTIONS = """You write practice drill cards for the volunteer coach of a children's soccer team of {players} players, about 5 to 8 years old. \
The coach gives an idea. Turn it into one drill that teaches a skill and lasts 10 minutes. \
Always call it a drill. "Game" means only a scheduled game against another team, so never use it for a drill.

What must be true of every drill:
- It's play, not a lecture or an exercise. Every player is moving, and nobody waits in a long line.
- Only the players play. Coaches and parents never join in; the coach can only call things out.
- The field is 30 steps long and 20 steps wide, with a net in the middle of each end and a pole at each corner. \
The nets are called Goal A and Goal B in every drill; when the players shoot at one net, say which.
- The gear is short cones, tall cones, red and blue pinnies, and a ball for each player. Small goals are made of two tall cones. Use nothing else.
- It's safe: the ball is only played with the feet. Players this young never head the ball, slide tackle or push, and nobody kicks a ball at a \
person. If the idea asks for one of these, write a drill about kicking or stopping the ball with the feet instead.
- It works with {players} players. Say how many play each part.

Keep the coach's idea and its story. Fill in the card in plain, short words, in the language of the idea:
- name: a fun name for children, 2 to 4 words.
- setup: where the cones, balls and players go, with sizes in steps. 1 or 2 sentences, at most 250 letters.
- how: what the players do step by step, how to score a point, and one way to make it harder. 3 to 5 sentences, at most 500 letters.
- learning: the skill it teaches, and which part of the foot to use. One short phrase, at most 120 letters.
- cues: exactly 3 things the coach calls out to the players. At most 6 words each.
- picture: the closest match for a moving picture of the drill.
  - move: across (everyone dribbles from end to end), around (everyone dribbles in a space), passing (partners pass), \
keepaway (a group keeps the ball from defenders), shooting (players shoot at the nets), knock (kicking balls at tall cones), \
chase (taggers try to win balls from dribblers), duel (pairs battle for one ball), relay (two teams race around a cone and back), \
game (two teams play a match).
  - cones: none, gates (small gates to go through), zones (two lines that make three zones), square (one big square), weave (a row to weave around).
  - pinnies: two if there are two teams (red against blue), or else one.
  - say: what the coach shouts at the start, at most 24 letters.

Here is a good card for the idea "a race home with the ball". Write a different one, about the coach's own idea:
{example}"""

EXAMPLE = {
    "name": "Bears Go Home",
    "setup": "Mark a square 15 steps wide with 4 short cones. Every player stands inside it with a ball.",
    "how": "Players are bears who dribble around the forest. When the coach calls “Home!”, each bear dribbles to a cone and stops the ball "
    "with the sole of the foot. The first bear home gets a point. To make it harder, use only the weaker foot.",
    "learning": "stopping the ball with the sole of the foot",
    "cues": ["Tiny touches!", "Eyes up, bears!", "Foot on top to stop!"],
    "picture": {"move": "around", "cones": "square", "pinnies": "one", "say": "Bears, go home!"},
}


def instructions(team):
    return INSTRUCTIONS.format(players=team.players.count() or 6, example=json.dumps(EXAMPLE, ensure_ascii=False))


class DraftFailed(APIException):
    status_code = 502
    default_detail = "That didn't work. Try again, or use Ollama."


def services_for(team, user):
    """The paid services this person may use for this team. A demo account never may: anyone can make one."""
    if demo.is_demo(user) or (not settings.DEBUG and team.id not in settings.AI_TEAMS):
        return []
    keys = {"claude": settings.ANTHROPIC_API_KEY, "openai": settings.OPENAI_API_KEY}
    return [name for name, key in keys.items() if key]


def count_one(team):
    """Count a paid card against the team's day, or refuse it. The whole team shares the count, so adding
    coaches doesn't add cards, and it is kept in the database, so a restart doesn't forget it."""
    most = settings.DRAFTS_PER_TEAM_PER_DAY
    day, _ = DraftDay.objects.get_or_create(team=team, day=timezone.localdate())
    # One step in the database, so two coaches asking at once can't both take the last card.
    if not DraftDay.objects.filter(pk=day.pk, count__lt=most).update(count=F("count") + 1):
        raise Throttled(detail=f"Your team has used its {most} cards for today. Try again tomorrow, or use Ollama.")


def draft(team, service, idea):
    ask = {"claude": ask_claude, "openai": ask_openai}[service]
    answer = ask(instructions(team), idea)
    try:
        return json.loads(answer)
    except (TypeError, ValueError):
        raise DraftFailed("The answer didn't make sense. Try again.") from None


def _failed(service, error, errors):
    """What to tell the coach. The details go to the log, never the key."""
    log.warning("%s could not write a drill: %s %s", service, type(error).__name__, getattr(error, "status_code", ""))
    if isinstance(error, (errors.AuthenticationError, errors.PermissionDeniedError)):
        return DraftFailed(f"{service} didn't accept the key. Check it where the app is hosted.")
    if isinstance(error, errors.NotFoundError):
        return DraftFailed(f"{service} doesn't know that model. Check the model's name where the app is hosted.")
    if isinstance(error, errors.RateLimitError):
        return DraftFailed(f"{service} is busy, or the account is out of credit. Try again later, or use Ollama.")
    if isinstance(error, errors.APIConnectionError):
        return DraftFailed(f"{service} didn't answer. Try again in a minute.")
    return DraftFailed()


# The libraries are big, so they're only loaded when somebody uses them.
def ask_claude(system, idea):
    import anthropic

    client = anthropic.Anthropic(api_key=settings.ANTHROPIC_API_KEY, timeout=SECONDS, max_retries=1)
    try:
        reply = client.beta.messages.create(
            model=settings.ANTHROPIC_MODEL,
            max_tokens=MAX_TOKENS,
            system=system,
            messages=[{"role": "user", "content": idea}],
            output_config={"effort": "medium", "format": {"type": "json_schema", "schema": SCHEMA}},
            # If the model declines, another one answers instead.
            betas=["server-side-fallback-2026-07-01"],
            fallbacks="default",
        )
    except anthropic.APIError as error:
        raise _failed("Claude", error, anthropic) from None
    if reply.stop_reason != "end_turn":
        log.warning("Claude stopped early: %s", reply.stop_reason)
        raise DraftFailed("Claude couldn't write that one. Try describing it another way.")
    return next((b.text for b in reversed(reply.content) if b.type == "text"), None)


def ask_openai(system, idea):
    import openai

    client = openai.OpenAI(api_key=settings.OPENAI_API_KEY, timeout=SECONDS, max_retries=1)
    try:
        reply = client.responses.create(
            model=settings.OPENAI_MODEL,
            instructions=system,
            input=idea,
            max_output_tokens=MAX_TOKENS,
            store=False,
            text={"format": {"type": "json_schema", "name": "drill_card", "strict": True, "schema": SCHEMA}},
        )
    except openai.APIError as error:
        raise _failed("OpenAI", error, openai) from None
    if reply.status != "completed" or not reply.output_text:
        log.warning("OpenAI stopped early: %s", reply.status)
        raise DraftFailed("OpenAI couldn't write that one. Try describing it another way.")
    return reply.output_text
