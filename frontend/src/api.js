const cookie = (name) => document.cookie.match(`(?:^|; )${name}=([^;]*)`)?.[1] ?? '';
export const csrf = () => cookie('csrftoken');

export class ApiError extends Error {
  constructor(message, status, body) {
    super(message);
    this.status = status;
    this.body = body;
  }
}

const OURS = /^\/api\//;
// What Django REST framework says when nobody is signed in, or the page is too old to be trusted.
const SIGNED_OUT = /^(Authentication credentials|CSRF Failed)/;
// Our own rules refuse with 403 too ("That's another family's date."), and those don't mean the session ended.
const signedOut = (status, body, path) =>
  OURS.test(path) && (status === 401 || (status === 403 && SIGNED_OUT.test(body?.detail ?? '')));

// Django REST framework answers {field: [text]} or {detail: text}. django-allauth answers {errors: [{message}]}.
export function explain(status, body, path = '') {
  // Our own limits say what to do next. Django REST framework's wording counts seconds, which helps nobody.
  if (status === 429)
    return body?.detail && !body.detail.startsWith('Request was throttled') ? body.detail : 'Too many tries. Please wait a minute and try again.';
  if (signedOut(status, body, path)) return 'Please sign in again.';
  if (OURS.test(path) && status === 403 && (!body?.detail || body.detail.startsWith('You do not have permission')))
    return 'You’re not allowed to do that.';
  if (!body || (status >= 500 && !body.detail)) return 'The server had a problem. Please try again.';
  if (body.errors) return body.errors.map((e) => e.message).join(' ');
  if (body.detail) return body.detail;
  const text = (Array.isArray(body) ? body : Object.values(body).flat()).filter((t) => typeof t === 'string');
  return text.join(' ') || 'That didn’t work. Please try again.';
}

// App listens here, so that a "you're signed out" answer to any request sends the person to sign in.
let refused = () => {};
export const onRefused = (listener) => {
  refused = listener;
  return () => {
    if (refused === listener) refused = () => {};
  };
};

/** `options.signal` is an AbortSignal. Stopping the request throws the browser's own AbortError. */
export async function api(method, path, data, options = {}) {
  let response;
  try {
    response = await fetch(path, {
      method,
      headers: { 'X-CSRFToken': csrf(), ...(data && { 'Content-Type': 'application/json' }) },
      body: data && JSON.stringify(data),
      signal: options.signal,
    });
  } catch (error) {
    if (error?.name === 'AbortError') throw error;
    throw new ApiError('No connection. Please try again when you’re online.', 0);
  }
  const body = response.status === 204 ? null : await response.json().catch(() => null);
  if (!response.ok) {
    // /api/start/ never refuses, so asking it who is signed in can't loop back here.
    if (signedOut(response.status, body, path)) refused();
    throw new ApiError(explain(response.status, body, path), response.status, body);
  }
  return body;
}

export const post = (path, data = {}, options) => api('POST', path, data, options);
export const auth = (method, path, data) => api(method, `/_allauth/browser/v1/auth/${path}`, data);

// The last copy of each read, so the app has something to show while it connects.
// OWNER says whose copies they are: one account must never be shown another's.
const KEY = 'saved:';
const OWNER = 'saved-owner';
export const saved = {
  get(path) {
    try {
      return JSON.parse(localStorage.getItem(KEY + path));
    } catch {
      return null;
    }
  },
  set(path, value) {
    try {
      localStorage.setItem(KEY + path, JSON.stringify(value));
    } catch {
      // Storage is full or turned off. The app works without a saved copy.
    }
  },
  remove(path) {
    try {
      localStorage.removeItem(KEY + path);
    } catch {
      // Storage is turned off, so there is nothing to remove.
    }
  },
  clear() {
    try {
      for (const key of Object.keys(localStorage)) if (key.startsWith(KEY)) localStorage.removeItem(key);
      localStorage.removeItem(OWNER);
    } catch {
      // Storage is turned off, so there is nothing to clear.
    }
  },
  /** Call with who is signed in ('' for nobody). Throws away every copy that belongs to someone else. */
  keepFor(owner) {
    try {
      if ((localStorage.getItem(OWNER) ?? '') === owner) return;
      this.clear();
      if (owner) localStorage.setItem(OWNER, owner);
    } catch {
      // Storage is turned off, so nothing was saved.
    }
  },
};
