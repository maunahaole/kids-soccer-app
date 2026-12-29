import { useEffect } from 'react';
import { Link, useParams } from 'react-router';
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

export default function Team() {
  const { id, tab = 'games' } = useParams();
  const { data: page, stale, error, set, reload } = useSaved(`/api/teams/${id}/page/`);
  const session = useSession();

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
            <Link key={k} to={`/team/${id}/${k}`} aria-current={k === key ? 'page' : undefined}>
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
      <Page key={key} page={page} onChange={set} reload={reload} />
    </>
  );
}
