// A made-up answer, so the checking screen can be tried without Ollama. No file and no model is behind it.
// Every name here is invented. Never put a real child, team or place in this file.
const later = (iso, days) => new Date(Date.parse(`${iso}T00:00:00Z`) + days * 864e5).toISOString().slice(0, 10);
const weekday = (iso) => new Date(`${iso}T00:00:00Z`).getUTCDay();

/** What `find` answers, with days that start the week after `today` (YYYY-MM-DD). */
export function example(today) {
  const saturday = later(today, 7 + ((6 - weekday(today) + 7) % 7));
  const wednesday = later(saturday, -3);
  const row = { location: 'Pretend Park', unsure: false, picture: false };
  return {
    example: true,
    unnamed: [],
    players: ['Milo', 'Juniper', 'Ozzie', 'Wren', 'Tansy', 'Bram'].map((name) => ({ name, last: '', unsure: false, picture: false })).concat(
      // One row of each kind of warning, so the example shows what they look like.
      { name: 'Pip', last: '', unsure: true, picture: false },
    ),
    events: [
      { ...row, kind: 'game', date: saturday, start: '09:00', end: '10:00', note: 'Field 2', opponent: 'Made-Up Herons' },
      { ...row, kind: 'game', date: later(saturday, 7), start: '10:30', end: '11:30', note: 'Field 1', opponent: 'Pretend Pelicans' },
      { ...row, kind: 'game', date: later(saturday, 14), start: '09:00', end: '10:00', note: 'Field 2', opponent: 'Invented Otters', unsure: true, picture: true },
    ],
    weekly: [{ ...row, weekday: 'Wednesday', first: wednesday, last: later(wednesday, 35), start: '17:00', end: '18:00', note: 'Field 3' }],
  };
}
