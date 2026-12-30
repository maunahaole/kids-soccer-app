import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { nowIn, upcoming } from '../dates';
import DayPicker from '../parts/DayPicker';
import { planOf, plansOf, withOwn } from '../periods';
import Header from '../parts/Header';
import Install from '../parts/Install';
import Problem from '../parts/Problem';
import { useSession } from '../session';
import { useSaved } from '../useSaved';
import Games from './team/Games';
import Learn from './team/Learn';
import Manage from './team/Manage';
import PlayingTime from './team/PlayingTime';
import Practices from './team/Practices';

const TABS = [
  ['games', 'Games', Games],
  ['practices', 'Practices', Practices],
  ['playing-time', 'Playing time', PlayingTime],
  ['learn', 'Skills', Learn],
  ['manage', 'Manage', Manage],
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
  const { data: library } = useSaved('/api/library/');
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
  const plans = useMemo(() => (page && library ? plansOf(page, withOwn(library, page)) : []), [page, library]);

  // Taken off the team: the list of teams needs a fresh look too.
  const gone = error?.status === 404 || error?.status === 401 || error?.status === 403;
  const refresh = session.reload;
  useEffect(() => {
    if (gone) refresh();
  }, [gone, refresh]);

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

  const coach = page.me.role === 'coach';
  const tabs = TABS.filter(([key]) => coach || key !== 'manage');
  const [key, label, Page] = tabs.find(([k]) => k === tab) ?? tabs[0];
  // The strip marks the day the page below is showing. Skills and Manage show no single day.
  const kind = SHOWS[key];
  const days = page.events.filter((e) => e.kind === kind);
  const chosen = noDay ? undefined : (days.find((e) => e.id === pick?.id) ?? days[upcoming(days, now.date)]);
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
      <Page key={key} page={page} now={now} pick={pick} onNoDay={setNoDay} onChange={set} reload={reload} />
    </>
  );
}
