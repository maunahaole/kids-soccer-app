import { useEffect, useRef } from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router';
import { post } from '../api';
import Header from '../parts/Header';
import Problem from '../parts/Problem';
import { useAction } from '../parts/useAction';
import { useSession } from '../session';
import { AskName } from './Home';

/** The invite link. Signs people in first if needed, then adds them to the team. */
export default function Join({ ready, problem }) {
  const { code } = useParams();
  const { me, reload } = useSession();
  const navigate = useNavigate();
  const { error, run } = useAction();
  const asked = useRef(false);
  const named = Boolean(me?.name);

  useEffect(() => {
    if (!ready || !named || asked.current) return;
    asked.current = true;
    run(async () => {
      const team = await post('/api/join/', { code }).catch((e) => {
        throw e.status === 404 ? new Error('This invite link doesn’t work anymore. Please ask your coach for a new one.') : e;
      });
      navigate(`/team/${team.id}`, { replace: true });
      await reload();
    });
  }, [ready, named, code, run, reload, navigate]);

  if (ready && !me) return <Navigate to={`/sign-in?next=${encodeURIComponent(`/join/${code}`)}`} replace />;
  if (ready && !named) return <AskName />;
  return (
    <>
      <Header title="Join your team" />
      <main className="in narrow">
        {error ? (
          <>
            <Problem>{error}</Problem>
            <Link to="/">Go to your teams</Link>
          </>
        ) : problem ? (
          <>
            <Problem>{problem.message}</Problem>
            <button className="btn" onClick={reload}>
              Try again
            </button>
          </>
        ) : (
          <p role="status">Joining…</p>
        )}
      </main>
    </>
  );
}
