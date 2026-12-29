import { describe, expect, it } from 'vitest';
import { tidy } from './card';
import { MOVES, made, make, whole } from './make';

const SCENE = { T: 5, ar: [], act: [], alt: 'A scene from the library.', st: '' };
const scenes = { gate: SCENE, callshoot: SCENE, pin: SCENE, sharks: SCENE, steal: SCENE, match: SCENE };

describe('whole', () => {
  it('keeps a full picture as it is', () => {
    const picture = { move: 'relay', cones: 'weave', pinnies: 'two', say: 'Go!' };
    expect(whole(picture)).toEqual(picture);
  });

  it('fills in what is missing or unknown', () => {
    const plain = { move: 'around', cones: 'none', pinnies: 'one', say: '' };
    expect(whole({ say: 'hi' })).toEqual({ ...plain, say: 'hi' });
    expect(whole(null)).toEqual(plain);
    expect(whole({ move: 'fly', cones: 3, pinnies: [], say: 7 })).toEqual(plain);
  });

  it('does not take a name every object has for a choice', () => {
    expect(whole({ move: 'constructor', cones: 'toString', pinnies: 'valueOf', say: '' })).toEqual(whole());
  });
});

describe('make', () => {
  it('draws every move', () => {
    for (const move of Object.keys(MOVES)) expect(make({ move, cones: 'none', pinnies: 'one', say: 'Go!' }, scenes).T).toBeGreaterThan(0);
  });

  it('draws the plainest drill for a picture saved with only some of its choices', () => {
    const scene = make({ say: 'hi' }, scenes);
    expect(scene.alt).toMatch(/dribble a ball around/);
    expect(scene.say[0][1]).toBe('hi');
    expect(() => make({ move: 'relay' }, scenes)).not.toThrow();
    expect(() => make(null, scenes)).not.toThrow();
    expect(make({ move: 'constructor' }, scenes).alt).toMatch(/dribble a ball around/);
  });

  it('names an incomplete picture the same as its whole one', () => {
    expect(made({ say: 'hi' })).toBe(made({ move: 'around', cones: 'none', pinnies: 'one', say: 'hi' }));
    expect(() => made(undefined)).not.toThrow();
  });
});

describe('tidy', () => {
  const answer = { name: 'Pirate Ships', setup: 'Two squares.', how: 'Steal the treasure.', learning: 'Turning.', cues: ['"Turn!"', '', 'Look up'], picture: { move: 'chase', cones: 'square', pinnies: 'two', say: '“Ahoy!”' } };

  it('makes a card from a good answer', () => {
    expect(tidy(answer)).toEqual({ ...answer, cues: ['Turn!', 'Look up', ''], picture: { ...answer.picture, say: 'Ahoy!' } });
  });

  it('uses the plain choice for one the model made up', () => {
    expect(tidy({ ...answer, picture: { move: 'constructor', cones: 'hasOwnProperty', say: 5 } }).picture).toEqual(whole());
  });

  it('blames the model, not the program, for an answer that is no card', () => {
    for (const bad of [null, [], 'text', {}]) expect(() => tidy(bad)).toThrow(/didn’t make sense/);
  });
});
