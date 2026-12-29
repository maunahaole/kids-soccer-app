// Draws a coach's own drill from four choices, so any choice gives a picture that works.
// move: what the players do. cones: how the cones stand. pinnies: one team or two. say: what the coach calls out.

export const MOVES = {
  across: 'Everyone dribbles from one end to the other',
  around: 'Everyone dribbles around in a space',
  passing: 'Partners pass to each other',
  keepaway: 'A group keeps the ball away from defenders',
  shooting: 'Players dribble and shoot at the nets',
  knock: 'Two teams kick balls at tall cones',
  chase: 'Taggers try to win balls from dribblers',
  duel: 'Pairs battle for one ball',
  relay: 'Two teams race around a cone and back',
  game: 'Two teams play a match',
};
export const CONES = { none: 'No cones', gates: 'Small gates to go through', zones: 'Two lines that make three zones', square: 'One big square', weave: 'A row to weave around' };
export const PINNIES = { one: 'All the same', two: 'Red against blue' };

/** A picture with all four choices. One that was saved with a choice missing or unknown still draws, as the plainest drill. */
export function whole(picture) {
  const { move, cones, pinnies, say } = picture ?? {};
  return {
    move: Object.hasOwn(MOVES, move) ? move : 'around',
    cones: Object.hasOwn(CONES, cones) ? cones : 'none',
    pinnies: Object.hasOwn(PINNIES, pinnies) ? pinnies : 'one',
    say: typeof say === 'string' ? say : '',
  };
}

const YELLOW = '#ffd53d';
const RED = '#e63946';
const BLUE = '#2b6fd6';
const LOOKS = [['#5b3a21', '#f3c9a5'], ['#d9a441', '#c98f65'], ['#1e1b1b', '#8a5a3c'], ['#1e1b1b', '#c98f65'], ['#5b3a21', '#8a5a3c'], ['#d9a441', '#f3c9a5']];
// Moves whose picture is one of the library's, without its cones and labels.
const FROM = { passing: 'gate', shooting: 'callshoot', knock: 'pin', chase: 'sharks', duel: 'steal', game: 'match' };

const round = (v) => Math.round(v * 10) / 10;
export const safe = (text) => text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

const head = (x, y, a) => {
  const to = (turn, far) => `${round(far * Math.cos(a + turn))} ${round(far * Math.sin(a + turn))}`;
  return [`translate(${round(x)} ${round(y)})`, `M0 0L${to(2.55, 22)}M0 0L${to(-2.6, 22)}`];
};
/** An arrow: dashed for a pass, wavy for a dribble. */
function arrow(x0, y0, x1, y1, t0, t1, wavy) {
  const [dx, dy] = [x1 - x0, y1 - y0];
  const far = Math.hypot(dx, dy);
  const at = (part, off) => `${round(dx * part - (dy / far) * off)} ${round(dy * part + (dx / far) * off)}`;
  const bends = Math.max(4, 2 * Math.round(far / 70));
  let d = `M0 0C${at(0.33, 4)} ${at(0.66, 4)} ${at(1, 0)}`;
  if (wavy) d = `M0 0${Array.from({ length: bends }, (_, i) => `Q${at((i + 0.5) / bends, i % 2 ? 13 : -13)} ${at((i + 1) / bends, 0)}`).join('')}`;
  return [`translate(${x0} ${y0})`, [d], head(x1, y1, Math.atan2(dy, dx)), t0, t1, wavy ? 0 : Math.max(3, Math.round(far / 30))];
}

const player = (n, w, c = YELLOW, mark) => ['g', { c, n: mark, f: 1, w, h: LOOKS[n % 6][0], s: LOOKS[n % 6][1] }];
const short = (x, y) => ['short', [x, y], []];
const dashes = (x, y, to) => `<path transform="translate(${x} ${y})" d="M0 0${to}" stroke="#ffffff" stroke-width="4" fill="none" stroke-dasharray="8 11.5"/>`;

const ROW = [230, 340, 450, 560]; // where the cones of a weave stand
/** Stops on the way from x0 to x1, around the cones if there are any. */
function run(x0, x1, y, t0, t1, weave) {
  const cones = weave ? ROW.filter((x) => x > Math.min(x0, x1) && x < Math.max(x0, x1)) : [];
  const stops = (x1 > x0 ? cones : cones.toReversed()).map((x) => [t0 + ((t1 - t0) * (x - x0)) / (x1 - x0), x, y + (ROW.indexOf(x) % 2 ? 24 : -26)]);
  return [[t0, x0, y], ...stops, [t1, x1, y]];
}

const SCENES = {
  across(weave) {
    const rows = weave ? [165, 265, 365, 465] : [150, 235, 320, 405, 490];
    return {
      T: 11,
      alt: 'Players dribble from one end of the field to the other and back.',
      rows,
      ar: rows.filter((_, i) => i % 2 === 0).map((y) => arrow(150, y - 6, 640, y - 6, 0.6, 4.4, true)),
      act: rows.flatMap((y, n) => {
        const late = [0.4, 0.9, 0.5, 1, 0.6][n];
        return [player(n, [...run(110, 690, y, late, late + 4, weave), ...run(690, 110, y, late + 4.8, late + 8.8, weave), [late + 8.9, 110, y, 1]]), ['ball', ['g', n], []]];
      }),
    };
  },
  around() {
    const loop = [[-1, -0.2], [0.1, -1], [1, 0.1], [0.3, 1], [-0.7, 0.8]];
    return {
      T: 11,
      alt: 'Players each dribble a ball around in a space, turning into open spots.',
      ar: [],
      act: Array.from({ length: 6 }, (_, n) => n).flatMap((n) => {
        const [x, y] = [240 + 160 * (n % 3), n < 3 ? 215 : 415];
        const stops = Array.from({ length: 6 }, (_, i) => loop[(n % 2 ? 10 - i + n : i + n) % 5]);
        return [player(n, stops.map(([a, b], i) => [0.4 + (n % 3) * 0.2 + i * 1.9, x + a * 58, y + b * 56])), ['ball', ['g', n], []]];
      }),
    };
  },
  keepaway() {
    const spots = [[250, 190], [550, 190], [550, 440], [250, 440]];
    const face = [1, -1, -1, 1];
    const chase = [[0, 0], [2, 60], [4, 30], [6, -50], [8, 0]];
    const ball = [];
    for (let n = 0; n < 8; n++) {
      const [x, y] = spots[(n + 1) % 4];
      ball.push([n * 1.25 + 0.6, 'g', n % 4], [n * 1.25 + 1.25, x + face[(n + 1) % 4] * 24, y]);
    }
    return {
      T: 10,
      alt: 'Four players pass the ball around while two in the middle, marked S, try to win it.',
      ar: [arrow(290, 184, 505, 184, 0.6, 1.25), arrow(556, 225, 556, 385, 1.85, 2.5), arrow(505, 446, 290, 446, 3.1, 3.75)],
      act: [
        ...spots.map(([x, y], n) => player(n, [[0, x, y, face[n]]])),
        player(4, chase.map(([t, d]) => [t + 0.5, 355 + d, 290 + d / 2]), RED, 'S'),
        player(5, chase.map(([t, d]) => [t + 0.9, 440 + d, 350 - d / 2]), RED, 'S'),
        ['ball', ['g', 0], ball],
      ],
    };
  },
  relay(weave) {
    const rows = [205, 425];
    return {
      T: 12.4,
      alt: 'Two teams race. One player at a time dribbles around a tall cone and back, then the next one goes.',
      rows,
      ar: rows.flatMap((y) => [arrow(195, y - 8, 590, y - 8, 0.6, 3, true)]),
      act: rows.flatMap((y, team) => {
        const [g, late] = [team * 3, team * 0.4];
        const there = (t) => [...run(160, 645, y - 20, t, t + 2.4, weave), ...run(645, 160, y + 14, t + 2.8, t + 5.2, weave)];
        return [
          ['tall', [612, y], []],
          player(g, [...there(0.5 + late), [6.8 + late, 105, y - 42], [6.9 + late, 105, y - 42, 1]]),
          player(g + 1, [[5.4 + late, 105, y - 42], [6 + late, 160, y - 20], ...there(6.1 + late).slice(1)]),
          player(g + 2, [[0, 105, y + 42, 1]]),
          ['ball', ['g', g], [[5.7 + late, 'g', g], [6 + late, 187, y - 20], [13, 'g', g + 1]]],
        ];
      }),
    };
  },
};

function conesFor({ cones, move }, rows = [315]) {
  if (cones === 'gates') return { act: [[210, 205], [400, 190], [600, 205], [210, 455], [400, 335], [600, 455]].flatMap(([x, y]) => [short(x, y - 33), short(x, y + 33)]) };
  if (cones === 'zones') return { act: [290, 510].flatMap((x) => [short(x, 97), short(x, 533)]), st: dashes(290, 95, 'V440') + dashes(510, 95, 'V440') };
  if (cones === 'weave') return { act: rows.flatMap((y) => ROW.map((x) => short(x, y))) };
  if (cones !== 'square') return { act: [] };
  const [x, y, w, h] = move === 'duel' ? [215, 150, 370, 335] : [150, 130, 500, 375];
  return { act: [short(x, y), short(x + w, y), short(x, y + h), short(x + w, y + h)], st: dashes(x, y, `h${w}v${h}h${-w}Z`) };
}

/** Pinnies. A player marked S is a tagger, in red. */
function dress(act, { move, pinnies }) {
  let n = -1;
  return act.map((a) => {
    if (a[0] !== 'g') return a;
    n += 1;
    const own = { ...a[1], fin: undefined };
    if (own.n === 'S') return ['g', { ...own, c: RED }];
    let { c } = own;
    if (move === 'knock' && pinnies === 'one') c = YELLOW;
    if (pinnies === 'two' && c === YELLOW) {
      const isRed = { passing: n % 4 < 2, relay: n < 3, chase: false, duel: false, keepaway: false }[move] ?? n % 2 === 0;
      c = isRed ? RED : BLUE;
    }
    return ['g', { ...own, c, n: undefined }];
  });
}

/** A scene the engine can play. `scenes` are the library's. */
export function make(picture, scenes) {
  const choice = whole(picture);
  const { move, say } = choice;
  const from = scenes[FROM[move]];
  const scene = from ? { T: from.T, ar: from.ar, sx: from.sx, act: from.act.filter((a) => a[0] !== 'short'), alt: from.alt, st: move === 'game' ? from.st : '' } : SCENES[move](choice.cones === 'weave');
  const { act, st = '' } = conesFor(choice, scene.rows);
  const words = say.trim() || 'Let’s play!';
  const bubble = [safe(words), 24 + words.length * 14.2];
  return { ...scene, st: (scene.st ?? '') + st, lab: '', act: [...act, ...dress(scene.act, choice)], say: [[-1, ...bubble], [0, ...bubble]] };
}

/** The name of a made picture, which holds everything needed to draw it. */
export const made = (picture) => `made:${JSON.stringify(whole(picture))}`;
