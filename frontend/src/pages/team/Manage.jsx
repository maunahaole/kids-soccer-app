import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { api, post, saved } from '../../api';
import { hours, shortDay } from '../../dates';
import Problem from '../../parts/Problem';
import Sure from '../../parts/Sure';
import { useAction } from '../../parts/useAction';
import { choiceOf, planOf, plansOf } from '../../periods';
import { useSession, zoneHere } from '../../session';
import { useSaved } from '../../useSaved';
import Import from './Import';

export default function Manage(props) {
  return (
    <main className="in">
      <Invite {...props} />
      <Import {...props} />
      <Roster {...props} />
      <Schedule {...props} kind="game" />
      <Schedule {...props} kind="practice" />
      <Members {...props} />
      <Settings {...props} />
    </main>
  );
}

function Invite({ page, onChange }) {
  const link = `${location.origin}/join/${page.team.invite_code}`;
  const [copied, setCopied] = useState(false);
  const { busy, error, run } = useAction();
  return (
    <section>
      <h2>Invite families</h2>
      <p>Send this link to your families. Anyone who has it can join and see the players’ first names, so don’t post it in public.</p>
      <p>
        <code>{link}</code>
      </p>
      <div className="buttons">
        <button
          className="btn"
          onClick={() =>
            run(async () => {
              await navigator.clipboard.writeText(link);
              setCopied(true);
            })
          }
        >
          {copied ? 'Copied' : 'Copy link'}
        </button>
        <Sure
          label="Make a new link"
          warning="The old invite link and everyone’s calendar link will stop working. People who already joined stay."
          busy={busy}
          onYes={() =>
            run(async () => {
              onChange(await post(`/api/teams/${page.team.id}/new-link/`));
              setCopied(false);
            })
          }
        />
      </div>
      <Problem>{error}</Problem>
    </section>
  );
}

function Roster({ page, reload }) {
  const { busy, error, run } = useAction();
  return (
    <section>
      <h2>Players</h2>
      <p className="dim">First names only. Families can see them.</p>
      <ul className="rows">
        {page.players.map((p) => (
          <li key={p.id}>
            {p.first_name}
            <Sure
              label="Remove"
              warning={`Remove ${p.first_name} from the team and every lineup? Quarters you set by hand with ${p.first_name} in them are planned again.`}
              busy={busy}
              onYes={() =>
                run(async () => {
                  await api('DELETE', `/api/players/${p.id}/`);
                  await reload();
                })
              }
            />
          </li>
        ))}
      </ul>
      <form
        className="line"
        onSubmit={(e) => {
          e.preventDefault();
          const form = e.target;
          run(async () => {
            await post('/api/players/', { team: page.team.id, first_name: form.first_name.value });
            form.reset();
            await reload();
          });
        }}
      >
        <label>
          First name
          <input name="first_name" required maxLength={40} autoComplete="off" />
        </label>
        <button className="btn" disabled={busy}>
          Add player
        </button>
      </form>
      <Problem>{error}</Problem>
    </section>
  );
}

/** One kind of event: the games, or the practices. */
function Schedule({ page, reload, kind }) {
  const game = kind === 'game';
  const events = page.events.filter((e) => e.kind === kind);
  const { data: library } = useSaved('/api/library/');
  const [editing, setEditing] = useState(null); // an event, {kind} for a new one, or null
  const unused = game ? [] : library?.plans.filter((p) => !page.events.some((e) => e.plan === p.id)) ?? [];
  return (
    <section>
      <h2>{game ? 'Games' : 'Practices'}</h2>
      {events.length === 0 && <p className="dim">{game ? 'No games yet.' : 'No practices yet.'}</p>}
      <ul className="rows">
        {events.map((e) =>
          editing?.id === e.id ? (
            <li key={e.id} className="open">
              <EventForm page={page} event={e} onDone={() => setEditing(null)} reload={reload} />
            </li>
          ) : (
            <li key={e.id}>
              <span>
                <b>{shortDay(e.date)}</b> {hours(e)}
              </span>
              <button className="plain" onClick={() => setEditing(e)}>
                Edit
              </button>
            </li>
          ),
        )}
      </ul>
      {editing && !editing.id ? (
        <EventForm key={editing.season ? 'season' : editing.kind} page={page} event={editing} onDone={() => setEditing(null)} reload={reload} />
      ) : (
        <div className="buttons">
          <button className="btn" onClick={() => setEditing({ kind, arrive_minutes: game ? 15 : 0 })}>
            {game ? 'Add a game' : 'Add a practice'}
          </button>
          {unused.length > 1 && (
            <button className="btn outline" onClick={() => setEditing({ kind: 'practice', arrive_minutes: 0, season: true })}>
              Add the weekly practices
            </button>
          )}
        </div>
      )}
    </section>
  );
}

function EventForm({ page, event, onDone, reload }) {
  const { data: library } = useSaved('/api/library/');
  const { busy, error, run } = useAction();
  const game = event.kind === 'game';
  // A new day starts from the last one like it, since the place and time are often the same.
  const like = event.id ? event : { ...page.events.filter((e) => e.kind === event.kind).at(-1), date: '', opponent: '', ...event };

  const plans = library ? plansOf(page, library) : [];
  const now = event.id && planOf(event, plans);

  const submit = (e) => {
    e.preventDefault();
    const data = { ...Object.fromEntries(new FormData(e.target)), team: page.team.id, kind: event.kind };
    if ('choice' in data) {
      const { choice } = data;
      delete data.choice;
      // A different plan brings its own drills. The same one keeps any the coach changed for the day.
      if (choice !== (now?.key ?? '')) Object.assign(data, choiceOf(plans.find((p) => p.key === choice)), { drills: [] });
    }
    run(async () => {
      if (event.season) await post(`/api/teams/${page.team.id}/season/`, data);
      else await api(event.id ? 'PATCH' : 'POST', event.id ? `/api/events/${event.id}/` : '/api/events/', data);
      await reload();
      onDone();
    });
  };
  const field = (name, label, props = {}) => (
    <label>
      {label}
      <input name={name} defaultValue={like[name] ?? ''} {...props} />
    </label>
  );
  return (
    <form className="form two-up" onSubmit={submit}>
      <h3>{event.id ? shortDay(event.date) : event.season ? 'Weekly practices' : game ? 'New game' : 'New practice'}</h3>
      {event.season && <p>Adds one practice a week for every practice plan you haven’t used yet. You can change or delete any of them later.</p>}
      {field('date', event.season ? 'First practice' : 'Date', { type: 'date', required: true })}
      {field('start', 'Starts', { type: 'time', required: true })}
      {field('end', 'Ends', { type: 'time', required: true })}
      {field('arrive_minutes', 'Arrive this many minutes early', { type: 'number', min: 0, max: 120, required: true })}
      {field('location', 'Place', { required: true, maxLength: 120 })}
      {field('address', 'Address', { maxLength: 200 })}
      {field('note', 'Where exactly', { maxLength: 200 })}
      {game && field('opponent', 'Opponent (only coaches see this)', { maxLength: 80 })}
      {!game && !event.season && library && (
        <label>
          Practice plan
          <select name="choice" defaultValue={now?.key ?? ''}>
            <option value="">None</option>
            {plans.map((p) => (
              <option key={p.key} value={p.key}>
                {p.title}
              </option>
            ))}
          </select>
        </label>
      )}
      <Problem>{error}</Problem>
      <div className="buttons">
        <button className="btn" disabled={busy}>
          Save
        </button>
        <button type="button" className="plain" onClick={onDone}>
          Cancel
        </button>
        {event.id && (
          <Sure
            label="Delete"
            warning="Delete this day, with its answers and snack sign-up?"
            busy={busy}
            onYes={() =>
              run(async () => {
                await api('DELETE', `/api/events/${event.id}/`);
                await reload();
              })
            }
          />
        )}
      </div>
    </form>
  );
}

function Members({ page, onChange }) {
  const { busy, error, run } = useAction();
  const [notice, setNotice] = useState('');
  const [picking, setPicking] = useState(null); // {id, children} of the member whose players are being changed
  const boxes = useRef(null);
  const openers = useRef({}); // each member's "Change players" button
  const picked = useRef(null);

  // The row that was pressed is replaced by the boxes, so move the keyboard into them, and back to that
  // member's button afterwards. The button is switched off while a save runs, so going back waits for it.
  useEffect(() => {
    if (picking) {
      if (picked.current !== picking.id) boxes.current?.querySelector('input')?.focus();
      picked.current = picking.id;
    } else if (picked.current && !busy) {
      openers.current[picked.current]?.focus();
      picked.current = null;
    }
  }, [picking, busy]);
  const change = (member, role) =>
    run(async () => {
      const { links_changed, ...fresh } = await post(`/api/teams/${page.team.id}/member/`, { member: member.id, role });
      onChange(fresh);
      setNotice(
        links_changed
          ? `${member.name} was removed, and the invite link and calendar link were replaced. Send families the new invite link from the top of this page before anyone new joins. Anyone who added the team calendar to their phone needs to add it again from Games.`
          : '',
      );
    });
  const setPlayers = (member, children) => post(`/api/teams/${page.team.id}/children/`, { member, children });
  const savePlayers = () =>
    run(async () => {
      onChange(await setPlayers(picking.id, picking.children));
      setPicking(null);
    });
  // A family's own pick counts only once a coach agrees, because anyone with the invite link can join and pick.
  const waiting = (m) => m.role === 'family' && m.children.length > 0 && m.confirmed === false;
  const tick = (id) =>
    setPicking({ ...picking, children: picking.children.includes(id) ? picking.children.filter((c) => c !== id) : [...picking.children, id] });
  const names = (ids) =>
    page.players
      .filter((p) => ids.includes(p.id))
      .map((p) => p.first_name)
      .join(', ');
  return (
    <section>
      <h2>Who’s in the app</h2>
      <p className="dim">
        Families pick their own players. They can answer for them once you confirm the pick, or pick for them with Change players.
      </p>
      <ul className="rows">
        {page.members.map((m) =>
          picking?.id === m.id ? (
            <li key={m.id} className="open">
              <fieldset ref={boxes}>
                <legend>
                  <b>{m.name}</b> can answer for
                </legend>
                <div className="chips">
                  {page.players.map((p) => (
                    <label key={p.id}>
                      <input type="checkbox" checked={picking.children.includes(p.id)} onChange={() => tick(p.id)} />
                      {p.first_name}
                    </label>
                  ))}
                </div>
              </fieldset>
              <div className="buttons">
                <button className="btn" disabled={busy} onClick={savePlayers}>
                  Save
                </button>
                <button className="plain" onClick={() => setPicking(null)}>
                  Cancel
                </button>
              </div>
            </li>
          ) : (
            <li key={m.id}>
              <span>
                <b>{m.name}</b> {m.role === 'coach' ? 'Coach' : names(m.children) || 'No player chosen'}
                {waiting(m) && <em> (waiting for you to confirm)</em>}
                <small>{m.email}</small>
              </span>
              {!m.is_me && (
                <span className="buttons">
                  {m.role === 'coach' ? (
                    <button className="plain" disabled={busy} onClick={() => change(m, 'family')}>
                      Make family
                    </button>
                  ) : (
                    <>
                      {waiting(m) && (
                        <button
                          className="plain"
                          disabled={busy}
                          aria-label={`Confirm that ${m.name} answers for ${names(m.children)}`}
                          onClick={() => {
                            picked.current = m.id; // this button goes away, so the keyboard moves to the one beside it
                            run(async () => onChange(await setPlayers(m.id, m.children)));
                          }}
                        >
                          Confirm
                        </button>
                      )}
                      <button
                        ref={(button) => {
                          openers.current[m.id] = button;
                        }}
                        className="plain"
                        disabled={busy}
                        onClick={() => setPicking({ id: m.id, children: m.children })}
                      >
                        Change players
                      </button>
                      <Sure label="Make coach" warning={`Let ${m.name} change everything on this team?`} busy={busy} onYes={() => change(m, 'coach')} />
                    </>
                  )}
                  <Sure
                    label="Remove"
                    warning={`Remove ${m.name} from the team? The invite link and everyone’s calendar link will be replaced, so the old ones stop working.`}
                    busy={busy}
                    onYes={() => change(m, 'remove')}
                  />
                </span>
              )}
            </li>
          ),
        )}
      </ul>
      {notice && (
        <p className="notice" role="status">
          {notice}
        </p>
      )}
      <Problem>{error}</Problem>
    </section>
  );
}

/** Every time zone this browser knows, plus the team's own in case the browser doesn't list it. */
const zones = (now) => [...new Set([now, zoneHere(), ...(Intl.supportedValuesOf?.('timeZone') ?? [])])].filter(Boolean).sort();

function Settings({ page, reload }) {
  const { team } = page;
  const session = useSession();
  const navigate = useNavigate();
  const { busy, error, run } = useAction();
  const [done, setDone] = useState(false);
  return (
    <section>
      <h2>Team details</h2>
      <form
        className="form two-up"
        onChange={() => setDone(false)}
        onSubmit={(e) => {
          e.preventDefault();
          const data = Object.fromEntries(new FormData(e.target));
          run(async () => {
            await api('PATCH', `/api/teams/${team.id}/`, data);
            await Promise.all([reload(), session.reload()]);
            setDone(true);
          });
        }}
      >
        <label>
          Team name
          <input name="name" defaultValue={team.name} required maxLength={80} />
        </label>
        <label>
          Coach’s name
          <input name="coach_name" defaultValue={team.coach_name} required maxLength={80} />
        </label>
        <label>
          Email families can write to
          <input name="contact_email" type="email" defaultValue={team.contact_email} />
        </label>
        <label>
          Players on the field at a time
          <input name="players_on_field" type="number" min={1} max={11} defaultValue={team.players_on_field} required />
          <small>Changing this plans again every quarter you set by hand that hasn’t been played.</small>
        </label>
        <label>
          Time zone
          <select name="time_zone" defaultValue={team.time_zone}>
            {zones(team.time_zone).map((zone) => (
              <option key={zone}>{zone}</option>
            ))}
          </select>
          <small>
            Game times, the calendar link and “today” use this. This device is in {zoneHere()}.
          </small>
        </label>
        <label>
          What to bring to practice
          <input name="what_to_bring" defaultValue={team.what_to_bring} maxLength={240} />
        </label>
        <Problem>{error}</Problem>
        <div className="buttons">
          <button className="btn" disabled={busy}>
            {done ? 'Saved' : 'Save'}
          </button>
          <Sure
            label="Delete team"
            warning="Delete the team for everyone, with its players, schedule and answers? It can’t be undone."
            busy={busy}
            onYes={() =>
              run(async () => {
                await api('DELETE', `/api/teams/${team.id}/`);
                saved.remove(`/api/teams/${team.id}/page/`);
                await session.reload();
                navigate('/', { replace: true });
              })
            }
          />
        </div>
      </form>
    </section>
  );
}
