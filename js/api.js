// Klient API (rozmawia wyłącznie z własnym backendem; ciasteczko sesji jest httpOnly).
const BASE = (typeof window !== 'undefined' && window.KAL_API_BASE) || '';

export class ApiError extends Error {
  constructor(status, body) {
    super((body && (body.message || body.error)) || `HTTP ${status}`);
    this.status = status; this.body = body || {};
  }
  get offline() { return this.status === 0; }
  get reauth() { return this.status === 401; }
  get transient() { return this.status === 0 || this.status >= 500 || this.status === 429 || (this.status === 403 && /rate|quota/i.test(this.body.reason || '')); }
}

async function req(method, path, { query, body } = {}) {
  const qs = query ? '?' + new URLSearchParams(Object.entries(query).filter(([, v]) => v != null && v !== '')) : '';
  let res;
  try {
    res = await fetch(BASE + path + qs, {
      method, credentials: 'include', cache: 'no-store',
      headers: { 'X-Requested-With': 'kal', ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}) },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch { throw new ApiError(0, { error: 'offline', message: 'No connection' }); }
  let data = null;
  try { data = await res.json(); } catch { /* puste */ }
  if (!res.ok) throw new ApiError(res.status, data);
  return data;
}

const photoCache = new Map(); // location -> object URL | null
export const placePhotoUrl = (q) => imageUrl('/api/place-photo', q);
export const mapSnapshotUrl = (q, scheme) => imageUrl('/api/map-snapshot', q, scheme);
async function imageUrl(path, q, scheme) {
  const k = path + '|' + (scheme || '') + '|' + String(q || '').trim().toLowerCase();
  if (!String(q || '').trim()) return null;
  if (photoCache.has(k)) return photoCache.get(k);
  let url = null;
  try {
    const r = await fetch(BASE + path + '?q=' + encodeURIComponent(q.trim()) + (scheme ? '&scheme=' + scheme : ''), { credentials: 'include' });
    if (r.ok) url = URL.createObjectURL(await r.blob());
    else if (r.status !== 404) return null; // błąd przejściowy: nie zapamiętujemy braku
  } catch { return null; }
  photoCache.set(k, url);
  return url;
}

export const api = {
  config: () => req('GET', '/api/config'),
  me: () => req('GET', '/api/me'),
  calendars: () => req('GET', '/api/calendars'),
  events: (calendarId, query) => req('GET', '/api/events', { query: { calendarId, ...query } }),
  getEvent: (calendarId, id) => req('GET', '/api/event', { query: { calendarId, id } }),
  insert: (calendarId, body) => req('POST', '/api/event', { query: { calendarId }, body }),
  patch: (calendarId, id, body) => req('PATCH', '/api/event', { query: { calendarId, id }, body }),
  remove: (calendarId, id) => req('DELETE', '/api/event', { query: { calendarId, id } }),
  move: (calendarId, id, destination) => req('POST', '/api/move', { query: { calendarId, id, destination } }),
  tasklists: () => req('GET', '/api/tasklists'),
  tasklistCreate: (body) => req('POST', '/api/tasklists', { body }),
  tasklistPatch: (list, body) => req('PATCH', '/api/tasklists', { query: { list }, body }),
  tasklistDelete: (list) => req('DELETE', '/api/tasklists', { query: { list } }),
  tasks: (list) => req('GET', '/api/tasks', { query: { list } }),
  taskCreate: (list, body, { parent, previous } = {}) => req('POST', '/api/task', { query: { list, parent, previous }, body }),
  taskPatch: (list, id, body) => req('PATCH', '/api/task', { query: { list, id }, body }),
  taskDelete: (list, id) => req('DELETE', '/api/task', { query: { list, id } }),
  taskMove: (list, id, { parent, previous } = {}) => req('POST', '/api/taskmove', { query: { list, id, parent, previous } }),
  logout: () => req('POST', '/auth/logout', { body: {} }),
};
