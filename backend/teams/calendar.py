"""A calendar feed (iCalendar, RFC 5545) that calendar apps subscribe to. It has no names on it."""

from datetime import UTC, datetime, timedelta
from zoneinfo import ZoneInfo

from django.utils import timezone

from .models import Event


def _text(value):
    for old, new in (("\\", "\\\\"), (";", "\\;"), (",", "\\,"), ("\r", ""), ("\n", "\\n")):
        value = value.replace(old, new)
    return value


def _fold(line):
    """Lines may be 75 bytes long. Longer ones continue on the next line after a space."""
    parts, now = [], ""
    for char in line:
        if len((now + char).encode()) > 75:
            parts.append(now)
            now = " "
        now += char
    return "\r\n".join([*parts, now])


def _utc(day, clock, zone):
    """A day and clock time where the team plays, as the moment the whole world agrees on."""
    return datetime.combine(day, clock, tzinfo=zone).astimezone(UTC).strftime("%Y%m%dT%H%M%SZ")


def calendar_feed(team):
    zone = ZoneInfo(team.time_zone)
    stamp = timezone.now().astimezone(UTC).strftime("%Y%m%dT%H%M%SZ")
    lines = [
        "BEGIN:VCALENDAR",
        "VERSION:2.0",
        "PRODID:-//Team app//Schedule//EN",
        f"X-WR-CALNAME:{_text(team.name)}",
        "REFRESH-INTERVAL;VALUE=DURATION:PT6H",
        "X-PUBLISHED-TTL:PT6H",
    ]
    for e in team.events.all():
        details = [e.note]
        try:
            if e.arrive_minutes:
                arrive = datetime.combine(e.date, e.start) - timedelta(minutes=e.arrive_minutes)
                details.insert(0, f"Arrive by {arrive:%I:%M %p}".replace("by 0", "by "))
            start, end = _utc(e.date, e.start, zone), _utc(e.date, e.end, zone)
        except (OverflowError, ValueError):
            # A day at the very edge of the calendar, saved before days were checked. One such row
            # must not take the whole feed down, so it is left out.
            continue
        lines += [
            "BEGIN:VEVENT",
            f"UID:event-{e.id}-{team.id}@team-app",
            f"DTSTAMP:{stamp}",
            f"DTSTART:{start}",
            f"DTEND:{end}",
            f"SUMMARY:{_text(team.name)} {'game' if e.kind == Event.GAME else 'practice'}",
            f"LOCATION:{_text(', '.join(filter(None, [e.location, e.address])))}",
            f"DESCRIPTION:{_text('. '.join(filter(None, details)))}",
            "END:VEVENT",
        ]
    lines.append("END:VCALENDAR")
    return "\r\n".join(map(_fold, lines)) + "\r\n"
