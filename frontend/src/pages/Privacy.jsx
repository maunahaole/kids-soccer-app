import { Link } from 'react-router';
import Header from '../parts/Header';
import { useSession } from '../session';

// Set when the site is built. Without it the page names nobody, rather than a made-up address.
const CONTACT = import.meta.env.VITE_CONTACT;

/** What the app keeps, who sees it and how to remove it. Anyone can read this, signed in or not. */
export default function Privacy() {
  const { me } = useSession();
  return (
    <>
      <Header title="Privacy" />
      <main className="in narrow privacy">
        <p>
          This is a personal project, not a company’s product. It is free, shows no ads, and nothing in it is sold or shared for advertising. Please
          only use it for a real team if its coach has decided to trust it.
        </p>
        <section>
          <h2>What is stored</h2>
          <ul>
            <li>Players’ first names only. No last names, birthdays, photos or addresses of children.</li>
            <li>Whether each player is coming to a game or practice, and who played each quarter.</li>
            <li>For each adult: an email address, a first name, a password that is stored scrambled, and which players they said are theirs.</li>
            <li>If you sign in with Google, the link to that Google account. The app never sees your Google password.</li>
            <li>The schedule: dates, times and places of games and practices, and who brings the snack.</li>
            <li>Practice plans and drills a coach wrote.</li>
          </ul>
          <p>
            Your device also keeps the last copy of each page, so the app can open without a connection. It is removed when you sign out or
            someone else signs in.
          </p>
        </section>
        <section>
          <h2>Who can see it</h2>
          <ul>
            <li>People who joined a team with its invite link see the players’ first names, the schedule, and who is coming.</li>
            <li>Coaches also see the name and email address of each adult on their team, and which players each adult picked.</li>
            <li>Families never see other adults’ email addresses, or details meant for coaches, such as the opponent.</li>
            <li>
              Anyone who has a team’s calendar link can see its times and places. A coach can replace both links at any time, and they are
              replaced when a coach removes someone.
            </li>
            <li>The person who runs this site can see what is stored in order to keep it working.</li>
          </ul>
          <p>
            Files a coach reads in with Ollama stay on the coach’s own computer. If a coach uses a paid writing service for a drill card, only
            the drill idea and the number of players are sent. Players’ names never are.
          </p>
        </section>
        <section>
          <h2>How to delete it</h2>
          <ul>
            <li>
              <b>Your account:</b> {me ? <Link to="/account">Account</Link> : 'Account'}, then “Delete my account”. This removes your name, email
              and which players you picked.
            </li>
            <li>
              <b>A team:</b> a coach opens Manage, then “Delete team”. This removes its players, schedule, answers and plans for everyone.
            </li>
            <li>
              <b>One player or adult:</b> a coach can remove them in Manage.
            </li>
            <li>
              <b>The demo:</b> a demo team and its account stop working after a day, and are deleted the next time anyone opens the app. Don’t put real children’s details in it.
            </li>
          </ul>
        </section>
        {CONTACT && (
          <section>
            <h2>Questions</h2>
            <p>
              Write to <a href={CONTACT.includes('@') ? `mailto:${CONTACT}` : CONTACT}>{CONTACT}</a>.
            </p>
          </section>
        )}
        <p>
          <Link to={me ? '/' : '/sign-in'}>{me ? 'Back to your teams' : 'Back to sign in'}</Link>
        </p>
      </main>
    </>
  );
}
