import { useState } from 'react';
import { Link } from 'react-router';
import { api, post, saved } from '../api';
import Header from '../parts/Header';
import Problem from '../parts/Problem';
import { useAction } from '../parts/useAction';
import { useSession } from '../session';

export default function Account() {
  const { me, reload, signOut } = useSession();
  const { busy, error, run } = useAction();
  const [name, setName] = useState(me.name);
  const [sure, setSure] = useState(false);

  return (
    <>
      <Header title="Your account" />
      <main className="in narrow">
        <form
          className="form"
          onSubmit={(e) => {
            e.preventDefault();
            run(async () => {
              await api('PATCH', '/api/me/', { name });
              await reload();
            });
          }}
        >
          <p>{me.demo ? 'You’re using a demo account. It is deleted after a day.' : `Signed in as ${me.email}`}</p>
          <label>
            Your first name
            <input value={name} onChange={(e) => setName(e.target.value)} required maxLength={40} />
          </label>
          <button className="btn" disabled={busy || name === me.name}>
            Save name
          </button>
        </form>
        <section>
          <h2>Your teams</h2>
          <ul className="rows">
            {me.teams.map((team) => (
              <li key={team.id}>
                <Link to={`/team/${team.id}`}>{team.name}</Link>
                <button
                  className="plain"
                  disabled={busy}
                  onClick={() =>
                    run(async () => {
                      await post(`/api/teams/${team.id}/leave/`);
                      saved.remove(`/api/teams/${team.id}/page/`);
                      await reload();
                    })
                  }
                >
                  Leave
                </button>
              </li>
            ))}
          </ul>
          <Link className="btn outline" to="/teams">
            Join or start another team
          </Link>
        </section>
        <Problem>{error}</Problem>
        <section>
          <button className="btn" disabled={busy} onClick={() => run(signOut)}>
            Sign out
          </button>
        </section>
        <section>
          <h2>Delete your account</h2>
          <p>This removes your name, email and answers about who your children are. It can’t be undone.</p>
          <p>
            <Link to="/privacy">What this app stores, and who sees it</Link>
          </p>
          {sure ? (
            <button
              className="btn danger"
              disabled={busy}
              onClick={() =>
                run(async () => {
                  await api('DELETE', '/api/me/');
                  saved.clear();
                  await reload();
                })
              }
            >
              Yes, delete my account
            </button>
          ) : (
            <button className="plain" onClick={() => setSure(true)}>
              Delete my account
            </button>
          )}
        </section>
      </main>
    </>
  );
}
