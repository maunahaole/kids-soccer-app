const cookie = (name) => document.cookie.match(`(?:^|; )${name}=([^;]*)`)?.[1] ?? '';
export const csrf = () => cookie('csrftoken');

export class ApiError extends Error {
  constructor(message, status, body) {
    super(message);
    this.status = status;
    this.body = body;
  }
}

// Django REST framework answers {field: [text]} or {detail: text}. django-allauth answers {errors: [{message}]}.
function explain(status, body) {
  if (status === 429) return 'Too many tries. Please wait a minute and try again.';
  if (!body || (status >= 500 && !body.detail)) return 'The server had a problem. Please try again.';
  if (body.errors) return body.errors.map((e) => e.message).join(' ');
  if (body.detail) return body.detail;
  const text = (Array.isArray(body) ? body : Object.values(body).flat()).filter((t) => typeof t === 'string');
  return text.join(' ') || 'That didn’t work. Please try again.';
}

export async function api(method, path, data) {
  let response;
  try {
    response = await fetch(path, {
      method,
      headers: { 'X-CSRFToken': csrf(), ...(data && { 'Content-Type': 'application/json' }) },
      body: data && JSON.stringify(data),
    });
  } catch {
    throw new ApiError('No connection. Please try again when you’re online.', 0);
  }
  const body = response.status === 204 ? null : await response.json().catch(() => null);
  if (!response.ok) throw new ApiError(explain(response.status, body), response.status, body);
  return body;
}

export const post = (path, data = {}) => api('POST', path, data);
export const auth = (method, path, data) => api(method, `/_allauth/browser/v1/auth/${path}`, data);

// The last copy of each read, so the app has something to show while it connects.
const KEY = 'saved:';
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
  remove: (path) => localStorage.removeItem(KEY + path),
  clear() {
    for (const key of Object.keys(localStorage)) if (key.startsWith(KEY)) localStorage.removeItem(key);
  },
};
