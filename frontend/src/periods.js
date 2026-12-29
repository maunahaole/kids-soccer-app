// A practice: free play (period 0), six periods of 10 minutes, a 2 minute cool-down (7) and cleanup (8).
export const EXTRAS = [
  { key: 'match', name: '3v3 match', setup: 'the whole field, with the two nets.', how: 'Red against blue, with no goalkeepers.' },
  {
    key: 'free',
    name: 'Free play',
    setup: 'the whole field, with the two nets already up.',
    how: 'Players scrimmage each other as they arrive, a lot like the 3v3 match. Start with 1v1 and add players as they come. No coaching, just playing.',
  },
];

const EMPTY = ['free', '', '', '', '', 'match', 'match'];

/** The menu a coach picks from. */
export const menu = (library) => [...library.drills, ...EXTRAS];

/** The plan's own drills, one for each period from 0 to 6. */
export const planDrills = (plan) => (plan ? ['free', ...plan.activities.map((a) => a.drill), 'match', 'match'] : EMPTY);

/** What a practice does: the coach's own picks, or its plan. Null when it has neither. */
export const drillsOf = (event, plan) => (event.drills?.length ? event.drills : plan ? planDrills(plan) : null);

/** Everything to show about one drill. A week's plan can give it a new title, picture or twist. */
export function details(key, library, plan) {
  const drill = menu(library).find((d) => d.key === key);
  if (!drill) return null;
  if (key === 'match') return { ...drill, picture: key, learning: plan?.match_learning, cues: plan?.match_cues };
  if (key === 'free') return { ...drill, picture: 'match' };
  const here = plan?.activities.find((a) => a.drill === key);
  if (here) return { ...drill, name: here.title || drill.name, picture: here.picture || key, today: here.today, learning: here.learning, cues: here.cues };
  // Not in this week's plan, so use what it teaches in another week.
  const uses = library.plans.flatMap((p) => p.activities).filter((a) => a.drill === key);
  const usual = uses.find((a) => !a.title && !a.picture && !a.today) ?? uses[0];
  return { ...drill, picture: key, learning: usual?.learning, cues: usual?.cues };
}

/** Periods in a row with the same drill become one longer one: [{ key, from, to }]. Period 0 stays on its own. */
export function blocks(drills) {
  const out = [];
  drills.forEach((key, n) => {
    const last = out.at(-1);
    if (last && last.key === key && last.from > 0) last.to = n;
    else out.push({ key, from: n, to: n });
  });
  return out.filter((b) => b.key);
}

/** Minutes after the start when a period begins. */
export const startsAt = (n) => (n < 8 ? (n - 1) * 10 : 62);
