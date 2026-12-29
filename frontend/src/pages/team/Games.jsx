import { post } from '../../api';
import { arriveBy, hours, longDay, shortDay, upcoming } from '../../dates';
import Attendance from '../../parts/Attendance';
import Children from '../../parts/Children';
import Place from '../../parts/Place';
import Problem from '../../parts/Problem';
import { useAction } from '../../parts/useAction';

export default function Games({ page, onChange }) {
  const games = page.events.filter((e) => e.kind === 'game');
  const next = games[upcoming(games, page.today)];
  const soon = next && next.date >= page.today;
  const needsChildren = page.me.role === 'family' && !page.me.children.length && page.players.length > 0;
  return (
    <>
      {next && (
        <div className="sun">
          <div className="in">
            <div>
              <p>{soon ? 'Next game' : 'Last game'}</p>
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
        <section>
          <h2>All games</h2>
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
                <Snack page={page} game={game} onChange={onChange} />
              </article>
            ))}
          </div>
        </section>
        <Calendar page={page} />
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

function Snack({ page, game, onChange }) {
  const { busy, error, run } = useAction();
  const over = game.date < page.today;
  const set = (bringing) =>
    run(async () => onChange(await post(`/api/teams/${page.team.id}/snack/`, { event: game.id, bringing })));
  const mayGiveBack = game.snack && !over && (game.snack_is_mine || page.me.role === 'coach');
  return (
    <div className="snack">
      <span>
        <b>Snack:</b> {game.snack_is_mine ? 'you’re bringing it' : game.snack || 'open'}
      </span>
      {!game.snack && !over && (
        <button className="small" disabled={busy} onClick={() => set(true)}>
          I’ll bring it
        </button>
      )}
      {mayGiveBack && (
        <button className="plain" disabled={busy} onClick={() => set(false)}>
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
    <section>
      <h2>Add to your calendar</h2>
      <p>Every game and practice shows up in your own calendar, and changes follow by themselves. Google can take up to a day to show a change.</p>
      <div className="buttons">
        <a className="btn" href={`https://calendar.google.com/calendar/r?cid=${encodeURIComponent(feed)}`} target="_blank" rel="noreferrer">
          Google Calendar
        </a>
        <a className="btn outline" href={feed}>
          iPhone or Apple Calendar
        </a>
      </div>
    </section>
  );
}
