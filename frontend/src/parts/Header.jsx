import { Link, useLocation } from 'react-router';
import { useSession } from '../session';

const APP = 'Team App';

/** The top of every page. It also names the browser tab: `tab`, then the title, then the app. */
export default function Header({ title, tab, children }) {
  const { me } = useSession();
  const { pathname } = useLocation();
  return (
    <>
    <header>
      <title>{[tab, title, APP].filter((part, i, all) => part && all.indexOf(part) === i).join(' · ')}</title>
      <div className="in">
        <div className="bar">
          <h1>{title}</h1>
          {me ? (
            <nav className="corner" aria-label="Account">
              {(me.teams.length > 1 || pathname === '/account') && <Link to="/">{me.teams.length === 1 ? 'Team' : 'Teams'}</Link>}
              {pathname !== '/account' && <Link to="/account">Account</Link>}
            </nav>
          ) : (
            pathname !== '/sign-in' && (
              <Link className="corner" to="/sign-in">
                Sign in
              </Link>
            )
          )}
        </div>
        {children}
      </div>
    </header>
    {me?.demo && (
      <p className="demo" role="note">
        <b>This is a demo.</b> The team and everything you change are deleted after a day. Don’t enter real children’s details.
      </p>
    )}
    </>
  );
}
