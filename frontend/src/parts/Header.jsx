import { Link, useLocation } from 'react-router';
import { useSession } from '../session';

export default function Header({ title, children }) {
  const { me } = useSession();
  const { pathname } = useLocation();
  return (
    <header>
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
  );
}
