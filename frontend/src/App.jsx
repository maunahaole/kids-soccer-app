import { lazy, Suspense, useEffect, useMemo } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router';
import { auth, onRefused, saved } from './api';
import Account from './pages/Account';
import Home from './pages/Home';
import Join from './pages/Join';
import Privacy from './pages/Privacy';
import SignIn from './pages/SignIn';
import { Session } from './session';
import { useSaved } from './useSaved';

// A page that won't load usually means the site was updated while this tab was open, and the old file is gone.
// Reload once to get the new site. If that didn't help, let the screen in main.jsx say so.
const RELOADED = 'reloaded';
const page = (load) =>
  lazy(async () => {
    try {
      const module = await load();
      sessionStorage.removeItem(RELOADED);
      return module;
    } catch (error) {
      if (sessionStorage.getItem(RELOADED)) throw error;
      sessionStorage.setItem(RELOADED, '1');
      location.reload();
      return new Promise(() => {}); // Keep showing "Loading" until the reload happens.
    }
  });

const Team = page(() => import('./pages/Team'));
const Library = page(() => import('./pages/Library'));

// Saved copies belong to whoever is signed in. A fresh answer about someone else, or nobody, throws them away.
const keep = (start) => saved.keepFor(start.me?.email ?? '');

export default function App() {
  const { data, stale, error, reload } = useSaved('/api/start/', keep);
  const { pathname, search } = useLocation();

  // Any request that is refused may mean the session ended. Ask again who is signed in, so the guard below can act.
  useEffect(() => onRefused(reload), [reload]);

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

  // Only the pages that need no account may be listed by search engines.
  const open = pathname === '/library' || pathname === '/privacy' || (pathname === '/sign-in' && !search);
  const robots = open ? null : <meta name="robots" content="noindex" />;

  if (!data)
    return (
      <main className="wait">
        {robots}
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

  // After signing in, go back to the page that was asked for.
  const here = pathname + search;
  const signIn = here === '/' ? '/sign-in' : `/sign-in?next=${encodeURIComponent(here)}`;
  const only = (page) => (session.me ? page : <Navigate to={signIn} replace />);
  return (
    <Session value={session}>
      {robots}
      <Suspense fallback={<main className="wait">Loading…</main>}>
        <Routes>
          <Route path="/" element={only(<Home />)} />
          <Route path="/teams" element={only(<Home all />)} />
          <Route path="/sign-in" element={<SignIn />} />
          <Route path="/join/:code" element={<Join ready={!stale} problem={stale ? error : null} />} />
          <Route path="/account" element={only(<Account />)} />
          <Route path="/team/:id/:tab?" element={only(<Team />)} />
          <Route path="/library" element={<Library />} />
          <Route path="/privacy" element={<Privacy />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
    </Session>
  );
}
