import { useEffect, useRef, useState } from 'react';
import { clock } from '../dates';
import { BLANK, menu, startsAt } from '../periods';
import { HeartShape } from './Heart';
import { PictureParts, Still } from './Picture';
import Problem from './Problem';
import { useAction } from './useAction';

const PARTS = { 0: 'Before practice', 1: 'Practice', 7: 'After practice' }; // the heading above a period
const EDGE = 130; // how close to the top or bottom a drag starts to scroll the page

/**
 * A coach drags drills from the menu into the periods. Tapping a drill and then a period does the same.
 * With `plans` it changes one practice, which can start from any plan. With `name` it changes a custom plan.
 */
export default function Builder({ title, library, start, plans, plan: first, name, drills: before, favorites = [], cancel = 'Cancel', onSave, onDone }) {
  const [plan, setPlan] = useState(first);
  const [label, setLabel] = useState(name);
  const [drills, setDrills] = useState(before);
  const [picked, setPicked] = useState(null); // { key } from the menu, or { slot }
  const [said, setSaid] = useState('');
  const { busy, error, run } = useAction();
  const liked = (d) => favorites.includes(d.key);
  const choices = menu(library).sort((a, b) => liked(b) - liked(a)); // favorites first
  const nameOf = (key) => choices.find((d) => d.key === key)?.name;

  const place = (from, slot) => {
    if (from.slot === slot) return;
    const next = [...drills];
    if (from.key) next[slot] = from.key;
    else [next[slot], next[from.slot]] = [next[from.slot], next[slot]];
    setDrills(next);
    setPicked(null);
    setSaid(`${nameOf(next[slot]) ?? 'Nothing'} is in period ${slot}.`);
  };
  const { drag, ghost, grab } = useDrag(place);

  const tapDrill = (key) => {
    if (picked?.slot !== undefined) place({ key }, picked.slot);
    else setPicked(picked?.key === key ? null : { key });
  };
  const tapSlot = (slot) => {
    if (picked && picked.slot !== slot) place(picked, slot);
    else setPicked(picked ? null : { slot });
  };
  const save = () =>
    run(async () => {
      if (name !== undefined && !label.trim()) throw new Error('Give the plan a name.');
      // A drill can be deleted while its period waits here.
      await onSave({ plan, name: label?.trim(), drills: drills.map((d) => (nameOf(d) ? d : '')) });
      onDone();
    });

  let hint = 'Drag a drill into a period. Or tap a drill, then tap a period.';
  if (picked?.key) hint = `Now tap the period for ${nameOf(picked.key)}.`;
  if (picked?.slot !== undefined) hint = `Now tap a drill for period ${picked.slot}.`;

  return (
    <section className="builder">
      <PictureParts />
      <h2>{title}</h2>
      {name !== undefined && (
        <label>
          Plan name
          <input value={label} maxLength={60} onChange={(e) => setLabel(e.target.value)} />
        </label>
      )}
      {plans && (
        <label>
          Start from a plan
          <select
            value={plan?.key ?? ''}
            onChange={(e) => {
              const next = plans.find((p) => p.key === e.target.value);
              setPlan(next);
              setDrills(next?.drills ?? BLANK);
              setPicked(null);
            }}
          >
            <option value="">Blank, pick your own</option>
            {plans.map((p) => (
              <option key={p.key} value={p.key}>
                {p.title}
              </option>
            ))}
          </select>
        </label>
      )}
      <div className="bench">
        <div className="menu">
          <p>{hint}</p>
          <div role="group" aria-label="Drills">
            {choices.map((d) => (
              <button
                key={d.key}
                type="button"
                aria-pressed={picked?.key === d.key}
                className={drag?.from.key === d.key ? 'moving' : ''}
                {...grab({ key: d.key }, () => tapDrill(d.key))}
              >
                <Still name={d.picture ?? d.key} />
                {d.name}
                {liked(d) && (
                  <span className="liked">
                    <HeartShape />
                    <span className="hidden">, a favorite</span>
                  </span>
                )}
              </button>
            ))}
          </div>
        </div>
        <ol className="periods">
          {drills.map((key, n) => (
            <li key={n} data-slot={n} data-part={PARTS[n]} className={drag?.over === n ? 'over' : ''}>
              <Period n={n} start={start} />
              <button
                type="button"
                className={`slot${key ? '' : ' empty'}${drag?.from.slot === n ? ' moving' : ''}`}
                aria-pressed={picked?.slot === n}
                aria-label={`Period ${n}: ${nameOf(key) ?? 'empty'}`}
                {...grab(key ? { slot: n } : null, () => tapSlot(n))}
              >
                {nameOf(key) ?? 'Drop a drill here'}
                {key && <i className="grip" aria-hidden="true" />}
              </button>
              {key ? (
                <button
                  type="button"
                  className="clear"
                  aria-label={`Clear period ${n}`}
                  onClick={() => {
                    setDrills(drills.map((d, i) => (i === n ? '' : d)));
                    setPicked(null);
                  }}
                >
                  ×
                </button>
              ) : (
                <span />
              )}
            </li>
          ))}
          <li data-part={PARTS[7]}>
            <Period n={7} start={start} />
            <span className="fixed">Cool-down and chat, 2 minutes</span>
          </li>
          <li>
            <Period n={8} start={start} />
            <span className="fixed">Cleanup</span>
          </li>
        </ol>
      </div>
      <Problem>{error}</Problem>
      <div className="buttons">
        <button className="btn" disabled={busy} onClick={save}>
          Save
        </button>
        <button className="plain" onClick={onDone}>
          {cancel}
        </button>
      </div>
      <p className="hidden" role="status">
        {said}
      </p>
      {drag && (
        <div className="ghost" ref={ghost}>
          {nameOf(drag.from.key ?? drills[drag.from.slot])}
        </div>
      )}
    </section>
  );
}

function Period({ n, start }) {
  let time = n < 7 ? '10 min' : '2 min';
  if (n === 8) time = 'Last';
  if (start) time = clock(start, startsAt(n));
  if (n === 0) time = 'Before';
  return (
    <span className="when">
      <b>{n}</b>
      <small>{time}</small>
    </span>
  );
}

/** Dragging with a finger, pen or mouse. The browser's own drag and drop doesn't work well on phones. */
function useDrag(onDrop) {
  const [drag, setDrag] = useState(null); // { from, over }
  const ghost = useRef(null);
  const live = useRef(null);
  const drop = useRef(onDrop);
  useEffect(() => {
    drop.current = onDrop;
  });

  const active = Boolean(drag);
  useEffect(() => {
    if (!active) return undefined;
    let frame;
    const tick = () => {
      if (!live.current) return; // the browser took over to scroll
      const { x, y } = live.current;
      if (ghost.current) ghost.current.style.transform = `translate(${x}px, ${y}px) translate(-50%, -120%)`;
      const top = y < EDGE;
      const bottom = y > innerHeight - EDGE;
      // A drag that starts near an edge shouldn't scroll until it has left that edge.
      if (!top && !bottom) live.current.free = true;
      if (live.current.free && (top || bottom)) scrollBy(0, top ? -9 : 9);
      const slot = document.elementFromPoint(x, y)?.closest('[data-slot]')?.dataset.slot;
      const over = slot === undefined ? null : Number(slot);
      live.current.over = over;
      setDrag((d) => (d && d.over !== over ? { ...d, over } : d));
      frame = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(frame);
  }, [active]);

  const grab = (from, onTap) => ({
    onPointerDown: (e) => {
      if (e.button || !e.isPrimary) return;
      live.current = { from, x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, moved: false, over: null };
    },
    onPointerMove: (e) => {
      const now = live.current;
      if (!now?.from || !e.isPrimary) return;
      now.x = e.clientX;
      now.y = e.clientY;
      if (now.moved || Math.hypot(now.x - now.x0, now.y - now.y0) < 8) return;
      now.moved = true;
      e.currentTarget.setPointerCapture(e.pointerId);
      setDrag({ from: now.from, over: null });
    },
    onPointerUp: () => {
      const now = live.current;
      if (now?.moved && now.over !== null) drop.current(now.from, now.over);
      setDrag(null);
    },
    onPointerCancel: () => {
      live.current = null;
      setDrag(null);
    },
    onClick: () => {
      const dragged = live.current?.moved;
      live.current = null;
      if (!dragged) onTap();
    },
  });
  return { drag, ghost, grab };
}

