import { expect, test } from 'vitest';
import { choiceOf, details, drillsOf, planOf, plansOf, startsAt } from './periods';

const library = {
  drills: [
    { key: 'sharks', name: 'Sharks and minnows' },
    { key: 'gates', name: 'Gates' },
  ],
  plans: [
    {
      id: 1,
      week: 1,
      skill: 'Dribbling',
      match_learning: 'Keep the ball close.',
      match_cues: 'Little touches',
      activities: [
        { drill: 'sharks', title: 'Sharks with a twist', picture: 'sharks-2', today: 'Use your left foot.', learning: 'Change direction.', cues: 'Head up' },
        { drill: 'gates', learning: 'Dribble through.', cues: 'Laces' },
      ],
    },
    { id: 2, week: 2, skill: 'Passing', activities: [{ drill: 'gates', learning: 'Pass through.', cues: 'Inside of the foot' }] },
  ],
};

test('plansOf lists the weekly plans, then the team’s custom ones', () => {
  const plans = plansOf({ plans: [{ id: 7, plan: null, name: 'Rainy day', drills: ['free', 'gates'] }] }, library);
  expect(plans.map((p) => p.key)).toEqual(['week-1', 'week-2', 'team-7']);
  expect(plans[0].title).toBe('1. Dribbling');
  expect(plans[0].drills).toEqual(['free', 'sharks', 'gates', 'match', 'match']);
  expect(plans[2]).toMatchObject({ title: 'Rainy day', custom: true, drills: ['free', 'gates'] });
});

test('plansOf uses the team’s own version of a weekly plan', () => {
  const own = { id: 9, plan: 2, name: '', drills: ['free', 'sharks'] };
  const [, second] = plansOf({ plans: [own] }, library);
  expect(second.own).toBe(own);
  expect(second.drills).toEqual(['free', 'sharks']);
  expect(second.custom).toBeUndefined();
});

test('choiceOf and planOf agree about which plan a practice uses', () => {
  const plans = plansOf({ plans: [{ id: 7, plan: null, name: 'Rainy day', drills: [] }] }, library);
  expect(choiceOf(plans[1])).toEqual({ plan: 2, team_plan: null });
  expect(choiceOf(plans[2])).toEqual({ plan: null, team_plan: 7 });
  expect(choiceOf(null)).toEqual({ plan: null, team_plan: null });
  expect(planOf({ plan: 2, team_plan: null }, plans)).toBe(plans[1]);
  expect(planOf({ plan: null, team_plan: 7 }, plans)).toBe(plans[2]);
  expect(planOf({ plan: null, team_plan: null }, plans)).toBeUndefined();
});

test('drillsOf prefers the picks for that day, then the plan, then nothing', () => {
  const plan = { drills: ['free', 'gates'] };
  expect(drillsOf({ drills: ['free', 'sharks'] }, plan)).toEqual(['free', 'sharks']);
  expect(drillsOf({ drills: [] }, plan)).toEqual(['free', 'gates']);
  expect(drillsOf({}, undefined)).toBeNull();
});

test('details lets a week’s plan rename a drill and change its picture', () => {
  expect(details('sharks', library, library.plans[0])).toMatchObject({
    name: 'Sharks with a twist',
    picture: 'sharks-2',
    today: 'Use your left foot.',
    learning: 'Change direction.',
  });
  expect(details('gates', library, library.plans[0])).toMatchObject({ name: 'Gates', picture: 'gates', learning: 'Dribble through.' });
});

test('details falls back to what a drill teaches in another week', () => {
  expect(details('sharks', library, library.plans[1])).toMatchObject({ name: 'Sharks and minnows', picture: 'sharks', learning: 'Change direction.' });
  expect(details('gates', library, undefined)).toMatchObject({ learning: 'Dribble through.', cues: 'Laces' });
});

test('details knows the match and free play, and answers null for a drill that is gone', () => {
  expect(details('match', library, library.plans[0])).toMatchObject({ picture: 'match', learning: 'Keep the ball close.', cues: 'Little touches' });
  expect(details('free', library, undefined)).toMatchObject({ name: 'Free play', picture: 'free' });
  expect(details('deleted', library, library.plans[0])).toBeNull();
});

test('details gives a team’s own drill back as it is', () => {
  const own = { key: 'team-3', name: 'Our game', own: { id: 3 } };
  expect(details('team-3', { ...library, drills: [...library.drills, own] }, library.plans[0])).toBe(own);
});

test('startsAt gives the minutes into practice', () => {
  expect(startsAt(1)).toBe(0);
  expect(startsAt(6)).toBe(50);
  expect(startsAt(7)).toBe(60);
  expect(startsAt(8)).toBe(62);
});
