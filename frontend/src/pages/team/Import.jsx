import { useState } from 'react';
import { post } from '../../api';
import { shortDay } from '../../dates';
import { example } from '../../import/example';
import { everyWeek, find } from '../../import/find';
import { checkFiles } from '../../import/limits';
import { MODEL, canSee } from '../../import/ollama';
import { ACCEPT, readFile } from '../../import/read';
import OllamaHelp from '../../parts/OllamaHelp';
import Problem from '../../parts/Problem';
import { useAction } from '../../parts/useAction';
import { useOllama } from '../../parts/useOllama';

/** Reads a coach's own files with Ollama on the coach's computer, and adds what the coach approves. */
export default function Import({ page, onChange }) {
  const [open, setOpen] = useState(false);
  const [found, setFound] = useState(null);
  const [added, setAdded] = useState('');
  const start = () => {
    setAdded('');
    setFound(null);
    setOpen(true);
  };
  return (
    <section>
      <h2>Add from a file</h2>
      {!open && (
        <>
          <p>Have your roster or schedule in a file? This finds the players, games and practices, and you check them before anything is saved.</p>
          {added && <p role="status">{added}</p>}
          <button className="btn outline" onClick={start}>
            Add from a file
          </button>
        </>
      )}
      {open && !found && <Reader page={page} onFound={setFound} onExample={() => setFound(example(page.today))} onCancel={() => setOpen(false)} />}
      {open && found && (
        <Check
          page={page}
          found={found}
          onAgain={() => setFound(null)}
          onAdd={async (data) => {
            onChange(await post(`/api/teams/${page.team.id}/import/`, data));
            setAdded(`Added ${count(data.players.length, 'player')} and ${count(data.events.length, 'day')}.`);
            setOpen(false);
          }}
        />
      )}
    </section>
  );
}

const FROM_PICTURE = 'Read from a picture. Please check.';
const count = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

function Reader({ page, onFound, onExample, onCancel }) {
  const [files, setFiles] = useState([]);
  const [pasted, setPasted] = useState('');
  const [team, setTeam] = useState(page.team.name);
  const [over, setOver] = useState(false);
  const ollama = useOllama();
  const { busy, error, step, setStep, work, look } = ollama;

  const add = (list) => {
    const more = [...list]; // the browser empties its own list when the field is cleared
    setFiles((old) => [...old, ...more.filter((f) => !old.some((o) => o.name === f.name && o.size === f.size))]);
  };

  const read = () =>
    work(async (signal) => {
      if (!files.length && !pasted.trim()) throw new Error('Pick a file or paste some text first.');
      if (!/[\p{L}\p{N}]/u.test(team)) throw new Error('Type how the file names your team.');
      checkFiles(files);
      setStep('Looking for Ollama…');
      const use = await look();
      if (!use) return; // the steps to fix it are on the page now
      const sources = pasted.trim() ? [{ name: 'Your text', text: pasted, pictures: [] }] : [];
      for (const file of files) {
        setStep(`Opening ${file.name}…`);
        sources.push(await readFile(file));
      }
      if (sources.some((s) => s.pictures.length) && !(await canSee(use))) throw new Error(`${use} can’t read pictures. Pick another model, such as ${MODEL}.`);
      const found = await find({
        sources,
        team,
        coach: page.team.coach_name,
        today: page.today,
        model: use,
        signal,
        onStep: (n, all) => setStep(`Reading${all > 1 ? ` part ${n + 1} of ${all}` : ''}… This can take a few minutes.`),
      });
      if (signal.aborted) return;
      if (!found.players.length && !found.events.length && !found.weekly.length) throw new Error('No players or dates for your team turned up. Check how the file names your team, and try that name.');
      onFound(found);
    });

  return (
    <div className="form reader">
      <p>
        A free program called Ollama reads the file on your own computer, so the file isn’t uploaded anywhere. Use a computer, with Chrome, Edge or Firefox. It doesn’t work on a phone or in Safari.
      </p>
      {!busy && (
        <p>
          Just looking, or no Ollama yet?{' '}
          <button type="button" className="plain" onClick={onExample}>
            See an example
          </button>{' '}
          of what it finds, with made-up names.
        </p>
      )}
      <label
        className={`drop${over ? ' over' : ''}`}
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          if (!busy) add(e.dataTransfer.files);
        }}
      >
        Drop files here, or click to pick them
        <small>PDF, Excel, Word, CSV, a photo or a screenshot</small>
        <input
          type="file"
          multiple
          accept={ACCEPT}
          disabled={busy}
          onChange={(e) => {
            add(e.target.files);
            e.target.value = '';
          }}
        />
      </label>
      {files.length > 0 && (
        <ul className="rows">
          {files.map((f) => (
            <li key={f.name + f.size}>
              {f.name}
              <button className="plain" disabled={busy} aria-label={`Remove ${f.name}`} onClick={() => setFiles(files.filter((o) => o !== f))}>
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}
      <label>
        Or paste text
        <textarea rows={3} value={pasted} onChange={(e) => setPasted(e.target.value)} />
      </label>
      <label>
        How the file names your team
        <input value={team} maxLength={80} onChange={(e) => setTeam(e.target.value)} />
        <small>Copy it from the file, such as a team code. If a file goes by the coach’s name, add that after a comma. Other teams are left out.</small>
      </label>
      <OllamaHelp ollama={ollama} button="Find players and dates" />
      <Problem>{error}</Problem>
      <p role="status">{step}</p>
      <div className="buttons">
        <button className="btn" disabled={busy} onClick={read}>
          Find players and dates
        </button>
        <button className="plain" onClick={busy ? ollama.stop : onCancel}>
          {busy ? 'Stop' : 'Cancel'}
        </button>
      </div>
    </div>
  );
}

/** What was found, for the coach to fix, untick and add. */
function Check({ page, found, onAgain, onAdd }) {
  const has = (name) => page.players.some((p) => p.first_name.toLowerCase() === name.trim().toLowerCase());
  const planned = (e) => page.events.some((o) => o.kind === e.kind && o.date === e.date && o.start === e.start);
  const [players, setPlayers] = useState(() => found.players.map((p) => ({ ...p, on: !has(p.name) })));
  const [events, setEvents] = useState(() => found.events.map((e) => ({ ...e, on: !planned(e) })));
  const [weekly, setWeekly] = useState(() => found.weekly.map((w) => ({ ...w, on: true })));
  const [early, setEarly] = useState(15);
  const [anyway, setAnyway] = useState(false); // the coach has said to save the example
  const { busy, error, run } = useAction();
  const pictured = [...found.players, ...found.events, ...found.weekly].some((r) => r.picture);

  const editor = (rows, set) => (n, name) => ({
    value: rows[n][name],
    onChange: (e) => set(rows.map((r, i) => (i === n ? { ...r, [name]: e.target.value } : r))),
    disabled: !rows[n].on,
    required: rows[n].on,
  });
  const tick = (rows, set, n, label) => (
    <input type="checkbox" checked={rows[n].on} aria-label={label} onChange={() => set(rows.map((r, i) => (i === n ? { ...r, on: !r.on } : r)))} />
  );
  const player = editor(players, setPlayers);
  const day = editor(events, setEvents);
  const week = editor(weekly, setWeekly);

  const ready = {
    players: players.filter((p) => p.on).map((p) => ({ first_name: p.name.trim() })),
    events: [
      ...events.filter((e) => e.on),
      ...weekly.filter((w) => w.on).flatMap((w) => everyWeek(w).map((date) => ({ ...w, date, kind: 'practice' })).filter((e) => !planned(e))),
    ].map(({ kind, date, start, end, location, note, opponent = '' }) => ({
      kind,
      date,
      start,
      end,
      location: location.trim(),
      note,
      opponent: kind === 'game' ? opponent : '',
      arrive_minutes: kind === 'game' ? Number(early) : 0,
    })),
  };
  const total = ready.players.length + ready.events.length;
  const place = (edit, n, label) => (
    <>
      <input type="time" aria-label={`Start of ${label}`} {...edit(n, 'start')} />
      <input type="time" aria-label={`End of ${label}`} {...edit(n, 'end')} />
      <input className="wide" placeholder="Place" maxLength={120} aria-label={`Place of ${label}`} {...edit(n, 'location')} />
      <input className="wide" placeholder="Field" maxLength={200} aria-label={`Field of ${label}`} {...edit(n, 'note')} required={false} />
    </>
  );

  return (
    <form
      className="form check"
      onSubmit={(e) => {
        e.preventDefault();
        if (found.example && !anyway) return; // made-up rows are saved only when the coach has said so
        run(() => onAdd(ready));
      }}
    >
      {found.example && (
        <p className="unsure" role="status">
          This is an example. The players, teams and days are made up and didn’t come from a file. Try the screen as you like. Nothing is saved unless you say so at the bottom.
        </p>
      )}
      <p>
        <b>Check this against your file.</b> The model can misread or miss things. Fix anything that’s wrong, and untick what you don’t want.
      </p>
      {pictured && (
        <p className="unsure">
          Some of this was read from a picture or a scanned page. That is where the model makes the most mistakes, and it can’t be checked against the file’s words. Compare every row marked “Read from a picture” with what you see there.
        </p>
      )}
      {found.unnamed.length > 0 && (
        <p className="unsure">Your team’s name isn’t in {found.unnamed.join(' or ')}, so some of this may be for another team.</p>
      )}
      {players.length > 0 && <h3>Players</h3>}
      {players.length > 0 && <p className="dim">First names only. Families on your team can see them.</p>}
      <ul className="names-in">
        {players.map((p, n) => (
          <li key={n}>
            {tick(players, setPlayers, n, `Add ${p.name}`)}
            <input maxLength={40} aria-label={`First name ${n + 1}`} {...player(n, 'name')} />
            {has(p.name) ? <small>Already on the team</small> : p.unsure && <small className="unsure">{p.picture ? FROM_PICTURE : 'Not in the file. Please check.'}</small>}
          </li>
        ))}
      </ul>
      {events.length > 0 && <h3>Games and practices</h3>}
      <ul className="days-in">
        {events.map((e, n) => {
          const label = `${e.kind} ${n + 1}`;
          return (
            <li key={n}>
              {tick(events, setEvents, n, `Add ${label}`)}
              <select aria-label={`Kind of ${label}`} {...day(n, 'kind')}>
                <option value="game">Game</option>
                <option value="practice">Practice</option>
              </select>
              <input type="date" aria-label={`Date of ${label}`} {...day(n, 'date')} />
              {place(day, n, label)}
              {e.kind === 'game' && <input className="wide" placeholder="Opponent" maxLength={80} aria-label={`Opponent of ${label}`} {...day(n, 'opponent')} required={false} />}
              {planned(e) ? <small>Already on your schedule</small> : e.unsure && <small className="unsure">{e.picture ? FROM_PICTURE : 'This date isn’t in the file. Please check.'}</small>}
            </li>
          );
        })}
      </ul>
      {weekly.length > 0 && <h3>Every week</h3>}
      {weekly.length > 0 && <p className="dim">Pick the first and last day, and each week in between is added.</p>}
      <ul className="days-in">
        {weekly.map((w, n) => {
          const label = `weekly practice ${n + 1}`;
          const dates = everyWeek(w);
          return (
            <li key={n}>
              {tick(weekly, setWeekly, n, `Add ${label}`)}
              <select aria-label={`Day of ${label}`} {...week(n, 'weekday')}>
                {['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'].map((d) => (
                  <option key={d}>{d}</option>
                ))}
              </select>
              <label>
                First <input type="date" {...week(n, 'first')} />
              </label>
              <label>
                Last <input type="date" {...week(n, 'last')} />
              </label>
              {place(week, n, label)}
              {dates.length > 0 && (
                <small>
                  {count(dates.length, 'practice')}, {shortDay(dates[0])} to {shortDay(dates.at(-1))}
                </small>
              )}
              {w.unsure && <small className="unsure">{FROM_PICTURE}</small>}
            </li>
          );
        })}
      </ul>
      {ready.events.some((e) => e.kind === 'game') && (
        <label className="early">
          Arrive this many minutes early for games
          <input type="number" min={0} max={120} required value={early} onChange={(e) => setEarly(e.target.value)} />
        </label>
      )}
      {found.example && (
        <label className="tick">
          <input type="checkbox" checked={anyway} onChange={() => setAnyway(!anyway)} />
          These are made up. Add them to my team anyway.
        </label>
      )}
      <Problem>{error}</Problem>
      <div className="buttons">
        <button className="btn" disabled={busy || !total || (found.example && !anyway)}>
          Add {[ready.players.length && count(ready.players.length, 'player'), ready.events.length && count(ready.events.length, 'day')].filter(Boolean).join(' and ') || 'nothing'}
        </button>
        <button type="button" className="plain" onClick={onAgain}>
          Start over
        </button>
      </div>
    </form>
  );
}
