import { useState } from 'react';
import { post } from '../api';
import Problem from './Problem';
import { useAction } from './useAction';

/** A family picks its own children, so it can answer for them. */
export default function Children({ page, onChange }) {
  const [picked, setPicked] = useState(page.me.children);
  const { busy, error, run } = useAction();
  const toggle = (id) => setPicked(picked.includes(id) ? picked.filter((p) => p !== id) : [...picked, id]);
  return (
    <form
      className="card children"
      onSubmit={(e) => {
        e.preventDefault();
        run(async () => onChange(await post(`/api/teams/${page.team.id}/children/`, { children: picked })));
      }}
    >
      <fieldset>
        <legend>
          <h3>Which player is yours?</h3>
        </legend>
        <p className="dim">Your coach confirms it. Then you can say if they’re coming to a game or practice.</p>
        <div className="chips">
          {page.players.map((p) => (
            <label key={p.id}>
              <input type="checkbox" checked={picked.includes(p.id)} onChange={() => toggle(p.id)} />
              {p.first_name}
            </label>
          ))}
        </div>
      </fieldset>
      <button className="btn" disabled={busy || !picked.length}>
        Save
      </button>
      <Problem>{error}</Problem>
    </form>
  );
}
