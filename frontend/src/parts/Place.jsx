/** The location, linked to a map. */
export default function Place({ event }) {
  const query = [event.location, event.address].filter(Boolean).join(', ');
  return (
    <>
      <a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`} target="_blank" rel="noreferrer">
        {event.location}
      </a>
      {event.note && <span className="note">{event.note}</span>}
    </>
  );
}
