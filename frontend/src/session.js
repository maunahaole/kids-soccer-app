import { createContext, use } from 'react';

/** {me, providers, email_works, reload, signOut} from App. */
export const Session = createContext(null);
export const useSession = () => use(Session);
