// What to ask the model, and how to check what it says.
import { checkAsks } from './limits';
import { ask } from './ollama';

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const text = { type: 'string' };
const list = (properties) => ({ type: 'array', items: { type: 'object', properties, required: Object.keys(properties) } });
const shape = (properties) => ({ type: 'object', properties, required: Object.keys(properties) });

// Two short questions work better than one long one, above all with a small model.
const PLAYERS = shape({ people: list({ last_name: text, first_name: text, role: { type: 'string', enum: ['player', 'coach', 'parent', 'other'] } }) });
const askPlayers = (names, coach) => `You read a youth soccer team's file and copy out who is on the roster.
The file may name the team in any of these ways: ${names.join('; ')}. The coach is ${coach}. Leave out other teams.
Answer with JSON only: people, one for each person listed on this team, spelled exactly as in the file.
Look at the column names to tell first names from last names. role is player for a child on the team, or coach, parent or other. People under a heading such as Admins, Staff or Coaches are not players.
A schedule of games or practices lists teams and coaches, not players. If the file has no roster, people is [].`;

const DATES = shape({
  dated: list({ kind: { type: 'string', enum: ['game', 'practice'] }, date: text, start: text, end: text, home_team: text, away_team: text, place: text, field: text }),
  weekly: list({ weekday: { type: 'string', enum: DAYS }, start: text, end: text, place: text, field: text, first_date: text, last_date: text }),
});
const askDates = (names, coach, today) => `You read a youth soccer team's file and copy out its games and practices.
The file may name the team in any of these ways: ${names.join('; ')}. The coach is ${coach}. Leave out other teams.
Today is ${today}. When a date has no year, use the next time that date comes. Dates of birth and registration are not games.
Answer with JSON only:
- dated: each game or practice that has its own date. A row with two teams is a game. date is YYYY-MM-DD. start and end are 24-hour HH:MM. home_team and away_team are copied from the file. place is the park or school. field is the field.
- weekly: only practices that repeat on a day of the week, such as "Wednesdays 5-6 PM". Practices are in the afternoon, so "5-6p" is 17:00 to 18:00. first_date and last_date are YYYY-MM-DD.
Never list the same practice in both. Use "" for anything the file doesn't say, and [] when there is nothing. Never guess.`;

const PIECE = 14000; // letters to send at once, so a long table fits in the model's memory
const plain = (s) => String(s).toLowerCase().normalize('NFKD').replace(/[^\p{L}\p{N}]/gu, '');

const mentions = (line, names) => names.some((n) => plain(line).includes(plain(n)));

const DAY = /\b(sun|mon|tue|tues|wed|weds|thu|thur|thurs|fri|sat)(day|sday|nesday|rsday|urday)?s?\b/gi;
/**
 * In a table with a column for each weekday, a time's day is only clear from where it stands.
 * This writes the day in front of each time, so the model doesn't have to line up the columns.
 */
export function nameDays(lines) {
  let days = null; // where each weekday's column starts
  let head = ''; // the line with the weekdays
  const out = lines.map((line) => {
    const found = [...line.matchAll(DAY)].map((m) => ({ name: m[0], at: m.index }));
    if (found.length > 2 && !/\d/.test(line)) {
      days = line.includes(' | ') ? line.split(' | ').map((c) => c.trim()) : found;
      head ||= line;
      return line;
    }
    if (!days) return line;
    if (typeof days[0] === 'string') {
      const cells = line.split(' | ');
      return cells.length > 1 ? cells.map((c, n) => (c.trim() && days[n]?.match(DAY) ? `${days[n]}: ${c}` : c)).join(' | ') : line;
    }
    return line.replace(/\S+(?: \S+)*/g, (cell, at) => {
      if (!/\d/.test(cell) || at + cell.length < days[0].at) return cell;
      const near = days.reduce((a, b) => (Math.abs(b.at - at) < Math.abs(a.at - at) ? b : a));
      return Math.abs(near.at - at) < 12 ? `${near.name}: ${cell}` : cell;
    });
  });
  return { lines: out, head };
}

const TIME = /\d\s*:\s*\d\d|\d\s*[ap]\b|\d\s*[ap]\.?m/i;

/** The parts of a file worth sending. A league's schedule is mostly other teams, and leaving them out is faster and safer. */
export function pieces(all, names) {
  const { lines, head } = nameDays(all.split('\n').filter((l) => l.trim()));
  const top = lines.slice(0, 5); // usually the column names
  // The first name that turns up in several lines with a time, so a coach's last name isn't used where the team code would do.
  const name = names.find((n) => lines.filter((l) => TIME.test(l) && mentions(l, [n])).length > (head ? 0 : 2));
  let keep = name ? [...top.filter((l) => mentions(l, [name]) || (!/\d/.test(l) && (l.match(/\S/g) ?? []).length > 8)), ...lines.slice(5).filter((l) => mentions(l, [name]))] : lines;
  if (name && head) keep = [head, ...lines.filter((l) => mentions(l, [name]))];
  const parts = [];
  for (const line of keep) {
    const last = parts.at(-1);
    if (last && last.length + line.length < PIECE) parts[parts.length - 1] = `${last}\n${line}`;
    else parts.push(parts.length ? [...top, line].join('\n') : line);
  }
  // Many parts: only those that name the team, unless none does.
  const named = parts.filter((part) => mentions(part, names));
  return (parts.length > 1 && named.length ? named : parts).map((content) => ({ content, table: Boolean(head) }));
}

/** "5:30 PM", "17:30" or "5p" as HH:MM, or "" */
export function time(said) {
  const m = String(said).match(/^\s*(\d{1,2})(?::(\d{2}))?(?::\d{2})?\s*([ap])?\.?(?:m\.?)?\s*$/i);
  if (!m) return '';
  let h = Number(m[1]);
  if (m[3]) h = (h % 12) + (m[3].toLowerCase() === 'p' ? 12 : 0);
  return h < 24 && Number(m[2] ?? 0) < 60 ? `${String(h).padStart(2, '0')}:${m[2] ?? '00'}` : '';
}

/** A real date as YYYY-MM-DD, or "" */
export function date(said) {
  const s = String(said).trim();
  const us = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  const iso = us ? `${us[3]}-${us[1].padStart(2, '0')}-${us[2].padStart(2, '0')}` : s.slice(0, 10);
  const day = new Date(`${iso}T00:00:00Z`);
  return !Number.isNaN(day.getTime()) && day.toISOString().startsWith(iso) && iso.length === 10 ? iso : '';
}

const later = (iso, days) => new Date(Date.parse(`${iso}T00:00:00Z`) + days * 864e5).toISOString().slice(0, 10);
const weekday = (iso) => new Date(`${iso}T00:00:00Z`).getUTCDay();
const hourAfter = (t) => (t && t < '23:00' ? `${String(Number(t.slice(0, 2)) + 1).padStart(2, '0')}${t.slice(2)}` : '');

/** Every date a weekly practice falls on. */
export function everyWeek({ weekday: name, first, last }) {
  if (!first || !last) return [];
  const dates = [];
  for (let d = later(first, (DAYS.indexOf(name) - weekday(first) + 7) % 7); d <= last && dates.length < 60; d = later(d, 7)) dates.push(d);
  return dates;
}

const MONTHS = 'jan feb mar apr may jun jul aug sep oct nov dec'.split(' ');
/** Whether a date is written in the file in some usual way. A small model can make one up. */
export function isWritten(iso, source) {
  const [y, m, d] = iso.split('-').map(Number);
  const s = source.toLowerCase();
  return (
    s.includes(iso) ||
    s.includes(iso.replaceAll('-', '')) ||
    new RegExp(`(?<!\\d)0?${m}\\s*[/.-]\\s*0?${d}(?!\\d)`).test(s) ||
    new RegExp(`${MONTHS[m - 1]}[a-z]*\\.?\\s+0?${d}(?!\\d)`).test(s) ||
    new RegExp(`(?<!\\d)0?${d}(st|nd|rd|th)?[\\s-]+(of )?${MONTHS[m - 1]}`).test(s) ||
    new RegExp(`(?<!\\d)0?${d}[/.-]0?${m}[/.-]${y}`).test(s)
  );
}

/** Asks about every file, then sorts out the answers. `team` can hold several names with commas between. */
export async function find({ sources, team, coach, today, model, signal, onStep }) {
  const names = team
    .split(',')
    .map((n) => n.trim())
    .filter((n) => plain(n));
  const jobs = sources.flatMap((s) => {
    const parts = [...(s.text.trim() ? pieces(s.text, names) : []).map((p) => ({ ...p, source: s.text })), ...s.pictures.map((p) => ({ content: 'Read this picture.', pictures: [p] }))];
    return parts.flatMap((p) => {
      const players = { ...p, schema: PLAYERS, system: askPlayers(names, coach) };
      const dates = { ...p, schema: DATES, system: askDates(names, coach, today) };
      if (p.table) return [dates];
      // Without a time of day anywhere, there is no schedule to find.
      return p.pictures || TIME.test(p.content) ? [players, dates] : [players];
    });
  });
  checkAsks(jobs.length);
  const found = { players: [], events: [], weekly: [], unnamed: sources.filter((s) => s.text.trim() && !mentions(s.text, names)).map((s) => s.name) };
  const teams = [];
  for (const [n, { source, content, pictures, schema, system }] of jobs.entries()) {
    onStep(n, jobs.length);
    collect(found, await ask({ model, system, content, pictures, schema, signal, tooLong: 'The file is too long for the model. Try only the pages for your team.' }), { source, names, coach, today, teams });
  }
  // A small model can take the names in a schedule for players.
  found.players = found.players.filter((p) => !/\d/.test(p.name) && !teams.some((t) => plain(t).includes(plain(p.name))));
  found.events.sort((a, b) => `${a.date}${a.start}`.localeCompare(`${b.date}${b.start}`));
  return found;
}

/**
 * Adds one answer to what was found. `source` is the file's own words, and is missing for a picture or a scanned page.
 * Nothing read from a picture can be checked against the file, so every such row is marked `picture` and `unsure`.
 */
export function collect(found, answer, { source, names, coach, today, teams }) {
  const picture = !source;
  // Only whole entries. A model can leave a null or a bare word in a list.
  const list = (name) => (Array.isArray(answer?.[name]) ? answer[name].filter((e) => e && typeof e === 'object') : []);
  // Only words that are really in the file. Anything else was made up.
  const say = (v, most) => {
    const said = typeof v === 'string' ? v.trim().slice(0, most) : '';
    return source && !plain(source).includes(plain(said)) ? '' : said;
  };
  const written = (iso) => !source || isWritten(iso, source);

  for (const p of list('people')) {
    const name = typeof p.first_name === 'string' ? p.first_name.trim().slice(0, 40) : '';
    const full = [plain(`${name}${p.last_name}`), plain(`${p.last_name}${name}`)];
    if (p.role !== 'player' || !name || names.some((n) => plain(n) === plain(name)) || full.some((f) => plain(coach).includes(f))) continue;
    if (found.players.some((o) => plain(o.name) === plain(name) && plain(o.last) === plain(p.last_name))) continue;
    // Two players with the same first name: add the start of the last name to tell them apart.
    const twin = found.players.some((o) => plain(o.name) === plain(name));
    found.players.push({ name: twin && p.last_name ? `${name} ${p.last_name[0]}` : name, last: String(p.last_name), unsure: picture || !say(name), picture });
  }

  for (const e of list('dated')) {
    const sides = [say(e.home_team, 80), say(e.away_team, 80)];
    const others = sides.filter((t) => t && !mentions(t, names));
    const event = { kind: e.kind === 'practice' ? 'practice' : 'game', date: date(e.date), ...where(e), opponent: others[0] ?? '' };
    teams.push(...sides.filter(Boolean));
    if (event.kind === 'game' && others.length > 1) continue; // two other teams
    if (!event.date || !event.start || event.start === '00:00' || event.date < `${Number(today.slice(0, 4)) - 1}` || event.date > `${Number(today.slice(0, 4)) + 3}`) continue;
    event.unsure = picture || !written(event.date);
    event.picture = picture;
    if (found.events.some((o) => o.kind === event.kind && o.date === event.date && o.start === event.start)) continue;
    found.events.push(event);
  }

  for (const w of list('weekly')) {
    if (!DAYS.includes(w.weekday)) continue;
    const [first, last] = [date(w.first_date), date(w.last_date)].map((d) => (d && written(d) ? d : ''));
    if (source && !source.toLowerCase().includes(w.weekday.slice(0, 3).toLowerCase())) continue; // a day the file never names
    const every = { weekday: w.weekday, first, last: last > first ? last : '', ...where(w), unsure: picture, picture };
    if (every.start && !found.weekly.some((o) => o.weekday === every.weekday && o.start === every.start)) found.weekly.push(every);
  }
  // The same practices listed both ways: the weekly line is enough once it has its dates, and not needed otherwise.
  const same = (w) => (e) => e.kind === 'practice' && DAYS[weekday(e.date)] === w.weekday && e.start === w.start;
  found.weekly = found.weekly.filter((w) => (w.first && w.last) || !found.events.some(same(w)));
  for (const w of found.weekly) found.events = found.events.filter((e) => !same(w)(e));

  function where(e) {
    const start = time(e.start);
    const end = time(e.end);
    const [location, note] = [say(e.place, 120), say(e.field, 200)];
    return { start, end: end > start ? end : hourAfter(start), location: location || note, note: location === note ? '' : note };
  }
}
