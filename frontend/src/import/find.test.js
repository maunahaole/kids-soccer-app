import { afterEach, describe, expect, it, vi } from 'vitest';
import { collect, find } from './find';
import { MOST, TooMuch } from './limits';

// A made-up team. No real names belong in this file.
const SOURCE = `Sea Turtles roster
First | Last
Milo | Sand
Sea Turtles vs Blue Herons  3/14  9:00 AM  Pretend Park
Practice Wednesdays 5-6 PM  Pretend Park`;
const ANSWER = {
  people: [
    { first_name: 'Milo', last_name: 'Sand', role: 'player' },
    { first_name: 'Zed', last_name: 'Sand', role: 'player' },
  ],
  dated: [
    { kind: 'game', date: '2027-03-14', start: '9:00 AM', end: '', home_team: 'Sea Turtles', away_team: 'Blue Herons', place: 'Pretend Park', field: '' },
    { kind: 'game', date: '2027-03-21', start: '9:00 AM', end: '', home_team: 'Sea Turtles', away_team: 'Blue Herons', place: 'Pretend Park', field: '' },
  ],
  weekly: [{ weekday: 'Wednesday', start: '17:00', end: '18:00', place: 'Pretend Park', field: '', first_date: '', last_date: '' }],
};
const empty = () => ({ players: [], events: [], weekly: [], unnamed: [] });
const about = (source) => ({ source, names: ['Sea Turtles'], coach: 'Coach Reef', today: '2027-03-01', teams: [] });

describe('collect', () => {
  it('marks only what is not in a text file', () => {
    const found = empty();
    collect(found, ANSWER, about(SOURCE));
    expect(found.players.map((p) => [p.name, p.unsure, p.picture])).toEqual([
      ['Milo', false, false],
      ['Zed', true, false],
    ]);
    expect(found.events.map((e) => [e.date, e.unsure, e.picture])).toEqual([
      ['2027-03-14', false, false],
      ['2027-03-21', true, false],
    ]);
    expect(found.weekly.map((w) => [w.weekday, w.unsure, w.picture])).toEqual([['Wednesday', false, false]]);
  });

  it('marks every row read from a picture, which has no words to check against', () => {
    const found = empty();
    collect(found, ANSWER, about(undefined));
    const rows = [...found.players, ...found.events, ...found.weekly];
    expect(rows).toHaveLength(5);
    expect(rows.every((r) => r.unsure && r.picture)).toBe(true);
  });

  it('still leaves out a weekly practice on a day the text never names', () => {
    const found = empty();
    collect(found, { weekly: [{ ...ANSWER.weekly[0], weekday: 'Friday' }] }, about(SOURCE));
    expect(found.weekly).toEqual([]);
  });

  it('skips entries that are not whole, and answers that are not objects', () => {
    const found = empty();
    collect(found, { people: [null, 'Milo', 7, ANSWER.people[0]], dated: [null], weekly: 'none' }, about(SOURCE));
    expect(found.players.map((p) => p.name)).toEqual(['Milo']);
    expect(() => collect(found, null, about(SOURCE))).not.toThrow();
  });
});

describe('find', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('refuses too many parts before asking the model anything', async () => {
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    const pictures = Array.from({ length: MOST.asks / 2 + 1 }, () => 'abc'); // two questions for each picture
    const going = find({ sources: [{ name: 'scan.pdf', text: '', pictures }], team: 'Sea Turtles', coach: 'Coach Reef', today: '2027-03-01', model: 'm', onStep: () => {} });
    await expect(going).rejects.toThrow(TooMuch);
    expect(fetch).not.toHaveBeenCalled();
  });
});
