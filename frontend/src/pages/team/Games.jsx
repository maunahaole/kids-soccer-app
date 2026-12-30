import { Link } from 'react-router';
import { post } from '../../api';
import { arriveBy, hours, longDay, over, shortDay, upcoming } from '../../dates';
import Attendance from '../../parts/Attendance';
import Children from '../../parts/Children';
import Place from '../../parts/Place';
import Problem from '../../parts/Problem';
import { useAction } from '../../parts/useAction';

export default function Games({ page, now, pick, onChange }) {
  const games = page.events.filter((e) => e.kind === 'game');
  // Today's game stays the one on top until the day is over, so nothing jumps while people are still at the field.
  const coming = games[upcoming(games, now.date)];
  // The game in yellow: the one tapped on the season strip, or the next one.
  const next = games.find((g) => g.id === pick?.id) ?? coming;
  const heading = next !== coming ? `Game ${games.indexOf(next) + 1} of ${games.length}` : next?.date === now.date ? 'Today’s game' : next && !over(next, now) ? 'Next game' : 'Last game';
  const toCome = games.filter((g) => !over(g, now));
  // Newest first: the game just played is the one people look back at.
  const done = games.filter((g) => over(g, now)).reverse();
  const card = (game) => (
    <article className="card" key={game.id} aria-label={shortDay(game.date)}>
      <h3>
        {shortDay(game.date)} <span className="dim">· Game {games.indexOf(game) + 1}</span>
      </h3>
      <p>
        <b>{hours(game)}</b>
        {game.arrive_minutes > 0 && <>, arrive by {arriveBy(game)}</>}
      </p>
      <p className="dim">
        <Place event={game} />
      </p>
      {/* On every card, the game in yellow too, so no card is missing it. Both answer the same question. */}
      <Attendance page={page} event={game} onChange={onChange} />
      <Snack page={page} now={now} game={game} onChange={onChange} readOnly={games.length > 1} />
    </article>
  );
  const needsChildren = page.me.role === 'family' && !page.me.children.length && page.players.length > 0;
  // A family's pick counts once a coach agrees to it, because anyone with the invite link can join and pick.
  const mine = page.players.filter((p) => page.me.children.includes(p.id)).map((p) => p.first_name);
  const waiting = page.me.role === 'family' && mine.length > 0 && page.me.confirmed === false;
  const toConfirm = (page.members ?? []).filter((m) => m.role === 'family' && m.children.length > 0 && m.confirmed === false);
  return (
    <>
      {next && (
        <div className="sun" aria-live="polite">
          <div className="in">
            <div>
              <p>{heading}</p>
              <h2>{longDay(next.date)}</h2>
              <Attendance page={page} event={next} onChange={onChange} />
            </div>
            <dl>
              {next.arrive_minutes > 0 && (
                <div>
                  <dt>Arrive by</dt>
                  <dd>{arriveBy(next)}</dd>
                </div>
              )}
              <div>
                <dt>Game time</dt>
                <dd>{hours(next)}</dd>
              </div>
              <div>
                <dt>Where</dt>
                <dd>
                  <Place event={next} />
                </dd>
              </div>
              {next.opponent && (
                <div>
                  <dt>Playing</dt>
                  <dd>{next.opponent}</dd>
                </div>
              )}
            </dl>
          </div>
        </div>
      )}
      <main className="in">
        {needsChildren && <Children page={page} onChange={onChange} />}
        {waiting && (
          <p className="notice" role="status">
            Waiting for your coach to confirm that you answer for {mine.join(' and ')}. After that you can say here who is coming.
          </p>
        )}
        {toConfirm.length > 0 && (
          <p className="notice" role="status">
            {toConfirm.map((m) => m.name).join(', ')} picked {toConfirm.length > 1 ? 'their players' : 'a player'} and can’t answer until you confirm it.{' '}
            <Link to={`/team/${page.team.id}/manage`}>Go to Manage</Link>
          </p>
        )}
        <section>
          <h2>Upcoming games</h2>
          <Calendar page={page} />
          {!toCome.length && <p>{games.length ? 'No games to come. The season is over.' : 'No games yet.'}</p>}
          <div className="grid">{toCome.map(card)}</div>
        </section>
        {games.length > 1 && <SnackSchedule page={page} now={now} games={games} onChange={onChange} />}
        {done.length > 0 && (
          <section className="finished">
            <h2>Completed games</h2>
            <div className="grid">{done.map(card)}</div>
          </section>
        )}
        {page.me.role === 'family' && page.me.children.length > 0 && (
          <section>
            <details key={page.me.children.join()}>
              <summary>Change which player is yours</summary>
              <Children page={page} onChange={onChange} />
            </details>
          </section>
        )}
      </main>
    </>
  );
}

// The whole season in one list, so a family can pick a date and a coach can see who has had a turn.
// Snacks go by date, like the server: a game's snack can still be changed on its day.
function SnackSchedule({ page, now, games, onChange }) {
  const toCome = games.filter((g) => !over(g, now.date));
  const open = toCome.filter((g) => !g.snack).length;
  return (
    <section>
      <h2>Snack schedule</h2>
      {toCome.length > 0 && (
        <p>{open ? `${open} ${open === 1 ? 'game still needs' : 'games still need'} a snack.` : 'Every game to come has a snack.'}</p>
      )}
      {/* Safari stops calling it a list once the bullets are styled away, so say it. */}
      <ul className="snacks" role="list">
        {games.map((game) => (
          <li key={game.id} className={over(game, now.date) ? 'past' : undefined}>
            <span>
              <b>{shortDay(game.date)}</b> <span className="dim">{hours(game)}</span>
            </span>
            <Snack page={page} now={now} game={game} onChange={onChange} inList />
          </li>
        ))}
      </ul>
    </section>
  );
}

// The grown-up's name with whose family they are, "Alex (Aria’s family)", so a parent is never taken for a player.
const bringer = (game) => {
  const kids = game.snack_for ?? [];
  if (!kids.length) return game.snack;
  const who = kids.length === 1 ? kids[0] : `${kids.slice(0, -1).join(', ')} and ${kids.at(-1)}`;
  return `${game.snack} (${who}’s family)`;
};

// With a schedule on the page the buttons live there only, so one game can't be answered from two places at once.
function Snack({ page, now, game, onChange, inList, readOnly }) {
  const { busy, error, run } = useAction();
  const past = over(game, now.date);
  const set = (bringing) =>
    run(async () => onChange(await post(`/api/teams/${page.team.id}/snack/`, { event: game.id, bringing })));
  const mayGiveBack = !readOnly && game.snack && !past && (game.snack_is_mine || page.me.role === 'coach');
  const day = shortDay(game.date);
  const nobody = past ? 'Nobody' : <i>Open</i>;
  return (
    <div className="snack">
      <span>
        {!inList && <b>Snack: </b>}
        {game.snack_is_mine ? (inList ? 'You' : 'you’re bringing it') : game.snack ? bringer(game) : inList ? nobody : past ? 'nobody' : 'open'}
      </span>
      {!readOnly && !game.snack && !past && (
        <button className="small" disabled={busy} onClick={() => set(true)} aria-label={`I’ll bring it, ${day}`}>
          I’ll bring it
        </button>
      )}
      {mayGiveBack && (
        <button className="plain" disabled={busy} onClick={() => set(false)} aria-label={`${game.snack_is_mine ? 'I can’t' : 'Clear'}, ${day}`}>
          {game.snack_is_mine ? 'I can’t' : 'Clear'}
        </button>
      )}
      <Problem>{error}</Problem>
    </div>
  );
}

function Calendar({ page }) {
  const feed = `webcal://${location.host}${page.team.calendar_path}`;
  return (
    <div className="add-calendar">
      <h3>Add to your calendar</h3>
      <p>Every game and practice shows up in your own calendar, and changes follow by themselves. Google can take up to a day to show a change.</p>
      <div className="buttons">
        <a className="btn" href={`https://calendar.google.com/calendar/r?cid=${encodeURIComponent(feed)}`} target="_blank" rel="noreferrer">
          Google Calendar
        </a>
        <a className="btn outline" href={feed}>
          iPhone or Apple Calendar
        </a>
      </div>
    </div>
  );
}
