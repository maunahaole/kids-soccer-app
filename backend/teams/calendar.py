"""A calendar feed (iCalendar, RFC 5545) that calendar apps subscribe to. It has no names on it."""

from datetime import UTC, datetime, timedelta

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


def _utc(day, clock):
    return timezone.make_aware(datetime.combine(day, clock)).astimezone(UTC).strftime("%Y%m%dT%H%M%SZ")


def calendar_feed(team):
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
        if e.arrive_minutes:
            arrive = datetime.combine(e.date, e.start) - timedelta(minutes=e.arrive_minutes)
            details.insert(0, f"Arrive by {arrive:%I:%M %p}".replace("by 0", "by "))
        lines += [
            "BEGIN:VEVENT",
            f"UID:event-{e.id}-{team.id}@team-app",
            f"DTSTAMP:{stamp}",
            f"DTSTART:{_utc(e.date, e.start)}",
            f"DTEND:{_utc(e.date, e.end)}",
            f"SUMMARY:{_text(team.name)} {'game' if e.kind == Event.GAME else 'practice'}",
            f"LOCATION:{_text(', '.join(filter(None, [e.location, e.address])))}",
            f"DESCRIPTION:{_text('. '.join(filter(None, details)))}",
            "END:VEVENT",
        ]
    lines.append("END:VCALENDAR")
    return "\r\n".join(map(_fold, lines)) + "\r\n"
