import { useState } from 'react';
import Picture, { PictureParts } from '../../parts/Picture';
import { useSaved } from '../../useSaved';

const GROUPS = [
  ['offense', 'Offense: we have the ball', 'Our team is red in every picture. Stand in the shape, say its name and let them play it out. Then swap places, so everyone tries everything.'],
  ['defense', 'Defense: they have the ball', 'Now blue has the ball, and red is guarding the net on the left.'],
  ['sets', 'Set pieces: the ball went out', 'These use four players, like a real game. Here our team is scoring on the left. Defenders stay at least 5 big steps from the kick.'],
];

// AYSO's six philosophies, in short. More at ayso.org.
const PRINCIPLES = [
  ['Everyone Plays', 'Every player plays at least half of every game.', 'The playing time plan shares the quarters as evenly as the roster allows, over the whole season.'],
  ['Balanced Teams', 'New teams are formed each year and made as even as possible.', 'Practice matches use even teams.'],
  ['Open Registration', 'Any child who wants to play can sign up.', 'No tryouts, and every level is welcome.'],
  ['Positive Coaching', 'Praising effort helps kids enjoy soccer, and that builds skill.', 'Every player gets a shout-out before going home.'],
  ['Good Sportsmanship', 'A safe, fair and fun place to play, built on respect.', 'We celebrate both teams.'],
  ['Player Development', 'Every player gets to build skills and understanding as far as they can.', 'Each practice teaches one skill, and drills come back so players get to know them.'],
];

const TABS = [
  ['skills', 'Skills'],
  ['shapes', '3v3 shapes'],
  ['principles', 'AYSO principles'],
];

/** On a team page Team.jsx hands over the library. The public /library page has no team, so it reads its own. */
export default function Learn(props) {
  return 'library' in props ? <Topics library={props.library} error={props.libraryError} /> : <OnItsOwn />;
}

function OnItsOwn() {
  // It changes only on a deploy, so coming back to the app doesn't read it again.
  const { data, error } = useSaved('/api/library/', undefined, { onReturn: false });
  return <Topics library={data} error={error} />;
}

function Topics({ library, error }) {
  const [tab, setTab] = useState('skills');
  return (
    <main className="in">
      <PictureParts />
      <div className="pills" role="group" aria-label="Pick a topic">
        {TABS.map(([key, label]) => (
          <button key={key} aria-pressed={key === tab} onClick={() => setTab(key)}>
            {label}
          </button>
        ))}
      </div>
      {!library && tab !== 'principles' && <p role="status">{error ? error.message : 'Loading…'}</p>}
      {library && tab === 'skills' && (
        <section>
          <h2>How to do each skill</h2>
          <p className="dim">Press Play to see the three steps. Yellow shows the part of the foot that touches the ball.</p>
          <div className="grid">
            {library.skills.map((s) => (
              <SkillCard key={s.key} skill={s} />
            ))}
          </div>
        </section>
      )}
      {library &&
        tab === 'shapes' &&
        GROUPS.map(([group, title, intro]) => (
          <section key={group}>
            <h2>{title}</h2>
            <p className="dim">{intro}</p>
            <div className="grid">
              {library.shapes
                .filter((s) => s.group === group)
                .map((s) => (
                  <article className="card drillcard" key={s.key}>
                    <Picture name={s.key} label={s.name} top={`Shout “${s.name}!”`} />
                    <h3>{s.name}</h3>
                    <p>{s.how}</p>
                    <dl>
                      <Fact name="Set it up">{s.setup}</Fact>
                      <Fact name="When to use it">{s.when}</Fact>
                      <Fact name={group === 'sets' ? 'Remember' : 'The fourth player, in a game'}>{s.fourth}</Fact>
                    </dl>
                  </article>
                ))}
            </div>
          </section>
        ))}
      {tab === 'principles' && (
        <section>
          <h2>The six philosophies</h2>
          <p className="dim">AYSO is built on these. Here’s what each one can look like on a team.</p>
          <div className="grid">
            {PRINCIPLES.map(([name, text, ours]) => (
              <article className="card" key={name}>
                <h3>{name}</h3>
                <p>{text}</p>
                <dl>
                  <Fact name="On our team">{ours}</Fact>
                </dl>
              </article>
            ))}
          </div>
        </section>
      )}
      <section>
        <p className="dim">This app isn’t made or endorsed by AYSO. The videos it links to are AYSO’s own.</p>
      </section>
    </main>
  );
}

function SkillCard({ skill }) {
  const [step, setStep] = useState(0);
  return (
    <article className="card drillcard">
      <Picture isSkill name={skill.key} label={skill.name} onStep={setStep} top={step ? `Step ${step} of 3` : '3 steps'} />
      <h3>{skill.name}</h3>
      <p>{skill.why}</p>
      <ol>
        {skill.steps.map((text, i) => (
          <li key={text} className={i === step - 1 ? 'now' : ''}>
            {text}
          </li>
        ))}
      </ol>
      <dl>
        <Fact name="Quick fix">{skill.fix}</Fact>
        <Fact name="What they’ll hear">“{skill.cue}”</Fact>
      </dl>
      {skill.video && <a href={`https://aysou.video/${skill.video}`}>Watch how it’s done</a>}
    </article>
  );
}

function Fact({ name, children }) {
  return (
    <div>
      <dt>{name}</dt>
      <dd>{children}</dd>
    </div>
  );
}
