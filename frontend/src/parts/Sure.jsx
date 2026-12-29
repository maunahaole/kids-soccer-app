import { useState } from 'react';

/** A button that asks once more before it does something that can't be undone. */
export default function Sure({ label, warning, busy, onYes }) {
  const [asking, setAsking] = useState(false);
  if (!asking)
    return (
      <button type="button" className="plain" disabled={busy} onClick={() => setAsking(true)}>
        {label}
      </button>
    );
  return (
    <span className="sure" role="group" aria-label={label}>
      <span>{warning}</span>
      <button
        type="button"
        className="btn danger"
        disabled={busy}
        onClick={() => {
          setAsking(false);
          onYes();
        }}
      >
        {label}
      </button>
      <button type="button" className="plain" onClick={() => setAsking(false)}>
        Cancel
      </button>
    </span>
  );
}
