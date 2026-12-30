/** Names as they read in a sentence: "Ava", "Ava and Ben", "Ava, Ben and Cal". */
export const listOf = (names) => (names.length < 2 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`);

/**
 * A family member who picked players a coach hasn't confirmed yet. Their pick counts only once a coach agrees,
 * because anyone with the invite link can join and pick. Works for `page.me` and for each of `page.members`.
 */
export const waitingForCoach = (member) => member.role === 'family' && member.children.length > 0 && member.confirmed === false;
