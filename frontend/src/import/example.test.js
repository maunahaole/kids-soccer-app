import { describe, expect, it } from 'vitest';
import { example } from './example';
import { date, everyWeek } from './find';

describe('example', () => {
  it('is marked as an example, with real days after today whatever day today is', () => {
    for (const today of ['2027-03-01', '2027-03-06', '2027-12-29']) {
      const found = example(today);
      expect(found.example).toBe(true);
      for (const e of found.events) {
        expect(date(e.date)).toBe(e.date);
        expect(e.date > today).toBe(true);
        expect(new Date(`${e.date}T00:00:00Z`).getUTCDay()).toBe(6);
      }
      const [weekly] = found.weekly;
      expect(everyWeek(weekly)).toHaveLength(6);
      expect(weekly.first > today).toBe(true);
    }
  });

  it('shows both kinds of warning', () => {
    const found = example('2027-03-01');
    expect(found.players.some((p) => p.unsure && !p.picture)).toBe(true);
    expect(found.events.some((e) => e.unsure && e.picture)).toBe(true);
  });
});
