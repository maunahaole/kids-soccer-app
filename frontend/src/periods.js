import { made } from './drills/make';

// A practice: free play (period 0), six periods of 10 minutes, a 2 minute cool-down (7) and cleanup (8).
export const EXTRAS = [
  { key: 'match', name: '3v3 match', setup: 'the whole field, with the two nets.', how: 'Red against blue, with no goalkeepers.' },
  {
    key: 'free',
    name: 'Free play',
    setup: 'the whole field, with the two nets already up.',
    how: 'Players scrimmage 2v2 as they arrive, and more jump in as they come. No coaching, just playing.',
  },
];

export const BLANK = ['free', '', '', '', '', '', ''];

/** The library with the team's own drills. */
export const withOwn = (library, page) => ({
  ...library,
  drills: [...library.drills, ...(page.drills ?? []).map((d) => ({ ...d, picture: made(d.picture), own: d }))],
});

/** The menu a coach picks from. */
export const menu = (library) => [...library.drills, ...EXTRAS];

/** Every plan this team can use: the weekly ones, with the team's own versions, then its custom ones. */
export function plansOf(page, library) {
  const ours = page.plans ?? [];
  return [
    ...library.plans.map((p) => {
      const own = ours.find((o) => o.plan === p.id);
      return { ...p, key: `week-${p.id}`, title: `${p.week}. ${p.skill}`, own, drills: own?.drills ?? ['free', ...p.activities.map((a) => a.drill), 'match', 'match'] };
    }),
    ...ours.filter((o) => !o.plan).map((o) => ({ key: `team-${o.id}`, title: o.name, skill: o.name, activities: [], own: o, custom: true, drills: o.drills })),
  ];
}

/** What to save on a practice so that it uses this plan. */
export const choiceOf = (plan) => ({ plan: plan && !plan.custom ? plan.id : null, team_plan: plan?.custom ? plan.own.id : null });

export const planOf = (event, plans) => plans.find((p) => p.key === (event.team_plan ? `team-${event.team_plan}` : `week-${event.plan}`));

/** What a practice does: the coach's own picks for that day, or its plan. Null when it has neither. */
export const drillsOf = (event, plan) => (event.drills?.length ? event.drills : (plan?.drills ?? null));

/** Everything to show about one drill. A week's plan can give it a new title, picture or twist. */
export function details(key, library, plan) {
  const drill = menu(library).find((d) => d.key === key);
  if (!drill) return null;
  if (drill.own) return drill;
  if (key === 'match') return { ...drill, picture: key, learning: plan?.match_learning, cues: plan?.match_cues };
  if (key === 'free') return { ...drill, picture: key };
  const here = plan?.activities.find((a) => a.drill === key);
  if (here) return { ...drill, name: here.title || drill.name, picture: here.picture || key, today: here.today, learning: here.learning, cues: here.cues };
  // Not in this week's plan, so use what it teaches in another week.
  const uses = library.plans.flatMap((p) => p.activities).filter((a) => a.drill === key);
  const usual = uses.find((a) => !a.title && !a.picture && !a.today) ?? uses[0];
  return { ...drill, picture: key, learning: usual?.learning, cues: usual?.cues };
}

/** Minutes after the start when a period begins. */
export const startsAt = (n) => (n < 8 ? (n - 1) * 10 : 62);
