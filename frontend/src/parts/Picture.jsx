import { useEffect, useMemo, useRef, useState } from 'react';
import { drill, length, moment, parts } from '../drills/engine';
import { SK, skill, skillAt } from '../drills/skills';

/** The hand-drawn pieces every picture is made of. Put one on a page that shows pictures. */
export function PictureParts() {
  const html = `${parts}<marker id="h" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="4.2" markerHeight="4.2" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="#10271a"/></marker><clipPath id="low"><path d="M0 190H400V270H0Z"/></clipPath>`;
  return (
    <svg width="0" height="0" style={{ position: 'absolute' }} aria-hidden="true">
      <defs dangerouslySetInnerHTML={{ __html: html }} />
    </svg>
  );
}

/** A small picture that doesn't move, for a menu. */
export function Still({ name }) {
  const box = useRef(null);
  const html = useMemo(() => ({ __html: drill(name) }), [name]);
  useEffect(() => {
    moment(box.current.firstElementChild, -1);
  }, [name]);
  return <span ref={box} className="still" aria-hidden="true" dangerouslySetInnerHTML={html} />;
}

let stopOther = null;

/** A drill, shape or skill picture. It rests on its setup, and Play moves it until Stop. One plays at a time. */
export default function Picture({ name, label, isSkill = false, top, onStep }) {
  const box = useRef(null);
  const [playing, setPlaying] = useState(false);
  const html = useMemo(() => ({ __html: isSkill ? skill(name) : drill(name) }), [name, isSkill]);

  useEffect(() => {
    const svg = box.current.firstElementChild;
    const show = (t) => {
      const step = isSkill ? skillAt(svg, t) : moment(svg, t);
      if (isSkill) onStep?.(step);
    };
    if (!playing) {
      show(-1);
      return undefined;
    }
    const stop = () => setPlaying(false);
    stopOther?.();
    stopOther = stop;
    const seconds = isSkill ? SK[name].T : length(name);
    const began = performance.now();
    let frame = requestAnimationFrame(function next(now) {
      show((Math.max(0, now - began) / 1000) % seconds);
      frame = requestAnimationFrame(next);
    });
    return () => {
      cancelAnimationFrame(frame);
      if (stopOther === stop) stopOther = null;
    };
  }, [playing, name, isSkill, onStep]);

  return (
    <>
      <div ref={box} className="picture" onClick={() => setPlaying(!playing)} dangerouslySetInnerHTML={html} />
      <div className="top">
        <span className="st">{top}</span>
        <button type="button" className="play" aria-label={`${playing ? 'Stop' : 'Play'} ${label}`} onClick={() => setPlaying(!playing)}>
          <svg viewBox="0 0 16 16" aria-hidden="true">
            <path d={playing ? 'M2.5 2.5H13.5V13.5H2.5Z' : 'M3 1.5L14 8L3 14.5Z'} />
          </svg>
          {playing ? 'Stop' : 'Play'}
        </button>
      </div>
    </>
  );
}
