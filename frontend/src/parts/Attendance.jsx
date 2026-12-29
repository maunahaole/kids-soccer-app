import { post } from '../api';
import Problem from './Problem';
import { useAction } from './useAction';

/** Coming / Not coming for one day. Families see their own children, and a coach sees everyone. */
export default function Attendance({ page, event, onChange }) {
  const { busy, error, run } = useAction();
  const coach = page.me.role === 'coach';
  const players = coach ? page.players : page.players.filter((p) => page.me.children.includes(p.id));
  if (!players.length || (!coach && event.date < page.today)) return null;
  // The server refuses answers until a coach has agreed whose these players are, and Games says so once.
  // A copy of the page saved before that was sent doesn't say, so only a plain "no" hides the buttons.
  if (!coach && page.me.confirmed === false) return null;

  const answer = (player, status) => {
    const now = event.attendance[player.id] === status ? '' : status; // press again to clear
    run(async () => onChange(await post(`/api/teams/${page.team.id}/attendance/`, { event: event.id, player: player.id, status: now })));
  };
  const list = (
    <ul className="who">
      {players.map((p) => (
        <li key={p.id}>
          <b>{p.first_name}</b>
          <span role="group" aria-label={`Is ${p.first_name} coming?`}>
            {[
              ['coming', 'Coming'],
              ['not_coming', 'Not coming'],
            ].map(([status, text]) => (
              <button key={status} disabled={busy} aria-pressed={event.attendance[p.id] === status} onClick={() => answer(p, status)}>
                {text}
              </button>
            ))}
          </span>
        </li>
      ))}
    </ul>
  );
  const count = (status) => players.filter((p) => event.attendance[p.id] === status).length;
  return (
    <div className="attendance">
      {coach ? (
        <details>
          <summary>
            Attendance: {count('coming')} coming, {count('not_coming')} not coming, {players.length - count('coming') - count('not_coming')} no answer
          </summary>
          {list}
        </details>
      ) : (
        list
      )}
      <Problem>{error}</Problem>
    </div>
  );
}
