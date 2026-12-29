import { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router';
import { api, post } from '../api';
import Header from '../parts/Header';
import Problem from '../parts/Problem';
import { useAction } from '../parts/useAction';
import { useSession, zoneHere } from '../session';

/** Accepts a whole invite link or just its code. */
const codeFrom = (text) => text.trim().split('/').filter(Boolean).pop() ?? '';

export default function Home({ all }) {
  const { me, reload } = useSession();
  const navigate = useNavigate();
  const { busy, error, run } = useAction();
  const [starting, setStarting] = useState(false);

  if (!me.name) return <AskName />;
  if (me.teams.length === 1 && !all && !starting) return <Navigate to={`/team/${me.teams[0].id}`} replace />;

  const start = (event) => {
    event.preventDefault();
    const data = { ...Object.fromEntries(new FormData(event.target)), time_zone: zoneHere() };
    run(async () => {
      const team = await post('/api/teams/', data);
      await reload();
      navigate(`/team/${team.id}/manage`);
    });
  };

  return (
    <>
      <Header title={me.teams.length ? 'Your teams' : `Hi ${me.name}`} />
      <main className="in narrow">
        {me.teams.map((team) => (
          <Link key={team.id} className="card teamlink" to={`/team/${team.id}`}>
            <h3>{team.name}</h3>
            <span>{team.role === 'coach' ? 'Coach' : 'Family'}</span>
          </Link>
        ))}
        <section>
          <h2>Join a team</h2>
          <p>Open the invite link your coach sent, or paste it here.</p>
          <form
            className="form"
            onSubmit={(e) => {
              e.preventDefault();
              navigate(`/join/${encodeURIComponent(codeFrom(e.target.invite.value))}`);
            }}
          >
            <label>
              Invite link
              <input name="invite" required autoComplete="off" />
            </label>
            <button className="btn">Join</button>
          </form>
        </section>
        <section>
          <h2>Coaching a team?</h2>
          {starting ? (
            <form className="form" onSubmit={start}>
              <label>
                Team name
                <input name="name" required maxLength={80} />
              </label>
              <label>
                Your name, as families should see it
                <input name="coach_name" required maxLength={80} defaultValue={`Coach ${me.name}`} />
              </label>
              <label>
                Players on the field at a time
                <input name="players_on_field" type="number" min={1} max={11} defaultValue={4} required />
              </label>
              <Problem>{error}</Problem>
              <button className="btn" disabled={busy}>
                Start the team
              </button>
            </form>
          ) : (
            <button className="btn outline" onClick={() => setStarting(true)}>
              Start a team
            </button>
          )}
        </section>
      </main>
    </>
  );
}

export function AskName() {
  const { reload } = useSession();
  const { busy, error, run } = useAction();
  return (
    <>
      <Header title="Welcome" />
      <main className="in narrow">
        <form
          className="form"
          onSubmit={(e) => {
            e.preventDefault();
            const name = e.target.name.value;
            run(async () => {
              await api('PATCH', '/api/me/', { name });
              await reload();
            });
          }}
        >
          <label>
            Your first name
            <input name="name" required maxLength={40} autoComplete="given-name" autoFocus />
            <small>The team sees it if you sign up to bring a snack.</small>
          </label>
          <Problem>{error}</Problem>
          <button className="btn" disabled={busy}>
            Continue
          </button>
        </form>
      </main>
    </>
  );
}
