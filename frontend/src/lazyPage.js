import { lazy } from 'react';

// A page that won't load usually means the site was updated while this tab was open, and the old file is gone.
// Reload once to get the new site. If that didn't help, let the screen in main.jsx say so.
const RELOADED = 'reloaded';
export const page = (load) =>
  lazy(async () => {
    try {
      const module = await load();
      sessionStorage.removeItem(RELOADED);
      return module;
    } catch (error) {
      if (sessionStorage.getItem(RELOADED)) throw error;
      sessionStorage.setItem(RELOADED, '1');
      location.reload();
      return new Promise(() => {}); // Keep showing "Loading" until the reload happens.
    }
  });

/**
 * Loads these pages' code once the browser has nothing else to do, so the service worker keeps it and they
 * still open at the field without a signal. Returns a way to cancel.
 */
export function soon(loads) {
  // A file that fails here is loaded again, with page()'s reload, when someone opens that page.
  const go = () => loads.forEach((load) => load().catch(() => {}));
  if (window.requestIdleCallback) {
    const id = requestIdleCallback(go);
    return () => cancelIdleCallback(id);
  }
  const id = setTimeout(go, 2000); // Safari has no requestIdleCallback.
  return () => clearTimeout(id);
}
