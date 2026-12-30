import { Suspense, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { nowIn, shownDay } from '../dates';
import { page as lazyPage, soon } from '../lazyPage';
import DayPicker from '../parts/DayPicker';
import { planOf, plansOf, withOwn } from '../periods';
import Header from '../parts/Header';
import Install from '../parts/Install';
import Problem from '../parts/Problem';
import { useSession } from '../session';
import { isGone, useSaved } from '../useSaved';

// Each tab's code loads when it is opened, so Games doesn't wait for the drill pictures.
const LOAD = {
  games: () => import('./team/Games'),
  practices: () => import('./team/Practices'),
  'playing-time': () => import('./team/PlayingTime'),
  learn: () => import('./team/Learn'),
  manage: () => import('./team/Manage'),
};
const TABS = [
  ['games', 'Games', lazyPage(LOAD.games)],
  ['practices', 'Practices', lazyPage(LOAD.practices)],
  ['playing-time', 'Playing time', lazyPage(LOAD['playing-time'])],
  ['learn', 'Skills', lazyPage(LOAD.learn)],
  ['manage', 'Manage', lazyPage(LOAD.manage)],
];

// The kind of day each page shows one of.
const SHOWS = { games: 'game', practices: 'practice', 'playing-time': 'game' };

export default function Team() {
  const { id, tab = 'games' } = useParams();
  const { data: page, stale, error, set, reload } = useSaved(`/api/teams/${id}/page/`);
  const session = useSession();
  const navigate = useNavigate();
  // The day tapped on the season strip. A new object each tap, so a page can tell a second tap on the same day.
  const [pick, setPick] = useState(null);
  const [noDay, setNoDay] = useState(false); // the page below is showing something other than one day
  // Read once here for every tab. It changes only on a deploy, so coming back to the app doesn't read it again.
  const { data: basics, error: libraryError } = useSaved('/api/library/', undefined, { onReturn: false });
  // The team's clock, checked each minute and on coming back to the app, so a day turns to done by itself once it's over.
  const zone = page?.team.time_zone;
  const today = page?.today;
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const again = () => setTick((n) => n + 1);
    const timer = setInterval(again, 60_000);
    document.addEventListener('visibilitychange', again);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', again);
    };
  }, []);
  const now = useMemo(() => nowIn(zone, today), [zone, today, tick]);
  const library = useMemo(() => (page && basics ? withOwn(basics, page) : null), [page, basics]);
  const plans = useMemo(() => (page && library ? plansOf(page, library) : []), [page, library]);

  // Taken off the team: the list of teams needs a fresh look too.
  const gone = isGone(error);
  const refresh = session.reload;
  useEffect(() => {
    if (gone) refresh();
  }, [gone, refresh]);

  // Once the first tab is up, fetch the others' code too, so the service worker keeps it for the field.
  const shown = Boolean(page);
  const coach = page?.me.role === 'coach';
  useEffect(() => {
    if (shown) return soon(Object.entries(LOAD).flatMap(([key, load]) => (coach || key !== 'manage' ? [load] : [])));
  }, [shown, coach]);

  if (!page)
    return (
      <>
        <Header title="Your team" />
        <main className="in narrow">
          {error ? (
            <>
              <Problem>{gone ? 'You’re not on this team.' : error.message}</Problem>
              <Link to="/teams">Go to your teams</Link>
            </>
          ) : (
            <p role="status">Loading…</p>
          )}
        </main>
      </>
    );

  const tabs = TABS.filter(([key]) => coach || key !== 'manage');
  const [key, label, Page] = tabs.find(([k]) => k === tab) ?? tabs[0];
  // The strip marks the day the page below is showing. Skills and Manage show no single day.
  const kind = SHOWS[key];
  const days = page.events.filter((e) => e.kind === kind);
  // The same rule the page uses, so the strip and the page always mark one day.
  const chosen = noDay ? undefined : shownDay(days, pick, now).day;
  const open = (event) => {
    setPick({ id: event.id });
    const to = event.kind === 'practice' ? 'practices' : key === 'playing-time' ? key : 'games';
    if (to !== key) navigate(`/team/${id}/${to}`);
  };
  return (
    <>
      <Header title={page.team.name} tab={label}>
        {page.team.contact_email ? (
          <a className="mail" href={`mailto:${page.team.contact_email}?subject=${encodeURIComponent(page.team.name)}`}>
            Email {page.team.coach_name}
          </a>
        ) : (
          <p>{page.team.coach_name}</p>
        )}
        <nav className="tabs" aria-label="Team pages">
          {tabs.map(([k, label]) => (
            <Link key={k} to={`/team/${id}/${k}`} aria-current={k === key ? 'page' : undefined} onClick={() => setPick(null)}>
              {label}
            </Link>
          ))}
        </nav>
      </Header>
      {stale && (
        <p className={error ? 'stale' : 'stale checking'} role="status">
          {error ? 'You’re seeing your last saved copy.' : 'Checking for changes…'}
        </p>
      )}
      <Install />
      {page.events.length > 0 && (
        <DayPicker events={page.events} chosen={chosen} focus={kind} now={now} onPick={open} name={(e) => planOf(e, plans)?.skill} />
      )}
      <Suspense
        fallback={
          <main className="in">
            <p role="status">Loading…</p>
          </main>
        }
      >
        <Page
          key={key}
          page={page}
          now={now}
          pick={pick}
          onNoDay={setNoDay}
          onChange={set}
          reload={reload}
          library={library}
          libraryError={libraryError}
          plans={plans}
        />
      </Suspense>
    </>
  );
}
