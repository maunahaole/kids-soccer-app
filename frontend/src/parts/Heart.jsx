import { post } from '../api';
import Problem from './Problem';
import { useAction } from './useAction';

/** Marks a drill as one of your favorites, or stops. */
export default function Heart({ page, onChange, drill, name }) {
  const { busy, error, run } = useAction();
  const favorites = page.me.favorites ?? [];
  const on = favorites.includes(drill);
  const toggle = async () => {
    if (busy) return; // two quick taps must not pass each other on the way
    // Fill the heart right away, and empty it again if saving fails.
    onChange({ ...page, me: { ...page.me, favorites: on ? favorites.filter((d) => d !== drill) : [...favorites, drill] } });
    const ok = await run(async () => onChange(await post(`/api/teams/${page.team.id}/favorite/`, { drill, favorite: !on })));
    if (!ok) onChange(page);
  };
  return (
    <>
      <button className="heart" aria-pressed={on} aria-label={`Favorite ${name}`} onClick={toggle}>
        <HeartShape />
      </button>
      <Problem>{error}</Problem>
    </>
  );
}

export function HeartShape() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 20.5C5 15.5 2.5 12 2.5 8.5A5 5 0 0 1 12 6.5A5 5 0 0 1 21.5 8.5C21.5 12 19 15.5 12 20.5Z" />
    </svg>
  );
}
