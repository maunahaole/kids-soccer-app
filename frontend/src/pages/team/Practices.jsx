import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router';
import { api, post } from '../../api';
import { clock, dayNumber, hours, longDay, month, over, upcoming } from '../../dates';
import { BLANK, choiceOf, details, drillsOf, menu, planOf, plansOf, startsAt, withOwn } from '../../periods';
import Attendance from '../../parts/Attendance';
import Builder from '../../parts/Builder';
import Heart from '../../parts/Heart';
import Picture, { PictureParts } from '../../parts/Picture';
import Place from '../../parts/Place';
import Problem from '../../parts/Problem';
import Sure from '../../parts/Sure';
import { useAction } from '../../parts/useAction';
import { useSaved } from '../../useSaved';
import DrillMaker from './DrillMaker';

const VIEWS = { schedule: 'Schedule', plans: 'Plans', bank: 'Drill bank' };
const cap = (text) => text[0].toUpperCase() + text.slice(1);

export default function Practices({ page, now, pick, onNoDay, onChange, reload }) {
  const { data: basics, error } = useSaved('/api/library/');
  const library = useMemo(() => basics && withOwn(basics, page), [basics, page]);
  const practices = page.events.filter((e) => e.kind === 'practice');
  const next = upcoming(practices, now.date);
  const [view, setView] = useState('schedule');
  // A tap on the season strip opens that practice, whatever was showing.
  const [seen, setSeen] = useState(pick);
  const [planKey, setPlanKey] = useState(null); // the one open on the plans tab
  const [building, setBuilding] = useState(null); // the practice a coach is changing

  if (pick !== seen) {
    setSeen(pick);
    if (practices.some((p) => p.id === pick?.id)) {
      setView('schedule');
      if (pick.id !== building) setBuilding(null);
    }
  }

  // A new team has nothing scheduled, so it starts on the plans.
  const shown = view === 'schedule' && !practices.length ? 'plans' : view;
  // Plans and the drill bank show no one day, so the strip above marks none.
  const plain = shown !== 'schedule';
  useEffect(() => {
    onNoDay(plain);
    return () => onNoDay(false);
  }, [plain, onNoDay]);
  const views = (
    <div className="views">
      <div className="in" role="group" aria-label="Show">
        {Object.entries(VIEWS)
          .filter(([key]) => key !== 'schedule' || practices.length)
          .map(([key, name]) => (
            <button key={key} aria-pressed={shown === key} onClick={() => setView(key)}>
              {name}
            </button>
          ))}
      </div>
    </div>
  );
  const openPlan = (key) => {
    setPlanKey(key);
    setView('plans');
  };

  if (shown !== 'schedule')
    return (
      <>
        {views}
        <main className="in">
          {error && !library && <p role="alert">{error.message}</p>}
          {library && shown === 'plans' && (
            <Plans library={library} page={page} onChange={onChange} reload={reload} picked={planKey} onPick={setPlanKey} onNew={() => setView('bank')} scheduled={practices.length > 0} />
          )}
          {library && shown === 'bank' && <Bank library={library} page={page} onChange={onChange} reload={reload} onMade={openPlan} />}
        </main>
      </>
    );
  const found = practices.findIndex((p) => p.id === pick?.id);
  const at = found < 0 ? next : found;
  const practice = practices[at];
  const plans = library ? plansOf(page, library) : [];
  const planFor = (event) => planOf(event, plans);
  const plan = planFor(practice);
  const drills = drillsOf(practice, plan);
  const build = page.me.role === 'coach' ? () => setBuilding(practice.id) : undefined;

  return (
    <>
      {views}
      <div className="sun" aria-live="polite">
        <div className="in">
          <div>
            <p>
              {at === next && !over(practice, now) && 'Next: '}
              Practice {at + 1} · {longDay(practice.date)}
            </p>
            <h2>{plan?.skill ?? 'Practice'}</h2>
            <Attendance page={page} event={practice} onChange={onChange} />
          </div>
          <dl>
            <div>
              <dt>When and where</dt>
              <dd>
                {hours(practice)}, <Place event={practice} />
              </dd>
            </div>
            {page.team.what_to_bring && (
              <div>
                <dt>Bring</dt>
                <dd>
                  <span className="note">{page.team.what_to_bring}</span>
                </dd>
              </div>
            )}
            {plan?.tip && (
              <>
                <div>
                  <dt>Tip of the day</dt>
                  <dd>“{plan.tip}”</dd>
                </div>
                <div>
                  <dt>Ask on the way home</dt>
                  <dd>“{plan.question}”</dd>
                </div>
              </>
            )}
          </dl>
        </div>
      </div>
      <main className="in">
        {error && !library && <p role="alert">{error.message}</p>}
        {library && building === practice.id && (
          <Builder
            key={practice.id}
            title="Build this practice"
            library={library}
            favorites={page.me.favorites}
            start={practice.start}
            plans={plans}
            plan={plan}
            drills={drills ?? BLANK}
            onSave={async (made) => {
              const same = made.plan?.drills.join() === made.drills.join();
              await api('PATCH', `/api/events/${practice.id}/`, { ...choiceOf(made.plan), drills: same ? [] : made.drills });
              await reload();
            }}
            onDone={() => setBuilding(null)}
          />
        )}
        {library && building !== practice.id && drills && <Plan key={practice.id} page={page} onChange={onChange} plan={plan} library={library} practice={practice} onBuild={build} />}
        {library && building !== practice.id && !drills && (
          <section>
            <h2>What happens at practice</h2>
            {build ? (
              <button className="btn" onClick={build}>
                Pick the drills
              </button>
            ) : (
              <p>The coach hasn’t picked the drills yet.</p>
            )}
          </section>
        )}
        {library && !building && <Season practices={practices} at={at} library={library} planFor={planFor} />}
      </main>
    </>
  );
}

/** Every drill. A coach drags them into a new plan, and everyone can read how they work. */
function Bank({ library, page, onChange, reload, onMade }) {
  const [round, setRound] = useState(0); // a new number clears the plan
  const [only, setOnly] = useState(null); // just these: a drill stays in view when you empty its heart, so you can undo it
  const favorites = page.me.favorites ?? [];
  const shown = menu(library).filter((d) => !only || only.includes(d.key));
  const coach = page.me.role === 'coach';
  const [making, setMaking] = useState(null); // { drill } while a coach makes one, or changes that one
  const [said, setSaid] = useState('');
  const { busy, error, run } = useAction();
  const make = (drill) => {
    setSaid('');
    setMaking({ drill });
    scrollTo(0, 0);
  };
  const forget = (drill) =>
    run(async () => {
      await api('DELETE', `/api/drills/${drill.id}/`);
      await reload();
    });
  return (
    <>
      {making && (
        <DrillMaker
          page={page}
          drill={making.drill}
          onSaved={async (drill) => {
            await reload();
            setMaking(null);
            setSaid(`${drill.name} is in the drill bank. Drag it into a period to use it.`);
            scrollTo(0, 0);
          }}
          onCancel={() => setMaking(null)}
        />
      )}
      {coach && !making && (
        <div className="buttons newdrill">
          <button className="btn" onClick={() => make()}>
            + New drill
          </button>
          <p role="status">{said}</p>
        </div>
      )}
      <div hidden={Boolean(making)}>
        {coach && (
          <Builder
            key={round}
            title="Drill bank"
            name="Custom plan"
            library={library}
            favorites={page.me.favorites}
            drills={BLANK}
            cancel="Start over"
            onSave={async ({ name, drills }) => {
              const made = await post('/api/plans/', { team: page.team.id, plan: null, name, drills });
              await reload();
              onMade(`team-${made.id}`);
            }}
            onDone={() => setRound(round + 1)}
          />
        )}
        <section>
          {!coach && <PictureParts />}
          <h2>{coach ? 'How each drill works' : 'Drill bank'}</h2>
          <p className="dim">Press Play on a picture to watch it move. Tap a heart to keep a drill in your favorites.</p>
          <Problem>{error}</Problem>
          <div className="pills" role="group" aria-label="Which drills">
            <button aria-pressed={!only} onClick={() => setOnly(null)}>
              All drills
            </button>
            <button aria-pressed={Boolean(only)} onClick={() => setOnly(favorites)}>
              My favorites ({favorites.length})
            </button>
          </div>
          {only && !shown.length && <p>No favorites yet. Tap the heart next to a drill’s name to add it here.</p>}
          <div className="grid">
            {shown.map((d) => (
              <DrillCard key={d.key} page={page} onChange={onChange} game={details(d.key, library)}>
                {coach && d.own && (
                  <div className="buttons">
                    <button className="plain" aria-label={`Change ${d.name}`} onClick={() => make(d.own)}>
                      Change
                    </button>
                    <Sure label="Delete" warning="Delete this drill? Its periods in your plans and practices will be empty." busy={busy} onYes={() => forget(d.own)} />
                  </div>
                )}
              </DrillCard>
            ))}
          </div>
        </section>
      </div>
    </>
  );
}

/** Every plan. A coach can change any of them for the team. */
function Plans({ library, page, onChange, reload, picked, onPick, onNew, scheduled }) {
  const coach = page.me.role === 'coach';
  const plans = plansOf(page, library);
  const [building, setBuilding] = useState(false);
  const { busy, error, run } = useAction();
  const plan = plans.find((p) => p.key === picked) ?? plans[0];
  if (!plan) return null;

  const save = async ({ name = '', drills }) => {
    if (plan.own) await api('PATCH', `/api/plans/${plan.own.id}/`, { name, drills });
    else await post('/api/plans/', { team: page.team.id, plan: plan.id, name, drills });
    await reload();
  };
  const forget = () =>
    run(async () => {
      await api('DELETE', `/api/plans/${plan.own.id}/`);
      await reload();
    });

  return (
    <>
      <section>
        <h2>Practice plans</h2>
        <p>
          Pick a plan to see its drills.{' '}
          {coach && !scheduled && (
            <>
              To put the weekly ones on your schedule, go to <Link to={`/team/${page.team.id}/manage`}>Manage</Link> and press <b>Add the weekly practices</b>.
            </>
          )}
        </p>
        <div className="pills" role="group" aria-label="Pick a plan">
          {plans.map((p) => (
            <button
              key={p.key}
              aria-pressed={p === plan}
              onClick={() => {
                onPick(p.key);
                setBuilding(false);
              }}
            >
              {p.title}
            </button>
          ))}
          {coach && (
            <button className="add" onClick={onNew}>
              + Custom plan
            </button>
          )}
        </div>
        <Problem>{error}</Problem>
      </section>
      {building ? (
        <Builder
          key={plan.key}
          title={`Change ${plan.skill}`}
          name={plan.custom ? plan.skill : undefined}
          library={library}
          favorites={page.me.favorites}
          drills={plan.drills}
          onSave={save}
          onDone={() => setBuilding(false)}
        />
      ) : (
        <Plan key={plan.key} page={page} onChange={onChange} plan={plan} library={library} onBuild={coach ? () => setBuilding(true) : undefined}>
          {coach && plan.custom && (
            <Sure label="Delete this plan" warning="Delete it? Practices that use it will need new drills." busy={busy} onYes={forget} />
          )}
          {coach && !plan.custom && plan.own && (
            <Sure label="Go back to the original" warning="Undo your changes to this plan?" busy={busy} onYes={forget} />
          )}
        </Plan>
      )}
    </>
  );
}

/** One practice, period by period. Without a practice it shows the plan with minutes instead of times. */
function Plan({ page, onChange, plan, library, practice, onBuild, children }) {
  const drills = practice ? drillsOf(practice, plan) : plan.drills;
  const when = (n) => {
    if (!practice) return `Period ${n}`;
    return `Period ${n}, ${n ? clock(practice.start, startsAt(n)) : `before ${clock(practice.start)}`}`;
  };
  const card = (n) => {
    const key = drills[n];
    const game = details(key, library, plan);
    const more = key === 'match' && n > 1 && drills[n - 1] === key ? ' The teams switch sides for the second half.' : '';
    return game && <DrillCard key={n} page={page} onChange={onChange} game={game} top={when(n)} more={more} />;
  };
  return (
    <section>
      <PictureParts />
      <h2>What happens at practice</h2>
      <p className="dim">Skills are taught through drills of about 10 minutes, with water breaks in between. Press Play on a picture to watch it move.</p>
      {onBuild && (
        <div className="buttons">
          <button className="btn outline" onClick={onBuild}>
            Change the drills
          </button>
          {children}
        </div>
      )}
      <h3 className="part">Before practice</h3>
      <div className="grid">
        <article className="card drillcard">
          <Picture name="field" label="Field setup" top="First" />
          <h3>Field setup</h3>
          <p>The field goes up first and stays up all practice. Every drill happens inside it.</p>
          <ul>
            <li>30 steps long and 20 steps wide, with a pole at each corner</li>
            <li>A 6-foot net in the middle of each end: Goal A on the left, Goal B on the right, in every drill</li>
            <li>Short cones for zones and gates, tall cones for small goals and targets</li>
            <li>Red and blue pinnies</li>
          </ul>
        </article>
        {card(0)}
      </div>
      <h3 className="part">Practice</h3>
      <div className="grid">{[1, 2, 3, 4, 5, 6].map(card)}</div>
      <h3 className="part">After practice</h3>
      <div className="grid">
        <article className="card drillcard">
          <Picture name="circle" label="Cool-down and chat" top={when(7)} />
          <h3>Cool-down and chat</h3>
          <p>Two minutes for a gentle stretch, a question about the day, a quick shout-out for every player and a team cheer.</p>
        </article>
        <article className="card drillcard">
          <p className="st">{when(8)}</p>
          <h3>Cleanup</h3>
          <p>The players collect the balls, cones and pinnies.</p>
        </article>
      </div>
    </section>
  );
}

function DrillCard({ page, onChange, game, top, more, children }) {
  return (
    <article className="card drillcard">
      <Picture name={game.picture} label={game.name} top={top} />
      <div className="title">
        <h3>{game.name}</h3>
        <Heart page={page} onChange={onChange} drill={game.key} name={game.name} />
      </div>
      {game.setup && (
        <p>
          <b>Setup:</b> {game.setup}
        </p>
      )}
      <p>
        {game.how}
        {more}
      </p>
      {game.today && (
        <p>
          <b>{game.today}</b>
        </p>
      )}
      {game.learning && <Learning text={game.learning} cues={game.cues} />}
      {game.video && <a href={`https://aysou.video/${game.video}`}>Watch AYSO’s animation</a>}
      {children}
    </article>
  );
}

function Learning({ text, cues }) {
  return (
    <dl>
      <div>
        <dt>What players learn</dt>
        <dd>{cap(text)}</dd>
      </div>
      {cues.length > 0 && (
        <div>
          <dt>What they’ll hear</dt>
          <dd>{cues.map((c) => (/^(Sharks|Minnows): /.test(c) ? `${c.replace(': ', ': “')}”` : `“${c}”`)).join(' ')}</dd>
        </div>
      )}
    </dl>
  );
}

function Season({ practices, at, library, planFor }) {
  const drillsFor = (event) => drillsOf(event, planFor(event));
  const planned = practices.filter(drillsFor);
  if (planned.length < 2) return null;
  const here = practices[at];
  const drills = library.drills.filter((d) => d.key !== 'sideline2');
  const used = (event, key) => drillsFor(event).some((d) => (d === 'sideline2' ? 'sideline' : d) === key);
  return (
    <section>
      <h2>Which drills, which day</h2>
      <p className="dim">Drills come back, so players can think about the skill and not the rules.</p>
      <div className="scroll">
        <table>
          <thead>
            <tr>
              <th scope="col">Drill</th>
              {planned.map((e) => (
                <th scope="col" key={e.id} className={e === here ? 'sel' : ''}>
                  {month(e.date)}
                  <br />
                  {dayNumber(e.date)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {drills
              .filter((d) => planned.some((e) => used(e, d.key)))
              .map((d) => (
                <tr key={d.key}>
                  <th scope="row">{d.name}</th>
                  {planned.map((e) => (
                    <td key={e.id} className={e === here ? 'sel' : ''}>
                      {used(e, d.key) && <i role="img" aria-label="Yes" />}
                    </td>
                  ))}
                </tr>
              ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
