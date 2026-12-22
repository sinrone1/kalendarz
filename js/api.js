// Klient API (rozmawia wyłącznie z własnym backendem; ciasteczko sesji jest httpOnly).
const BASE = (typeof window !== 'undefined' && window.KAL_API_BASE) || '';

export class ApiError extends Error {
  constructor(status, body) {
    super((body && (body.message || body.error)) || `HTTP ${status}`);
    this.status = status; this.body = body || {};
  }
  get offline() { return this.status === 0; }
  get reauth() { return this.status === 401 && this.body.error !== 'reauth_account'; }
  get acct() { return this.status === 401 && this.body.error === 'reauth_account'; } // wygasło jedno z dodatkowych kont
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

// ---- obraz tła wydarzenia ----
// zmniejszenie w przeglądarce: dłuższy bok max 1280 px, JPEG jakość 0,8 (zwykle 100–250 KB zamiast kilku MB)
export async function shrinkImage(file, max = 1280, quality = 0.8) {
  let src;
  try { src = await createImageBitmap(file, { imageOrientation: 'from-image' }); }
  catch { src = await new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = rej; im.src = URL.createObjectURL(file); }); }
  const w0 = src.width, h0 = src.height, k = Math.min(1, max / Math.max(w0, h0));
  const w = Math.round(w0 * k), hh = Math.round(h0 * k);
  const cv = document.createElement('canvas'); cv.width = w; cv.height = hh;
  const g = cv.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(src, 0, 0, w, hh);
  return await new Promise((res) => cv.toBlob(res, 'image/jpeg', quality));
}
// obraz zostaje tylko w tym telefonie (pamięć aplikacji); w wydarzeniu Google zapisuje się wyłącznie jego identyfikator
export async function uploadImage(blob) {
  const id = 'img' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  try { await navigator.storage?.persist?.(); } catch { /* */ }
  const c = await caches.open('kal-img');
  await c.put(new Request('/kal-img/' + id), new Response(blob, { headers: { 'Content-Type': 'image/jpeg' } }));
  imgMem.set(id, URL.createObjectURL(blob));
  return id;
}
const imgMem = new Map(); // id -> object URL
const imgWait = new Map();
export const imageUrlNow = (id) => imgMem.get(id) || null;
export function eventImageUrl(id) {
  if (!id) return Promise.resolve(null);
  if (imgMem.has(id)) return Promise.resolve(imgMem.get(id));
  if (imgWait.has(id)) return imgWait.get(id);
  const pr = (async () => {
    let blob = null;
    try { const c = await caches.open('kal-img'); const hit = await c.match('/kal-img/' + id); if (hit) blob = await hit.blob(); } catch { /* */ }
    imgWait.delete(id);
    if (!blob) return null; // obraz dodany na innym urządzeniu
    const u = URL.createObjectURL(blob); imgMem.set(id, u); return u;
  })();
  imgWait.set(id, pr); return pr;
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
  calendarCreate: (body, account) => req('POST', '/api/calendar', { query: { account }, body }),
  calendarPatch: (calendarId, body) => req('PATCH', '/api/calendar', { query: { calendarId }, body }),
  calendarDelete: (calendarId, mode) => req('DELETE', '/api/calendar', { query: { calendarId, mode } }),
  tasklists: () => req('GET', '/api/tasklists'),
  tasklistCreate: (body, account) => req('POST', '/api/tasklists', { query: { account }, body }),
  tasklistPatch: (list, body) => req('PATCH', '/api/tasklists', { query: { list }, body }),
  tasklistDelete: (list) => req('DELETE', '/api/tasklists', { query: { list } }),
  tasks: (list) => req('GET', '/api/tasks', { query: { list } }),
  taskCreate: (list, body, { parent, previous } = {}) => req('POST', '/api/task', { query: { list, parent, previous }, body }),
  taskPatch: (list, id, body) => req('PATCH', '/api/task', { query: { list, id }, body }),
  taskDelete: (list, id) => req('DELETE', '/api/task', { query: { list, id } }),
  taskMove: (list, id, { parent, previous } = {}) => req('POST', '/api/taskmove', { query: { list, id, parent, previous } }),
  logout: () => req('POST', '/auth/logout', { body: {} }),
};
