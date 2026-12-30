import { useEffect, useRef, useState } from 'react';
import { dayNumber, month, over, upcoming } from '../dates';

/**
 * The season on the pitch, on every team page: practices are round and games are square.
 * `chosen` is the day the page below is showing, if it shows one. On Games the practices fade back, and on
 * Practices the games do (`focus`), but they stay there to tap. A day that is over turns pale, with a tick.
 */
export default function DayPicker({ events, chosen, focus, now, onPick, name }) {
  const row = useRef(null);
  const show = chosen ?? events[upcoming(events, now.date)];
  // On a phone the row slides sideways, so bring the day that matters into the middle.
  useEffect(() => {
    const box = row.current;
    const day = box?.querySelector('[data-show]');
    if (day) box.scrollLeft = day.offsetLeft - (box.clientWidth - day.offsetWidth) / 2;
  }, [show?.id, events.length]);
  // The arrows at each end are always there, and grey out when there is nothing more that way.
  const [more, setMore] = useState({ back: false, on: false });
  const look = () => {
    const box = row.current;
    if (!box) return;
    const next = { back: box.scrollLeft > 2, on: box.scrollLeft + box.clientWidth < box.scrollWidth - 2 };
    setMore((was) => (was.back === next.back && was.on === next.on ? was : next));
  };
  useEffect(() => {
    look();
    const watch = new ResizeObserver(look);
    watch.observe(row.current);
    return () => watch.disconnect();
  }, [show?.id, events.length]);
  const slide = (way) => row.current.scrollBy({ left: way * row.current.clientWidth * 0.8, behavior: 'smooth' });
  const arrow = (way, label, can) => (
    <button className="slide" aria-label={label} disabled={!can} tabIndex={-1} onClick={() => slide(way)}>
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d={way < 0 ? 'M15 4l-8 8 8 8' : 'M9 4l8 8-8 8'} />
      </svg>
    </button>
  );
  // One stop for the Tab key, then the arrow keys, so a season of days isn't in the way of the page below.
  const step = (e) => {
    const to = { ArrowRight: 'nextElementSibling', ArrowLeft: 'previousElementSibling' }[e.key];
    const day = to && e.target.closest('button')?.[to];
    if (!day) return;
    e.preventDefault();
    day.focus();
  };
  return (
    <div className="band">
      <div className="in">
        <p className="key" aria-hidden="true">
          <span className={focus === 'game' ? 'aside' : undefined}>
            <i /> Practice
          </span>
          <span className={focus === 'practice' ? 'aside' : undefined}>
            <i className="game" /> Game
          </span>
          <span>
            <i className="finished" /> Done
          </span>
        </p>
        <div className="pitch">
          {(more.back || more.on) && arrow(-1, 'Earlier days', more.back)}
          {(more.back || more.on) && arrow(1, 'Later days', more.on)}
          <div className="days" role="group" onScroll={look} aria-label="The season: pick a practice or a game. Use the arrow keys to move between days." ref={row} onKeyDown={step}>
            {events.map((event) => {
              const game = event.kind === 'game';
              // Numbered through the season, games and practices each from 1: Game 1, Practice 1.
              const number = events.filter((e) => e.kind === event.kind).indexOf(event) + 1;
              const skill = !game && name?.(event);
              const done = over(event, now);
              return (
                <button
                  key={event.id}
                  className={[game && 'game', done && 'finished', focus && event.kind !== focus && 'aside'].filter(Boolean).join(' ') || undefined}
                  aria-pressed={chosen ? event.id === chosen.id : undefined}
                  data-show={event === show ? '' : undefined}
                  tabIndex={event === show ? 0 : -1}
                  onClick={() => onPick(event)}
                >
                  <b>
                    <small>{month(event.date)}</small>
                    {dayNumber(event.date)}
                  </b>
                  <span>
                    {done && <span className="hidden">Done: </span>}
                    {game ? `Game ${number}` : `Practice ${number}${skill ? `: ${skill}` : ''}`}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
