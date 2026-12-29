import { createContext, use } from 'react';

/** {me, providers, email_works, signup_open, provider_signup_open, demo, reload, signOut} from App. */
export const Session = createContext(null);
export const useSession = () => use(Session);

/** This device's time zone, such as Pacific/Honolulu. A team's times are in the zone it was made in. */
export const zoneHere = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

/**
 * Where to go after signing in. Only a page of this app, never another site: it must start with one slash,
 * and can't hold the control characters that browsers quietly drop from an address.
 */
// oxlint-disable-next-line no-control-regex
export const safeNext = (next) => (typeof next === 'string' && /^\/(?![/\\])[^\u0000-\u001f\u007f]*$/.test(next) ? next : '/');
