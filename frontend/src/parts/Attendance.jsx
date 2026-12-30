import { useState } from 'react';
import { post } from '../api';
import { over } from '../dates';
import { listOf } from '../people';
import Problem from './Problem';
import { useAction } from './useAction';

// In this order: who still has to answer comes first.
const GROUPS = [
  ['', 'No answer'],
  ['coming', 'Coming'],
  ['not_coming', 'Not coming'],
];

const WORD = { coming: 'coming', not_coming: 'not coming' };

/** Coming / Not coming for one day, folded away under a count. Families see their own children, and a coach sees everyone. */
export default function Attendance({ page, now, event, onChange }) {
  const { busy, error, run } = useAction();
  const statusOf = (player) => event.attendance[player.id] || '';
  const [open, setOpen] = useState(null); // null until someone opens or closes it
  const coach = page.me.role === 'coach';
  const players = coach ? page.players : page.players.filter((p) => page.me.children.includes(p.id));
  // Like snacks, and like the server: a family can still answer on the day, by the team's own clock.
  if (!players.length || (!coach && over(event, now.date))) return null;
  // The server refuses answers until a coach has agreed whose these players are, and Games says so once.
  // A copy of the page saved before that was sent doesn't say, so only a plain "no" hides the buttons.
  if (!coach && page.me.confirmed === false) return null;

  const answer = (player, status) => {
    const now = event.attendance[player.id] === status ? '' : status; // press again to clear
    run(async () => onChange(await post(`/api/teams/${page.team.id}/attendance/`, { event: event.id, player: player.id, status: now })));
  };
  const row = (p) => (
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
  );
  const groups = GROUPS.map(([status, label]) => [label, players.filter((p) => statusOf(p) === status)]);
  const count = (status) => players.filter((p) => statusOf(p) === status).length;
  const waiting = players.filter((p) => !statusOf(p));
  const ask = (list) => `${list.length > 1 ? 'Are' : 'Is'} ${listOf(list.map((p) => p.first_name))} coming?`;
  // A family with a child still to answer for sees the buttons straight away; otherwise it starts closed.
  const shown = open ?? (!coach && waiting.length > 0);
  return (
    <div className="attendance">
      <details open={shown} onToggle={(e) => setOpen(e.currentTarget.open)}>
        {coach ? (
          <summary>
            Attendance: {count('coming')} coming, {count('not_coming')} not coming, {count('')} no answer
          </summary>
        ) : (
          // For a family this is where they answer, so it says so, and looks like something to tap.
          <summary className={waiting.length ? 'ask todo' : 'ask'}>
            {waiting.length ? `${ask(waiting)} Answer here` : `${players.map((p) => `${p.first_name}: ${WORD[statusOf(p)]}`).join(', ')}. Change`}
          </summary>
        )}
        {coach ? (
          // Each player sits under their answer, with the buttons to change it, so a tap moves them to the right group.
          <ul className="groups">
            {groups.map(([label, who]) => (
              <li key={label}>
                <b>{label}</b> <span className="dim">({who.length})</span>
                {who.length > 0 && <ul className="who">{who.map(row)}</ul>}
              </li>
            ))}
          </ul>
        ) : (
          <>
            <p className="dim">Tap Coming or Not coming. Your coach sees the answer straight away.</p>
            <ul className="who">{players.map(row)}</ul>
          </>
        )}
      </details>
      <Problem>{error}</Problem>
    </div>
  );
}
