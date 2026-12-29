import { useState } from 'react';
import { useNavigate } from 'react-router';
import { api, post } from '../../api';
import { hours, shortDay } from '../../dates';
import Problem from '../../parts/Problem';
import { useAction } from '../../parts/useAction';
import { useSession } from '../../session';
import { useSaved } from '../../useSaved';

export default function Manage(props) {
  return (
    <main className="in">
      <Invite {...props} />
      <Roster {...props} />
      <Schedule {...props} />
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
              warning={`Remove ${p.first_name} from the team and every lineup?`}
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

function Schedule({ page, reload }) {
  const { data: library } = useSaved('/api/library/');
  const [editing, setEditing] = useState(null); // an event, {kind} for a new one, or null
  const unused = library?.plans.filter((p) => !page.events.some((e) => e.plan === p.id)) ?? [];
  return (
    <section>
      <h2>Schedule</h2>
      <ul className="rows">
        {page.events.map((e) =>
          editing?.id === e.id ? (
            <li key={e.id} className="open">
              <EventForm page={page} event={e} onDone={() => setEditing(null)} reload={reload} />
            </li>
          ) : (
            <li key={e.id}>
              <span>
                <b>{shortDay(e.date)}</b> {e.kind === 'game' ? 'Game' : 'Practice'}, {hours(e)}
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
          <button className="btn" onClick={() => setEditing({ kind: 'game', arrive_minutes: 15 })}>
            Add a game
          </button>
          <button className="btn outline" onClick={() => setEditing({ kind: 'practice', arrive_minutes: 0 })}>
            Add a practice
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
  const like = event.id ? event : { ...page.events.filter((e) => e.kind === event.kind).at(-1), date: '', opponent: '', plan: null, ...event };

  const submit = (e) => {
    e.preventDefault();
    const data = { ...Object.fromEntries(new FormData(e.target)), team: page.team.id, kind: event.kind };
    if ('plan' in data) data.plan = data.plan ? Number(data.plan) : null;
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
          <select name="plan" defaultValue={like.plan ?? ''}>
            <option value="">None</option>
            {library.plans.map((p) => (
              <option key={p.id} value={p.id}>
                Week {p.week}: {p.skill}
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
  const change = (member, role) =>
    run(async () => onChange(await post(`/api/teams/${page.team.id}/member/`, { member: member.id, role })));
  const names = (ids) =>
    page.players
      .filter((p) => ids.includes(p.id))
      .map((p) => p.first_name)
      .join(', ');
  return (
    <section>
      <h2>Who’s in the app</h2>
      <ul className="rows">
        {page.members.map((m) => (
          <li key={m.id}>
            <span>
              <b>{m.name}</b> {m.role === 'coach' ? 'Coach' : names(m.children) || 'No player chosen'}
              <small>{m.email}</small>
            </span>
            {!m.is_me && (
              <span className="buttons">
                {m.role === 'coach' ? (
                  <button className="plain" disabled={busy} onClick={() => change(m, 'family')}>
                    Make family
                  </button>
                ) : (
                  <Sure label="Make coach" warning={`Let ${m.name} change everything on this team?`} busy={busy} onYes={() => change(m, 'coach')} />
                )}
                <Sure label="Remove" warning={`Remove ${m.name} from the team?`} busy={busy} onYes={() => change(m, 'remove')} />
              </span>
            )}
          </li>
        ))}
      </ul>
      <Problem>{error}</Problem>
    </section>
  );
}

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

/** A button that asks once more before it does something that can't be undone. */
function Sure({ label, warning, busy, onYes }) {
  const [asking, setAsking] = useState(false);
  if (!asking)
    return (
      <button type="button" className="plain" disabled={busy} onClick={() => setAsking(true)}>
        {label}
      </button>
    );
  return (
    <span className="sure" role="group" aria-label={label}>
      <span>{warning}</span>
      <button
        type="button"
        className="btn danger"
        disabled={busy}
        onClick={() => {
          setAsking(false);
          onYes();
        }}
      >
        {label}
      </button>
      <button type="button" className="plain" onClick={() => setAsking(false)}>
        Cancel
      </button>
    </span>
  );
}
