import { useEffect, useState } from 'react';
import { api, post } from '../../api';
import { CONES, MOVES, PINNIES, made } from '../../drills/make';
import { ask } from '../../import/ollama';
import OllamaHelp from '../../parts/OllamaHelp';
import Picture, { PictureParts } from '../../parts/Picture';
import Problem from '../../parts/Problem';
import { useAction } from '../../parts/useAction';
import { useOllama } from '../../parts/useOllama';

const PAID = { claude: 'Claude', openai: 'OpenAI' };
const EMPTY = { name: '', setup: '', how: '', learning: '', cues: ['', '', ''], picture: { move: 'around', cones: 'none', pinnies: 'one', say: '' } };
const MOST = { name: 60, setup: 300, how: 700, learning: 160, cue: 80, say: 28 };

// Not for young children, whatever the model says.
const RISKY = /\b(head (the|a|it|that)|headed|headers?|heading(?! (home|back|for|to)))\b|forehead|slid(e|ing)[ -]tackl/i;

/** Text that fits, cut after a whole sentence or else a whole word. */
function fit(value, most) {
  const text = typeof value === 'string' ? value.replace(/[*_#`]+/g, '').replace(/\s+/g, ' ').trim() : '';
  if (text.length <= most) return text;
  const start = text.slice(0, most);
  const end = Math.max(...['. ', '! ', '? '].map((s) => start.lastIndexOf(s)));
  return end > most / 3 ? start.slice(0, end + 1) : start.replace(/\s+\S*$/, '');
}

/** A model's answer as a card that can be saved. */
function tidy(answer) {
  const cues = Array.isArray(answer.cues) ? answer.cues.map((c) => fit(c, MOST.cue).replace(/^["“]|["”]$/g, '')).filter(Boolean) : [];
  const { move, cones, pinnies, say } = answer.picture ?? {};
  const card = { cues: [0, 1, 2].map((n) => cues[n] ?? '') };
  for (const field of ['name', 'setup', 'how', 'learning']) card[field] = fit(answer[field], MOST[field]);
  if (!card.name || !card.how) throw new Error('The model’s answer didn’t make sense. Try again.');
  card.picture = {
    move: move in MOVES ? move : EMPTY.picture.move,
    cones: cones in CONES ? cones : EMPTY.picture.cones,
    pinnies: pinnies in PINNIES ? pinnies : EMPTY.picture.pinnies,
    say: fit(say, MOST.say).replace(/^["“]|["”]$/g, ''),
  };
  return card;
}

/** A coach makes a drill card: a model writes it from an idea, or the coach does. The coach checks it before it's saved. */
export default function DrillMaker({ page, drill, onSaved, onCancel }) {
  const [card, setCard] = useState(drill && { ...drill, cues: [0, 1, 2].map((n) => drill.cues[n] ?? '') });
  const [version, setVersion] = useState(0); // counts what a model wrote
  return (
    <section className="maker">
      <PictureParts />
      <h2>{drill ? `Change ${drill.name}` : 'New drill'}</h2>
      {!drill && (
        <Writer
          page={page}
          again={version > 0}
          onCard={(made) => {
            setCard(made);
            setVersion(version + 1);
          }}
          onSelf={card ? undefined : () => setCard(EMPTY)}
          onCancel={card ? undefined : onCancel}
        />
      )}
      {card && <Card page={page} card={card} setCard={setCard} id={drill?.id} written={version > 0} onSaved={onSaved} onCancel={onCancel} />}
    </section>
  );
}

function Writer({ page, again, onCard, onSelf, onCancel }) {
  const [idea, setIdea] = useState('');
  const [writer, setWriter] = useState('ollama');
  const [paid, setPaid] = useState([]);
  const ollama = useOllama();
  const { busy, error, step, setStep, work, look } = ollama;
  const url = `/api/teams/${page.team.id}`;
  useEffect(() => {
    let here = true;
    api('GET', `${url}/writer/`).then(
      ({ services }) => here && setPaid(services),
      () => {}, // Ollama and writing it yourself are still there
    );
    return () => {
      here = false;
    };
  }, [url]);

  const button = again ? 'Write it again' : 'Write the card';
  const write = () =>
    work(async (signal) => {
      if (!idea.trim()) throw new Error('Describe your drill first.');
      if (writer !== 'ollama') {
        setStep(`${PAID[writer]} is writing…`);
        const answer = await post(`${url}/draft/`, { service: writer, idea }).catch((e) => {
          throw e.status === 429 ? new Error('That’s all the cards for today. Try again tomorrow, or use Ollama.') : e;
        });
        if (!signal.aborted) onCard(tidy(answer));
        return;
      }
      setStep('Looking for Ollama…');
      const model = await look();
      if (!model) return; // the steps to fix it are on the page now
      setStep('Writing… This can take a few minutes.');
      const { system, schema } = await api('GET', `${url}/writer/`);
      // Some freedom, so that writing it again gives something new.
      const answer = await ask({ model, system, content: idea, schema, signal, temperature: 0.7, tooLong: 'The answer got too long. Try again.' });
      if (!signal.aborted) onCard(tidy(answer));
    });

  return (
    <div className="form reader">
      <label>
        Describe your drill
        <textarea rows={3} maxLength={1000} value={idea} placeholder="Such as: pirates steal treasure from each other’s ships, to practice turning" onChange={(e) => setIdea(e.target.value)} />
      </label>
      {paid.length > 0 && (
        <label>
          Who writes it
          <select value={writer} disabled={busy} onChange={(e) => setWriter(e.target.value)}>
            <option value="ollama">Ollama, free on this computer</option>
            {paid.map((name) => (
              <option key={name} value={name}>
                {PAID[name]}, paid with this site’s key
              </option>
            ))}
          </select>
        </label>
      )}
      <p className="dim">
        {writer === 'ollama'
          ? 'Ollama is a free program that writes on your own computer. It needs a computer with Chrome, Edge or Firefox. On a phone or in Safari, write the card yourself.'
          : `Your description and the number of players go to ${PAID[writer]}, but no names from your team. Leave names out of the description too. Each card costs the owner of this site a little.`}
      </p>
      {writer === 'ollama' && <OllamaHelp ollama={ollama} button={button} />}
      <Problem>{error}</Problem>
      <p role="status">{step}</p>
      <div className="buttons">
        <button type="button" className={again ? 'btn outline' : 'btn'} disabled={busy} onClick={write}>
          {button}
        </button>
        {!busy && onSelf && (
          <button type="button" className="btn outline" onClick={onSelf}>
            Write it myself
          </button>
        )}
        {(busy || onCancel) && (
          <button type="button" className="plain" onClick={busy ? ollama.stop : onCancel}>
            {busy ? 'Stop' : 'Cancel'}
          </button>
        )}
      </div>
    </div>
  );
}

function Card({ page, card, setCard, id, written, onSaved, onCancel }) {
  const { busy, error, run } = useAction();
  const { picture } = card;
  const field = (name) => ({ value: card[name], maxLength: MOST[name], required: true, onChange: (e) => setCard({ ...card, [name]: e.target.value }) });
  const look = (name) => ({ value: picture[name], onChange: (e) => setCard({ ...card, picture: { ...picture, [name]: e.target.value } }) });
  const options = (names) =>
    Object.entries(names).map(([key, text]) => (
      <option key={key} value={key}>
        {text}
      </option>
    ));
  const risky = RISKY.test([card.name, card.setup, card.how, card.learning, ...card.cues, picture.say].join('. '));
  const save = async (e) => {
    e.preventDefault();
    let saved;
    const worked = await run(async () => {
      const { name, setup, how, learning } = card;
      const data = { team: page.team.id, name, setup, how, learning, picture, cues: card.cues.map((c) => c.trim()).filter(Boolean) };
      saved = id ? await api('PATCH', `/api/drills/${id}/`, data) : await post('/api/drills/', data);
    });
    if (worked) onSaved(saved);
  };
  return (
    <form className="form" onSubmit={save}>
      {written && (
        <p>
          <b>Check the card before you save it.</b> A model wrote it, so make sure it’s safe and works for your players. Change anything you like.
        </p>
      )}
      <div className="made">
        <div className="card drillcard">
          <Picture name={made(picture)} label="the picture" top="Picture" />
          <div className="form">
            <label>
              What the players do
              <select {...look('move')}>{options(MOVES)}</select>
            </label>
            <label>
              Cones
              <select {...look('cones')}>{options(CONES)}</select>
            </label>
            <label>
              Pinnies
              <select {...look('pinnies')}>{options(PINNIES)}</select>
            </label>
            <label>
              What the coach in the picture says
              <input maxLength={MOST.say} {...look('say')} />
            </label>
          </div>
        </div>
        <div className="form">
          <label>
            Name
            <input {...field('name')} />
          </label>
          <label>
            Setup
            <textarea rows={3} {...field('setup')} />
          </label>
          <label>
            How to play
            <textarea rows={6} {...field('how')} />
          </label>
          <label>
            What players learn
            <textarea rows={2} {...field('learning')} />
          </label>
          <fieldset className="form">
            <legend>
              <b>What they’ll hear</b>
            </legend>
            {card.cues.map((cue, n) => (
              <input
                key={n}
                aria-label={`Cue ${n + 1}`}
                maxLength={MOST.cue}
                value={cue}
                onChange={(e) => setCard({ ...card, cues: card.cues.map((c, i) => (i === n ? e.target.value : c)) })}
              />
            ))}
          </fieldset>
        </div>
      </div>
      {risky && (
        <p role="status">
          <b>This may ask players to head the ball or slide tackle.</b> Young children shouldn’t do either, so change that part first.
        </p>
      )}
      <Problem>{error}</Problem>
      <div className="buttons">
        <button className="btn" disabled={busy}>
          {id ? 'Save' : 'Save to the drill bank'}
        </button>
        <button type="button" className="plain" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}
