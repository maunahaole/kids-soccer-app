import { useEffect, useRef } from 'react';
import { dayNumber, month, upcoming } from '../dates';

/**
 * The season on the pitch, on every team page: practices are round and games are square.
 * `chosen` is the day the page below is showing, if it shows one.
 */
export default function DayPicker({ events, chosen, today, onPick, name }) {
  const row = useRef(null);
  const show = chosen ?? events[upcoming(events, today)];
  // On a phone the row slides sideways, so bring the day that matters into the middle.
  useEffect(() => {
    const box = row.current;
    const day = box?.querySelector('[data-show]');
    if (day) box.scrollLeft = day.offsetLeft - (box.clientWidth - day.offsetWidth) / 2;
  }, [show?.id, events.length]);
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
          <span>
            <i /> Practice
          </span>
          <span>
            <i className="game" /> Game
          </span>
        </p>
        <div className="pitch">
          <div className="days" role="group" aria-label="The season: pick a practice or a game. Use the arrow keys to move between days." ref={row} onKeyDown={step}>
            {events.map((event) => {
              const game = event.kind === 'game';
              const skill = !game && name?.(event);
              return (
                <button
                  key={event.id}
                  className={game ? 'game' : undefined}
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
                    {skill && <span className="hidden">Practice: </span>}
                    {game ? 'Game' : skill || 'Practice'}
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
