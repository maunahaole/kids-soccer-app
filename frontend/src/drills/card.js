// Turns what a model wrote into a drill card that fits and can be saved.
import { whole } from './make';

export const EMPTY = { name: '', setup: '', how: '', learning: '', cues: ['', '', ''], picture: whole() };
export const MOST = { name: 60, setup: 300, how: 700, learning: 160, cue: 80, say: 28 };

/** Text that fits, cut after a whole sentence or else a whole word. */
export function fit(value, most) {
  const text = typeof value === 'string' ? value.replace(/[*_#`]+/g, '').replace(/\s+/g, ' ').trim() : '';
  if (text.length <= most) return text;
  const start = text.slice(0, most);
  const end = Math.max(...['. ', '! ', '? '].map((s) => start.lastIndexOf(s)));
  return end > most / 3 ? start.slice(0, end + 1) : start.replace(/\s+\S*$/, '');
}

const bare = (text) => text.replace(/^["“]|["”]$/g, '');

/** A model's answer as a card that can be saved. Anything that isn't a card is said to be the model's fault, which it is. */
export function tidy(answer) {
  const from = answer && typeof answer === 'object' ? answer : {};
  const cues = Array.isArray(from.cues) ? from.cues.map((c) => bare(fit(c, MOST.cue))).filter(Boolean) : [];
  const card = { cues: [0, 1, 2].map((n) => cues[n] ?? '') };
  for (const field of ['name', 'setup', 'how', 'learning']) card[field] = fit(from[field], MOST[field]);
  if (!card.name || !card.how) throw new Error('The model’s answer didn’t make sense. Try again.');
  const picture = whole(from.picture);
  card.picture = { ...picture, say: bare(fit(picture.say, MOST.say)) };
  return card;
}
