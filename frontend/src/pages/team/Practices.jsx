import { useState } from 'react';
import { Link } from 'react-router';
import { clock, dayNumber, hours, longDay, month, upcoming } from '../../dates';
import Attendance from '../../parts/Attendance';
import DayPicker from '../../parts/DayPicker';
import Picture, { PictureParts } from '../../parts/Picture';
import Place from '../../parts/Place';
import { useSaved } from '../../useSaved';

const cap = (text) => text[0].toUpperCase() + text.slice(1);

export default function Practices({ page, onChange }) {
  const { data: library, error } = useSaved('/api/library/');
  const practices = page.events.filter((e) => e.kind === 'practice');
  const next = upcoming(practices, page.today);
  const [picked, setPicked] = useState(null);

  if (!practices.length)
    return (
      <main className="in">
        {error && !library && <p role="alert">{error.message}</p>}
        {library && <Plans library={library} page={page} />}
      </main>
    );
  const found = practices.findIndex((p) => p.id === picked);
  const at = found < 0 ? next : found;
  const practice = practices[at];
  const planFor = (event) => library?.plans.find((p) => p.id === event.plan);
  const plan = planFor(practice);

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
            {plan && (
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
        {library && !plan && <Plans library={library} page={page} />}
        {plan && <Plan key={plan.id} plan={plan} library={library} practice={practice} />}
        {library && <Season practices={practices} at={at} library={library} planFor={planFor} />}
      </main>
    </>
  );
}

/** Every plan, for a team with nothing scheduled or a practice without a plan. */
function Plans({ library, page }) {
  const [week, setWeek] = useState(library.plans[0]?.week);
  const plan = library.plans.find((p) => p.week === week);
  if (!plan) return null;
  return (
    <>
      <section>
        <h2>Practice plans</h2>
        <p>
          Pick a week to see its drills.{' '}
          {page.me.role === 'coach' && (
            <>
              To put them on your schedule, go to <Link to={`/team/${page.team.id}/manage`}>Manage</Link> and press <b>Add the weekly practices</b>.
            </>
          )}
        </p>
        <div className="pills" role="group" aria-label="Pick a week">
          {library.plans.map((p) => (
            <button key={p.id} aria-pressed={p === plan} onClick={() => setWeek(p.week)}>
              {p.week}. {p.skill}
            </button>
          ))}
        </div>
      </section>
      <Plan key={plan.id} plan={plan} library={library} />
    </>
  );
}

/** One practice: four games of 10 minutes, a match in two halves, and a circle to finish. */
function Plan({ plan, library, practice }) {
  const time = (minutes) => (practice ? clock(practice.start, minutes) : minutes ? `After ${minutes} minutes` : 'Start');
  return (
    <section>
      <PictureParts />
      <h2>What happens at practice</h2>
      <p className="dim">Every skill is taught through games of about 10 minutes, with water breaks in between. Press Play on a picture to watch it move.</p>
      <div className="grid">
        <article className="card drillcard">
          <Picture name="field" label="Field setup" top={practice ? `Before ${time(0)}` : 'Before practice'} />
          <h3>Field setup</h3>
          <p>The field goes up first and stays up all practice. Every game happens inside it.</p>
          <ul>
            <li>30 steps long and 20 steps wide, with a pole at each corner</li>
            <li>A 6-foot net in the middle of each end</li>
            <li>Short cones for zones and gates, tall cones for small goals and targets</li>
            <li>Red and blue pinnies</li>
          </ul>
        </article>
        {plan.activities.map((a, i) => {
          const game = library.drills.find((d) => d.key === a.drill);
          const title = a.title || game.name;
          return (
            <article className="card drillcard" key={a.drill}>
              <Picture name={a.picture || a.drill} label={title} top={time(i * 10)} />
              <h3>{title}</h3>
              <p>
                <b>Setup:</b> {game.setup}
              </p>
              <p>{game.how}</p>
              {a.today && (
                <p>
                  <b>{a.today}</b>
                </p>
              )}
              <Learning text={a.learning} cues={a.cues} />
              {game.video && <a href={`https://aysou.video/${game.video}`}>Watch AYSO’s animation</a>}
            </article>
          );
        })}
        <article className="card drillcard">
          <Picture name="match" label="3v3 match" top={time(40)} />
          <h3>3v3 match</h3>
          <p>
            <b>Setup:</b> the whole field, with the two nets.
          </p>
          <p>Red against blue, with no goalkeepers. {practice ? `At ${time(50)}` : 'Halfway through'} the teams switch sides for the second half.</p>
          <Learning text={plan.match_learning} cues={plan.match_cues} />
        </article>
        <article className="card drillcard">
          <Picture name="circle" label="Circle up" top={time(60)} />
          <h3>Circle up</h3>
          <p>Two minutes for a gentle stretch, a question about the day, a quick shout-out for every player and a team cheer.</p>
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
  const planned = practices.filter(planFor);
  if (planned.length < 2) return null;
  const here = practices[at];
  const drills = library.drills.filter((d) => d.key !== 'sideline2');
  const used = (event, key) => planFor(event).activities.some((a) => a.drill.replace(/2$/, '') === key);
  return (
    <section>
      <h2>Which games, which day</h2>
      <p className="dim">Games come back, so players can think about the skill and not the rules. Every practice also has a 3v3 match.</p>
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
