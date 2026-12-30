import { Link } from 'react-router';
import { post } from '../../api';
import { arriveBy, hours, longDay, shortDay, upcoming } from '../../dates';
import Attendance from '../../parts/Attendance';
import Children from '../../parts/Children';
import Place from '../../parts/Place';
import Problem from '../../parts/Problem';
import { useAction } from '../../parts/useAction';

export default function Games({ page, pick, onChange }) {
  const games = page.events.filter((e) => e.kind === 'game');
  const coming = games[upcoming(games, page.today)];
  // The game in yellow: the one tapped on the season strip, or the next one.
  const next = games.find((g) => g.id === pick?.id) ?? coming;
  const heading = next !== coming ? `Game ${games.indexOf(next) + 1} of ${games.length}` : next?.date >= page.today ? 'Next game' : 'Last game';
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
          <h2>All games</h2>
          <Calendar page={page} />
          {!games.length && <p>No games yet.</p>}
          <div className="grid">
            {games.map((game) => (
              <article className="card" key={game.id} aria-label={shortDay(game.date)}>
                <h3>{shortDay(game.date)}</h3>
                <p>
                  <b>{hours(game)}</b>
                  {game.arrive_minutes > 0 && <>, arrive by {arriveBy(game)}</>}
                </p>
                <p className="dim">
                  <Place event={game} />
                </p>
                {game !== next && <Attendance page={page} event={game} onChange={onChange} />}
                <Snack page={page} game={game} onChange={onChange} readOnly={games.length > 1} />
              </article>
            ))}
          </div>
        </section>
        {games.length > 1 && <SnackSchedule page={page} games={games} onChange={onChange} />}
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
function SnackSchedule({ page, games, onChange }) {
  const toCome = games.filter((g) => g.date >= page.today);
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
          <li key={game.id} className={game.date < page.today ? 'past' : undefined}>
            <span>
              <b>{shortDay(game.date)}</b> <span className="dim">{hours(game)}</span>
            </span>
            <Snack page={page} game={game} onChange={onChange} inList />
          </li>
        ))}
      </ul>
    </section>
  );
}

// With a schedule on the page the buttons live there only, so one game can't be answered from two places at once.
function Snack({ page, game, onChange, inList, readOnly }) {
  const { busy, error, run } = useAction();
  const over = game.date < page.today;
  const set = (bringing) =>
    run(async () => onChange(await post(`/api/teams/${page.team.id}/snack/`, { event: game.id, bringing })));
  const mayGiveBack = !readOnly && game.snack && !over && (game.snack_is_mine || page.me.role === 'coach');
  const day = shortDay(game.date);
  const nobody = over ? 'Nobody' : <i>Open</i>;
  return (
    <div className="snack">
      <span>
        {!inList && <b>Snack: </b>}
        {game.snack_is_mine ? (inList ? 'You' : 'you’re bringing it') : game.snack || (inList ? nobody : over ? 'nobody' : 'open')}
      </span>
      {!readOnly && !game.snack && !over && (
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
