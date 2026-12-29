import { useEffect, useId, useRef, useState } from 'react';

/** A button that asks once more before it does something that can't be undone. */
export default function Sure({ label, warning, busy, onYes }) {
  const [asking, setAsking] = useState(false);
  const first = useRef(null);
  const yes = useRef(null);
  const asked = useRef(false);
  const id = useId();

  // The button that was pressed is replaced, so move the keyboard to the new one, and back again afterwards.
  // After a yes the first button is switched off while the work runs, and a switched-off button can't
  // take the keyboard, so going back waits until it is on again.
  useEffect(() => {
    if (asking) {
      if (!asked.current) yes.current?.focus();
      asked.current = true;
    } else if (asked.current && !busy) {
      first.current?.focus();
      asked.current = false;
    }
  }, [asking, busy]);

  if (!asking)
    return (
      <button ref={first} type="button" className="plain" disabled={busy} onClick={() => setAsking(true)}>
        {label}
      </button>
    );
  return (
    <span className="sure" role="group" aria-label={label}>
      <span id={id}>{warning}</span>
      <button
        ref={yes}
        aria-describedby={id}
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
