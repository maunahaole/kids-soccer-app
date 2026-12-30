const local = (date) => {
  const [y, m, d] = date.split('-');
  return new Date(y, m - 1, d);
};
const day = (date, options) => local(date).toLocaleDateString('en-US', options);
export const longDay = (date) => day(date, { weekday: 'long', month: 'long', day: 'numeric' });
export const shortDay = (date) => day(date, { weekday: 'short', month: 'short', day: 'numeric' });
export const month = (date) => day(date, { month: 'short' });
export const dayNumber = (date) => day(date, { day: 'numeric' });

// Plain date sums for the import, done in UTC so a change to summer time can't move a day.
export const later = (iso, days) => new Date(Date.parse(`${iso}T00:00:00Z`) + days * 864e5).toISOString().slice(0, 10);
export const weekday = (iso) => new Date(`${iso}T00:00:00Z`).getUTCDay();

const minutes = (time) => time.split(':').reduce((h, m) => h * 60 + Number(m), 0);
const show = (total) => {
  const all = (total + 1440) % 1440;
  const h = Math.floor(all / 60);
  return `${h % 12 || 12}:${String(all % 60).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
};
export const clock = (time, plus = 0) => show(minutes(time) + plus);
export const hours = (event) => `${clock(event.start)} to ${clock(event.end)}`;
export const arriveBy = (event) => clock(event.start, -event.arrive_minutes);

/**
 * The date and time now in a team's zone, as { date: 'YYYY-MM-DD', time: 'HH:MM' }.
 * A browser that doesn't know the zone gets the server's date for the team, at midnight.
 */
export function nowIn(zone, today, at = new Date()) {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(at);
    const p = Object.fromEntries(parts.map((x) => [x.type, x.value]));
    return { date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}` };
  } catch {
    return { date: today, time: '00:00' };
  }
}

/** Whether an event is over: an earlier day, or today once its end time has passed. `now` may be just a date. */
export const over = (event, now) =>
  typeof now === 'string' ? event.date < now : event.date < now.date || (event.date === now.date && event.end.slice(0, 5) <= now.time);

/** The index of the next event that isn't over, or the last one. */
export const upcoming = (events, now) => {
  const i = events.findIndex((e) => !over(e, now));
  return i < 0 ? events.length - 1 : i;
};

/** A day's number in the season, games and practices each counted from 1: Game 3, Practice 2. */
export const numberOf = (events, event) => events.filter((e) => e.kind === event.kind).findIndex((e) => e.id === event.id) + 1;

/**
 * The day a page shows: the one tapped on the season strip if it is in `days`, or else the next one.
 * The next one goes by date, so today's day stays the one shown until midnight, even once it's over.
 * `isNext` says whether that is the next one, and `number` is its number in the season.
 */
export function shownDay(days, pick, now) {
  const next = days[upcoming(days, now.date)];
  const day = days.find((e) => e.id === pick?.id) ?? next;
  return { day, isNext: day === next, number: day ? numberOf(days, day) : 0 };
}
