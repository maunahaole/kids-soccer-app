import { dayNumber, month } from '../dates';

/** The row of dates on the pitch. */
export default function DayPicker({ events, at, onPick, label, name }) {
  return (
    <div className="pitch days" role="group" aria-label={label}>
      {events.map((event, i) => (
        <button key={event.id} aria-pressed={i === at} onClick={() => onPick(event.id)}>
          <b>
            <small>{month(event.date)}</small>
            {dayNumber(event.date)}
          </b>
          {name?.(event)}
        </button>
      ))}
    </div>
  );
}
