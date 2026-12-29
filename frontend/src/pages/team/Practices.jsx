import { useState } from 'react';
import { Link } from 'react-router';
import { api, post } from '../../api';
import { clock, dayNumber, hours, longDay, month, upcoming } from '../../dates';
import { BLANK, choiceOf, details, drillsOf, planOf, plansOf, startsAt } from '../../periods';
import Attendance from '../../parts/Attendance';
import Builder from '../../parts/Builder';
import DayPicker from '../../parts/DayPicker';
import Picture, { PictureParts } from '../../parts/Picture';
import Place from '../../parts/Place';
import Problem from '../../parts/Problem';
import Sure from '../../parts/Sure';
import { useAction } from '../../parts/useAction';
import { useSaved } from '../../useSaved';

const cap = (text) => text[0].toUpperCase() + text.slice(1);

export default function Practices({ page, onChange, reload }) {
  const { data: library, error } = useSaved('/api/library/');
  const practices = page.events.filter((e) => e.kind === 'practice');
  const next = upcoming(practices, page.today);
  const [picked, setPicked] = useState(null);
  const [browsing, setBrowsing] = useState(false); // looking at the plans, not the schedule
  const [building, setBuilding] = useState(null); // the practice a coach is changing

  if (!practices.length || browsing)
    return (
      <main className="in">
        {error && !library && <p role="alert">{error.message}</p>}
        {library && <Plans library={library} page={page} reload={reload} onBack={practices.length ? () => setBrowsing(false) : undefined} />}
      </main>
    );
  const found = practices.findIndex((p) => p.id === picked);
  const at = found < 0 ? next : found;
  const practice = practices[at];
  const plans = library ? plansOf(page, library) : [];
  const planFor = (event) => planOf(event, plans);
  const plan = planFor(practice);
  const drills = drillsOf(practice, plan);
  const build = page.me.role === 'coach' ? () => setBuilding(practice.id) : undefined;

  return (
    <>
      <div className="band">
        <div className="in">
          {page.team.what_to_bring && <p>Bring: {page.team.what_to_bring}.</p>}
          <DayPicker events={practices} at={at} onPick={setPicked} label="Pick a practice" name={(e) => planFor(e)?.skill} />
        </div>
      </div>
      <div className="sun" aria-live="polite">
        <div className="in">
          <div>
            <p>
              {at === next && practice.date >= page.today && 'Next practice: '}
              {longDay(practice.date)}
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
        {library && building !== practice.id && drills && <Plan key={practice.id} plan={plan} library={library} practice={practice} onBuild={build} onBrowse={build && (() => setBrowsing(true))} />}
        {library && building !== practice.id && !drills && (
          <section>
            <h2>What happens at practice</h2>
            {build ? (
              <div className="buttons">
                <button className="btn" onClick={build}>
                  Pick the drills
                </button>
                <button className="plain" onClick={() => setBrowsing(true)}>
                  See every plan
                </button>
              </div>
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

/** Every plan. A coach can change any of them for the team, and make custom ones. */
function Plans({ library, page, reload, onBack }) {
  const coach = page.me.role === 'coach';
  const plans = plansOf(page, library);
  const [picked, setPicked] = useState(plans[0]?.key);
  const [building, setBuilding] = useState(null); // 'new', or 'this' for the plan on the page
  const { busy, error, run } = useAction();
  const plan = plans.find((p) => p.key === picked) ?? plans[0];
  if (!plan) return null;
  const isNew = building === 'new';

  const save = async ({ name = '', drills }) => {
    const { own } = isNew ? {} : plan;
    const saved = own
      ? await api('PATCH', `/api/plans/${own.id}/`, { name, drills })
      : await post('/api/plans/', { team: page.team.id, plan: isNew ? null : plan.id, name, drills });
    await reload();
    if (isNew) setPicked(`team-${saved.id}`);
  };
  const forget = () =>
    run(async () => {
      await api('DELETE', `/api/plans/${plan.own.id}/`);
      await reload();
    });

  return (
    <>
      <section>
        {onBack && (
          <button className="plain back" onClick={onBack}>
            Back to the schedule
          </button>
        )}
        <h2>Practice plans</h2>
        <p>
          Pick a plan to see its drills.{' '}
          {coach && !onBack && (
            <>
              To put the weekly ones on your schedule, go to <Link to={`/team/${page.team.id}/manage`}>Manage</Link> and press <b>Add the weekly practices</b>.
            </>
          )}
        </p>
        <div className="pills" role="group" aria-label="Pick a plan">
          {plans.map((p) => (
            <button
              key={p.key}
              aria-pressed={p === plan && !isNew}
              onClick={() => {
                setPicked(p.key);
                setBuilding(null);
              }}
            >
              {p.title}
            </button>
          ))}
          {coach && (
            <button className="add" aria-pressed={isNew} onClick={() => setBuilding('new')}>
              + Custom plan
            </button>
          )}
        </div>
        <Problem>{error}</Problem>
      </section>
      {building ? (
        <Builder
          key={isNew ? 'new' : plan.key}
          title={isNew ? 'New custom plan' : `Change ${plan.skill}`}
          name={isNew ? 'Custom plan' : plan.custom ? plan.skill : undefined}
          library={library}
          drills={isNew ? BLANK : plan.drills}
          onSave={save}
          onDone={() => setBuilding(null)}
        />
      ) : (
        <Plan key={plan.key} plan={plan} library={library} onBuild={coach ? () => setBuilding('this') : undefined}>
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
function Plan({ plan, library, practice, onBuild, onBrowse, children }) {
  const drills = practice ? drillsOf(practice, plan) : plan.drills;
  const when = (n) => {
    if (!practice) return `Period ${n}`;
    return `Period ${n}, ${n ? clock(practice.start, startsAt(n)) : `before ${clock(practice.start)}`}`;
  };
  const card = (n) => {
    const key = drills[n];
    const game = details(key, library, plan);
    if (!game) return null;
    return (
      <article className="card drillcard" key={n}>
        <Picture name={game.picture} label={game.name} top={when(n)} />
        <h3>{game.name}</h3>
        {game.setup && (
          <p>
            <b>Setup:</b> {game.setup}
          </p>
        )}
        <p>
          {game.how}
          {key === 'match' && n > 1 && drills[n - 1] === key && ' The teams switch sides for the second half.'}
        </p>
        {game.today && (
          <p>
            <b>{game.today}</b>
          </p>
        )}
        {game.learning && <Learning text={game.learning} cues={game.cues} />}
        {game.video && <a href={`https://aysou.video/${game.video}`}>Watch AYSO’s animation</a>}
      </article>
    );
  };
  return (
    <section>
      <PictureParts />
      <h2>What happens at practice</h2>
      <p className="dim">Skills are taught through games of about 10 minutes, with water breaks in between. Press Play on a picture to watch it move.</p>
      {onBuild && (
        <div className="buttons">
          <button className="btn outline" onClick={onBuild}>
            Change the drills
          </button>
          {onBrowse && (
            <button className="plain" onClick={onBrowse}>
              See every plan
            </button>
          )}
          {children}
        </div>
      )}
      <h3 className="part">Before practice</h3>
      <div className="grid">
        <article className="card drillcard">
          <Picture name="field" label="Field setup" top="First" />
          <h3>Field setup</h3>
          <p>The field goes up first and stays up all practice. Every game happens inside it.</p>
          <ul>
            <li>30 steps long and 20 steps wide, with a pole at each corner</li>
            <li>A 6-foot net in the middle of each end</li>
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

function Learning({ text, cues }) {
  return (
    <dl>
      <div>
        <dt>What players learn</dt>
        <dd>{cap(text)}</dd>
      </div>
      <div>
        <dt>What they’ll hear</dt>
        <dd>{cues.map((c) => (/^(Sharks|Minnows): /.test(c) ? `${c.replace(': ', ': “')}”` : `“${c}”`)).join(' ')}</dd>
      </div>
    </dl>
  );
}

function Season({ practices, at, library, planFor }) {
  const drillsFor = (event) => drillsOf(event, planFor(event));
  const planned = practices.filter(drillsFor);
  if (planned.length < 2) return null;
  const here = practices[at];
  const drills = library.drills.filter((d) => d.key !== 'sideline2');
  const used = (event, key) => drillsFor(event).some((d) => d.replace(/2$/, '') === key);
  return (
    <section>
      <h2>Which games, which day</h2>
      <p className="dim">Games come back, so players can think about the skill and not the rules.</p>
      <div className="scroll">
        <table>
          <thead>
            <tr>
              <th scope="col">Game</th>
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
