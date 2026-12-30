import { useState } from 'react';
import { post } from '../../api';
import { hours, longDay, over, shortDay, upcoming } from '../../dates';
import Problem from '../../parts/Problem';
import { useAction } from '../../parts/useAction';

export default function PlayingTime({ page, now, pick, onChange }) {
  const games = page.events.filter((e) => e.kind === 'game');
  // Today's game stays on screen until the day is over, so a coach ticking quarters after the end time isn't moved to next week's.
  const next = upcoming(games, now.date);
  const found = games.findIndex((g) => g.id === pick?.id);
  const at = found < 0 ? next : found;
  const name = (id) => page.players.find((p) => p.id === id)?.first_name;
  const names = (ids) => ids.map(name).join(', ');

  if (!games.length || !page.players.length)
    return (
      <main className="in narrow">
        <p>The playing time plan appears here once the team has players and games.</p>
      </main>
    );

  const game = games[at];
  const plan = page.rotation.games.find((g) => g.event === game.id);
  const most = Math.max(...page.rotation.totals.map((t) => t.quarters), 1);
  return (
    <>
      <div className="sun" aria-live="polite">
        <div className="in">
          <div>
            <p>{at === next && !over(game, now) ? 'Next game' : `Game ${at + 1} of ${games.length}`}</p>
            <h2>{longDay(game.date)}</h2>
          </div>
          <dl>
            <div>
              <dt>Game time</dt>
              <dd>{hours(game)}</dd>
            </div>
            <div>
              <dt>{plan.out.length ? 'Not coming' : 'Playing'}</dt>
              <dd>{plan.out.length ? names(plan.out) : `All ${page.players.length} players`}</dd>
            </div>
          </dl>
        </div>
      </div>
      <main className="in">
        <section>
          <h2>Who plays each quarter</h2>
          <p className="dim">
            {page.team.players_on_field} play at a time, and everyone takes turns resting. Tap a game above to see its quarters. Lineups can still change on game day.
          </p>
          <Quarters key={game.id} game={game} plan={plan} coach={page.me.role === 'coach'} name={name} onChange={onChange} />
        </section>
        <section>
          <h2>Season totals</h2>
          <p className="dim">
            Planned quarters for all {games.length} games. They can’t always divide evenly, so some players end up one ahead. A missed game isn’t made up
            later.
          </p>
          <div className="kids">
            {page.rotation.totals.map((t) => {
              const missed = page.rotation.games.filter((g) => g.out.includes(t.player));
              return (
                <div className="k" key={t.player}>
                  <b>{name(t.player)}</b>
                  <div>
                    <i style={{ width: `${(t.quarters / most) * 100}%` }} />
                  </div>
                  <span>
                    <b>{t.quarters} quarters</b>
                    <em>
                      {t.games} games, {t.starts} starts
                      {missed.length > 0 && `. Missing ${missed.map((g) => shortDay(games.find((x) => x.id === g.event).date)).join('; ')}`}
                    </em>
                  </span>
                </div>
              );
            })}
          </div>
        </section>
      </main>
    </>
  );
}

/** The four lineups. A coach swaps two players by tapping one who plays and one who rests, and marks quarters as played. */
function Quarters({ game, plan, coach, name, onChange }) {
  const [pick, setPick] = useState(null); // {number, id}
  const { busy, error, run } = useAction();
  const save = (number, playing, done) =>
    run(async () => onChange(await post(`/api/events/${game.id}/quarter/`, { number, playing, done })));

  const tap = (q, id) => {
    if (!pick || pick.number !== q.number) return setPick({ number: q.number, id });
    setPick(null);
    const isOn = q.on.includes(id);
    if (q.on.includes(pick.id) === isOn) return pick.id === id ? undefined : setPick({ number: q.number, id });
    const [off, on] = isOn ? [id, pick.id] : [pick.id, id];
    return save(q.number, q.on.map((p) => (p === off ? on : p)), q.done);
  };
  const player = (q, id) =>
    coach ? (
      <button key={id} disabled={busy} aria-pressed={pick?.number === q.number && pick.id === id} onClick={() => tap(q, id)}>
        {name(id)}
      </button>
    ) : (
      <span key={id}>{name(id)}</span>
    );
  return (
    <>
      {coach && (
        <p>
          To swap two players, tap one who plays and one who rests. The rest of the season adjusts. A quarter you set is kept until someone in it
          can’t come or the team changes size. Then that quarter is planned again.
        </p>
      )}
      <div className="qs">
        {plan.quarters.map((q) => (
          <section className="q" key={q.number} aria-label={`Quarter ${q.number}`}>
            <div>
              <h3>Quarter {q.number}</h3>
              <div className="names">{q.on.map((id) => player(q, id))}</div>
            </div>
            <div className="resting">
              <small>{q.rest.length ? 'Resting' : 'Nobody rests'}</small>
              <div className="names">{q.rest.map((id) => player(q, id))}</div>
              {coach && q.on.length > 0 && (
                <label className="done">
                  <input type="checkbox" checked={q.done} disabled={busy} onChange={() => save(q.number, q.on, !q.done)} /> Played
                </label>
              )}
            </div>
          </section>
        ))}
      </div>
      <Problem>{error}</Problem>
      {coach && plan.quarters.some((q) => q.saved) && (
        <button className="btn outline" disabled={busy} onClick={() => run(async () => onChange(await post(`/api/events/${game.id}/replan/`)))}>
          Plan this game again
        </button>
      )}
    </>
  );
}
