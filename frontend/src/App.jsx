import { lazy, Suspense, useMemo } from 'react';
import { Navigate, Route, Routes } from 'react-router';
import { auth, saved } from './api';
import Account from './pages/Account';
import Home from './pages/Home';
import Join from './pages/Join';
import SignIn from './pages/SignIn';
import { Session } from './session';
import { useSaved } from './useSaved';

const Team = lazy(() => import('./pages/Team'));
const Library = lazy(() => import('./pages/Library'));

export default function App() {
  const { data, stale, error, reload } = useSaved('/api/start/');

  const session = useMemo(
    () => ({
      ...data,
      reload,
      async signOut() {
        // allauth answers 401 to say "you are now signed out".
        await auth('DELETE', 'session').catch((e) => {
          if (e.status !== 401) throw e;
        });
        saved.clear();
        await reload();
      },
    }),
    [data, reload],
  );

  if (!data)
    return (
      <main className="wait">
        <img src="/icons/icon.svg" alt="" width="96" height="96" />
        {error ? (
          <>
            <p role="alert">{error.message}</p>
            <button className="btn" onClick={reload}>
              Try again
            </button>
          </>
        ) : (
          <p role="status">Getting the app ready. The first open can take about a minute.</p>
        )}
      </main>
    );

  const only = (page) => (session.me ? page : <Navigate to="/sign-in" replace />);
  return (
    <Session value={session}>
      <Suspense fallback={<main className="wait">Loading…</main>}>
        <Routes>
          <Route path="/" element={only(<Home />)} />
          <Route path="/teams" element={only(<Home all />)} />
          <Route path="/sign-in" element={<SignIn />} />
          <Route path="/join/:code" element={<Join ready={!stale} />} />
          <Route path="/account" element={only(<Account />)} />
          <Route path="/team/:id/:tab?" element={only(<Team />)} />
          <Route path="/library" element={<Library />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
    </Session>
  );
}
