import { needsSignIn, nsOf, rawOf } from './accounts.js?v=20270101145233';
// Stan aplikacji, cache, synchronizacja dwukierunkowa z Google Calendar, kolejka zmian offline.
import * as D from './dates.js?v=20270101145233';
import { api, ApiError } from './api.js?v=20270101145233';
import * as db from './db.js?v=20270101145233';
import { parseRule, buildRule, countBefore, untilString, untilFromMs, shiftRule, firstMatch, retypeRecurrence } from './rrule.js?v=20270101145233';

const blocked = (op) => needsSignIn(op.calId) || (op.dest && needsSignIn(op.dest)); // zmiana czeka na ponowne logowanie do swojego konta
export const KEY_SEP = '\u0001';
export const S = {
  user: null, calendars: [], colors: { event: {}, calendar: {} }, events: new Map(),
  hidden: new Set(), settings: { defaultCal: null, defaultReminder: 'cal', notify: false, view: 'days3', hourH: 96, theme: 'light', tasksOn: true, showTasks: true, hiddenTaskLists: [], tasksList: 'today' },
  taskEvents: [], taskTimed: [],
  sync: {}, window: { min: 0, max: 0 }, queue: [], online: true, syncing: false, lastSync: 0, rev: 0, lastError: null, authRequired: false, masters: {},
};
const subs = new Set();
export const subscribe = (fn) => { subs.add(fn); return () => subs.delete(fn); };
let emitPending = false;
export function emit(kind = 'data') {
  S.rev++; idx = null;
  if (emitPending) return; emitPending = true;
  queueMicrotask(() => { emitPending = false; for (const f of subs) { try { f(kind); } catch (e) { console.error(e); } } });
}
export const bus = new EventTarget();
const toast = (msg, kind = 'info') => bus.dispatchEvent(new CustomEvent('toast', { detail: { msg, kind } }));

// ---- narzędzia --------------------------------------------------------------------
const B32 = '0123456789abcdefghijklmnopqrstuv';
export function uid() {
  const a = new Uint8Array(26); crypto.getRandomValues(a);
  return Array.from(a, (x) => B32[x % 32]).join('');
}
const isObj = (x) => x && typeof x === 'object' && !Array.isArray(x);
export function mergeNulls(t, p) { // semantyka PATCH: null usuwa, obiekty łączone
  for (const [k, v] of Object.entries(p)) {
    if (v === null) delete t[k];
    else if (isObj(v) && isObj(t[k])) t[k] = mergeNulls({ ...t[k] }, v);
    else t[k] = isObj(v) ? mergeNulls({}, v) : v;
  }
  return t;
}
function mergePatch(a, b) { // łączenie dwóch patchy (null zostaje nullem)
  const o = { ...a };
  for (const [k, v] of Object.entries(b)) o[k] = isObj(v) && isObj(o[k]) ? mergePatch(o[k], v) : v;
  return o;
}
const keyOf = (calId, id) => calId + KEY_SEP + id;

// ---- model zdarzenia --------------------------------------------------------------------
export function norm(raw, calId) {
  const allDay = !!raw.start?.date;
  const ev = {
    key: keyOf(calId, raw.id), id: raw.id, calId, raw, allDay,
    title: raw.summary || '', location: raw.location || '', notes: raw.description || '',
    travel: Math.max(0, parseInt(raw.extendedProperties?.private?.travelMin || '0', 10) || 0), // czas dojazdu (min), zapisany w prywatnych właściwościach wydarzenia
    grad: /^[0-9a-f]{6}-[0-9a-f]{6}-\d{1,3}$/.test(raw.extendedProperties?.private?.grad || '') ? raw.extendedProperties.private.grad : null, // gradient dwukolorowy
    bgImage: raw.extendedProperties?.private?.bgImage || null, // obraz tła (plik w ukrytym folderze aplikacji na Dysku)
    colorId: raw.colorId || null, recurringId: raw.recurringEventId || null, status: raw.status || 'confirmed',
    meet: raw.hangoutLink || raw.conferenceData?.entryPoints?.find((e) => e.entryPointType === 'video')?.uri || null,
  };
  if (allDay) { ev.s = D.dayFromIso(raw.start.date); ev.e = D.dayFromIso(raw.end?.date || raw.start.date); if (ev.e <= ev.s) ev.e = ev.s + 1; ev.startDay = ev.s; ev.endDay = ev.e - 1; }
  else { ev.s = Date.parse(raw.start.dateTime); ev.e = Date.parse(raw.end?.dateTime || raw.start.dateTime); ev.startDay = D.dayOf(ev.s); ev.endDay = D.dayOf(Math.max(ev.s, ev.e - 1)); }
  const me = (raw.attendees || []).find((a) => a.self);
  ev.declined = me?.responseStatus === 'declined';
  return ev;
}
export const calById = (id) => S.calendars.find((c) => c.id === id);
export const calName = (c) => (c ? c.summaryOverride || c.summary : '');
export const isWritable = (c) => !!c && (c.accessRole === 'owner' || c.accessRole === 'writer');
export const writableCals = () => S.calendars.filter(isWritable);
export const canEdit = (ev) => !!ev.task || isWritable(calById(ev.calId)) && !ev.raw.locked;
// gradient: "aaaaaa-bbbbbb-kąt" -> { a, b, deg, css, light }
export function gradOf(ev) {
  const g = ev?.grad; if (!g) return null;
  const [a, b, d] = g.split('-'); const A = '#' + a, B = '#' + b, deg = +d || 135;
  const lum = (hx) => { const n = parseInt(hx, 16); const c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
  return { a: A, b: B, deg, css: `linear-gradient(${deg}deg, ${A}, ${B})`, light: (lum(a) + lum(b)) / 2 > 0.45,
    // belka po lewej leży na pierwszym kolorze: na ciemnym biała, na jasnym czarna, zawsze 20%
    bar: lum(a) < 0.18 ? 'rgba(255, 255, 255, .2)' : 'rgba(0, 0, 0, .2)' };
}
export function evColor(ev) {
  if (ev.grad) return '#' + ev.grad.slice(0, 6);
  if (ev.task) return ev.color;
  if (ev.colorId && S.colors.event[ev.colorId]) return S.colors.event[ev.colorId].background;
  return calById(ev.calId)?.backgroundColor || '#4f8cff';
}
export function effectiveReminders(ev) {
  const r = ev.raw.reminders;
  if (!r || r.useDefault) return (calById(ev.calId)?.defaultReminders || []).filter((x) => x.method === 'popup' || x.method === 'email').map((x) => x.minutes);
  return (r.overrides || []).map((x) => x.minutes);
}
export function defaultCalendar() {
  const d = calById(S.settings.defaultCal);
  // w zestawie, w którym domyślny kalendarz jest ukryty, nowe wydarzenia trafiają do pierwszego widocznego
  if (S.settings.calSets?.length && (!d || S.hidden.has(d.id))) { const v = writableCals().find((c) => !S.hidden.has(c.id)); if (v) return v; }
  return d && isWritable(d) ? d
    : S.calendars.find((c) => c.primary && isWritable(c)) || writableCals()[0] || null;
}

// ---- indeks dni ----------------------------------------------------------------------------
// Kolejność pozycji całodniowych jest ręczna (ułożona palcem). Pamięta ją lista skrótów w 'v:allday';
// nowe pozycje trafiają na dół. Wydarzenie cykliczne ma jedno miejsce dla wszystkich powtórzeń.
export const keyHash = (s) => { let x = 2166136261; for (let i = 0; i < s.length; i++) { x ^= s.charCodeAt(i); x = Math.imul(x, 16777619); } return (x >>> 0).toString(36); };
export const adHash = (ev) => keyHash(ev.task ? ev.task.key : `${ev.calId}\u0001${ev.recurringId || ev.id}`);
export const adOrder = () => S.settings.taskKV?.['v:allday']?.order || [];
export function adSorter() {
  const pos = new Map(adOrder().map((x, i) => [x, i])), at = new Map();
  const rank = (ev) => { let r = at.get(ev); if (r == null) { r = pos.get(adHash(ev)) ?? 1e6; at.set(ev, r); } return r; };
  return (p, q) => (rank(p) - rank(q)) || (!!p.task - !!q.task) || ((q.e - q.s) - (p.e - p.s) || 0) || (p.s - q.s)
    || String(p.task ? p.calId + p.task.position : p.raw?.created || '').localeCompare(String(q.task ? q.calId + q.task.position : q.raw?.created || '')) || (p.key < q.key ? -1 : 1);
}
let idx = null;
function buildIndex() {
  const m = new Map();
  const slot = (d) => { let x = m.get(d); if (!x) { x = { allDay: [], timed: [] }; m.set(d, x); } return x; };
  for (const ev of S.events.values()) {
    if (ev.status === 'cancelled' || ev.declined || S.hidden.has(ev.calId)) continue;
    if (ev.allDay) { for (let d = ev.s; d < ev.e && d < ev.s + 400; d++) slot(d).allDay.push(ev); continue; }
    const first = ev.startDay, last = Math.min(ev.endDay, first + 60);
    for (let d = first; d <= last; d++) {
      const a = d === first ? D.minOf(ev.s) : 0;
      let b = d === last ? (ev.e <= ev.s ? a : D.minOf(ev.e - 1) + 1) : 1440;
      if (d === last && ev.endDay > last) b = 1440;
      slot(d).timed.push({ ev, a, b: Math.max(b, a + 15 > 1440 ? 1440 : a + 15) , cont: d !== first, contEnd: d !== ev.endDay });
    }
  }
  for (const ev of S.taskEvents) {
    if (ev.allDay) { slot(ev.s).allDay.push(ev); continue; }
    const a = D.minOf(ev.s), b = ev.e <= ev.s ? a : D.minOf(ev.e - 1) + 1; // godziny ścienne: w dniu zmiany czasu doba ma 23 albo 25 godzin
    slot(ev.startDay).timed.push({ ev, a, b: Math.max(b, Math.min(1440, a + 15)), cont: false, contEnd: false });
  }
  const adCmp = adSorter();
  for (const x of m.values()) {
    x.allDay.sort(adCmp);
    x.timed.sort((p, q) => p.a - q.a || q.b - p.b);
  }
  return m;
}
const EMPTY = { allDay: [], timed: [] };
export function dayData(day) { if (!idx) idx = buildIndex(); return idx.get(day) || EMPTY; }
// Lista zdarzeń dnia w kolejności agendy
export function agendaForDay(day) { const d = dayData(day); return [...d.allDay.map((ev) => ({ ev, allDay: true })), ...d.timed.map((t) => ({ ev: t.ev, a: t.a, b: t.b, cont: t.cont }))]; }

// ---- init i persystencja -------------------------------------------------------------------------
async function persistMeta() {
  await db.kv.set('meta', { user: S.user, calendars: S.calendars, colors: S.colors, hidden: [...S.hidden], settings: S.settings, sync: S.sync, window: S.window, lastSync: S.lastSync, masters: S.masters });
}
// ustawienia (w tym ostatni widok) zapisujemy też od razu w localStorage: zapis jest natychmiastowy i przetrwa nagłe zamknięcie aplikacji na iOS
const LS_SETTINGS = 'kal.settings';
export const saveSettings = () => { try { localStorage.setItem(LS_SETTINGS, JSON.stringify(S.settings)); } catch { /* tryb prywatny */ } return persistMeta(); };
export async function init() {
  const meta = await db.kv.get('meta');
  if (meta) {
    S.user = meta.user; S.calendars = meta.calendars || []; S.colors = meta.colors || S.colors; S.hidden = new Set(meta.hidden || []);
    Object.assign(S.settings, meta.settings || {}); S.sync = meta.sync || {}; S.window = meta.window || S.window; S.lastSync = meta.lastSync || 0; S.masters = meta.masters || {};
  }
  try { const ls = JSON.parse(localStorage.getItem(LS_SETTINGS) || 'null'); if (ls) Object.assign(S.settings, ls); } catch { /* */ }
  for (const rec of await db.eventsTable.all()) { const ev = norm(rec.raw, rec.calId); S.events.set(ev.key, ev); }
  await dropExpandedMasters();
  S.queue = (await db.queueTable.all()).sort((a, b) => a.qid - b.qid);
  for (const q of S.queue) delete q.sending;
  emit('init');
}
const evRecord = (ev) => ({ key: ev.key, calId: ev.calId, raw: ev.raw });

// ---- synchronizacja ------------------------------------------------------------------------------------------
function ensureWindow() {
  const t = D.today();
  const w = S.window;
  if (!w.min || w.min > t - 30 || w.max < t + 120) { S.window = { min: t - 120, max: t + 400 }; S.sync = {}; return true; }
  return false;
}
const iso = (day) => D.toGoogleDateTime(D.msAt(day, 0));
function pendingDeleted(calId, raw) {
  return S.queue.some((q) => q.type === 'delete' && q.calId === calId && (q.id === raw.id || q.id === raw.recurringEventId));
}
// Każda lokalna zmiana wydarzenia dostaje numer. Dane pobierane z Google w czasie, gdy coś zmieniono albo zapisano, są dla tego
// wydarzenia nieaktualne i nie mogą cofnąć zmiany.
let evRev = 0; const touched = new Map();
const touch = (calId, id, x = {}) => { if (touched.size > 500) for (const [k, v] of touched) if (Date.now() - v.at > 180000) touched.delete(k); touched.set(keyOf(calId, id), { ...x, rev: ++evRev, at: Date.now() }); };
const touchedAt = (k) => { const t = touched.get(k); return t && Date.now() - t.at < 180000 ? t : null; };
function outdated(calId, raw, rev0) {
  if (raw.recurringEventId && raw.status !== 'cancelled' && touchedAt(keyOf(calId, raw.recurringEventId))?.gone) return true; // cała seria przed chwilą usunięta
  if (S.queue.some((q) => q.id === raw.id && (q.calId === calId || q.dest === calId))) return true;
  const t = touchedAt(keyOf(calId, raw.id)); if (!t) return false;
  return t.rev > rev0 || (t.gone && raw.status !== 'cancelled') || !!(t.updated && raw.updated && raw.updated < t.updated);
}
async function replaceCal(calId, rawItems, rev0 = evRev) {
  const keep = new Map(), got = new Set(rawItems.map((r) => keyOf(calId, r.id)));
  for (const e of S.events.values()) if (e.calId === calId) { const t = touchedAt(e.key); if (outdated(calId, e.raw, rev0) || (t && !t.gone && !got.has(e.key))) keep.set(e.key, e); }
  rawItems = rawItems.filter((r) => { const k = keyOf(calId, r.id); if (keep.has(k) && !outdated(calId, r, rev0)) { keep.delete(k); return true; } return !keep.has(k) && !outdated(calId, r, rev0); });
  const old = [...S.events.values()].filter((e) => e.calId === calId).map((e) => e.key);
  for (const k of old) S.events.delete(k);
  const recs = [];
  for (const raw of rawItems) { if (raw.status === 'cancelled' || pendingDeleted(calId, raw)) continue; const ev = norm(raw, calId); S.events.set(ev.key, ev); recs.push(evRecord(ev)); }
  for (const e of keep.values()) { S.events.set(e.key, e); recs.push(evRecord(e)); }
  await db.eventsTable.delMany(old); await db.eventsTable.putMany(recs);
}
// Nowa seria jest lokalnie jednym wpisem (wzorcem), a z Google wraca rozpisana na wystąpienia: wzorzec trzeba wtedy usunąć,
// inaczej pierwszy dzień widać podwójnie
async function dropExpandedMasters() {
  const del = new Set();
  for (const e of S.events.values()) if (e.recurringId) { const k = keyOf(e.calId, e.recurringId); if (S.events.has(k)) del.add(k); }
  if (!del.size) return;
  for (const k of del) S.events.delete(k);
  await db.eventsTable.delMany([...del]);
}
async function applyIncremental(calId, rawItems, rev0 = evRev) {
  const del = [], put = [];
  for (const raw of rawItems) {
    const k = keyOf(calId, raw.id);
    if (outdated(calId, raw, rev0)) continue;
    if (raw.status === 'cancelled') { if (S.events.delete(k)) del.push(k); continue; }
    if (pendingDeleted(calId, raw)) continue;
    const ev = norm(raw, calId); S.events.set(k, ev); put.push(evRecord(ev));
  }
  await db.eventsTable.delMany(del); await db.eventsTable.putMany(put);
}
export async function syncCal(cal, { full = false } = {}) {
  const meta = S.sync[cal.id]; const w = S.window;
  const rev0 = evRev;
  const inc = !full && meta && meta.token && meta.min === w.min && meta.max === w.max;
  try {
    if (inc) {
      const r = await api.events(cal.id, { syncToken: meta.token });
      await applyIncremental(cal.id, r.items, rev0); S.sync[cal.id] = { ...meta, token: r.nextSyncToken || meta.token };
    } else {
      const r = await api.events(cal.id, { timeMin: iso(w.min), timeMax: iso(w.max) });
      await replaceCal(cal.id, r.items, rev0); S.sync[cal.id] = { token: r.nextSyncToken, min: w.min, max: w.max };
    }
  } catch (e) {
    if (e instanceof ApiError && e.status === 410 && inc) return syncCal(cal, { full: true });
    throw e;
  }
}
function sortCalendars(items) {
  const rank = (c) => (c.primary ? 0 : c.accessRole === 'owner' ? 1 : c.accessRole === 'writer' ? 2 : 3);
  return items.slice().sort((a, b) => (a.accIdx || 0) - (b.accIdx || 0) || rank(a) - rank(b) || calName(a).localeCompare(calName(b), 'pl'));
}
let syncPromise = null;
export function syncAll(opts = {}) {
  if (syncPromise) return syncPromise;
  syncPromise = (async () => {
    S.syncing = true; emit('sync');
    try {
      const f = await flush();
      if (f.stalled) { if (!S.authRequired) S.online = false; return; }
      if (S.queue.some((op) => !(op.hold > Date.now()) && !blocked(op))) return;
      const c = await api.calendars();
      S.online = true; S.authRequired = false; S.lastError = null;
      // konta chwilowo niedostępne (wygasłe logowanie): zostawiamy ich kalendarze i wydarzenia z pamięci
      const stale = c.stale || [], isStale = (id) => stale.includes(nsOf(id)) && nsOf(id) !== '';
      const before = new Set(S.calendars.map((x) => x.id)), had = before.size > 0;
      S.calendars = sortCalendars([...c.items, ...S.calendars.filter((x) => isStale(x.id))]);
      // ten sam kalendarz udostępniony obu kontom pokazujemy raz: kopię z nowo dodanego konta ukrywamy
      const fresh = S.calendars.filter((x) => had && !before.has(x.id));
      for (const x of fresh) if (nsOf(x.id) && S.calendars.some((y) => y !== x && rawOf(y.id) === rawOf(x.id) && !fresh.includes(y))) S.hidden.add(x.id);
      if (fresh.length) noteNew('off', fresh.map((x) => x.id));
      if (c.colors) S.colors = c.colors;
      const known = new Set(S.calendars.map((x) => x.id));
      const gone = [...S.events.values()].filter((e) => !known.has(e.calId)).map((e) => e.key);
      for (const k of gone) S.events.delete(k);
      if (gone.length) await db.eventsTable.delMany(gone);
      if (ensureWindow() || opts.full) { S.sync = {}; }
      if (!S.settings.defaultCal) S.settings.defaultCal = (S.calendars.find((x) => x.primary) || {}).id || null;
      emit('calendars');
      const targets = S.calendars.filter((x) => !S.hidden.has(x.id) && !isStale(x.id));
      let i = 0;
      const worker = async () => { while (i < targets.length) { const cal = targets[i++]; try { await syncCal(cal, { full: !!opts.full }); } catch (e) { if (!e.acct) throw e; } emit('data'); } };
      await Promise.all([worker(), worker(), worker()]);
      await dropExpandedMasters(); emit('data');
      S.lastSync = Date.now();
      await persistMeta();
    } catch (e) {
      if (e instanceof ApiError && e.reauth) { S.authRequired = true; bus.dispatchEvent(new Event('reauth')); }
      else if (e instanceof ApiError && e.offline) S.online = false;
      else { S.lastError = e.message; console.warn('sync', e); }
    } finally { S.syncing = false; syncPromise = null; emit('sync'); }
  })();
  return syncPromise;
}
let rangeTimer = null;
export function ensureRange(d0, d1) {
  const w = S.window; if (!w.min) return;
  if (d0 >= w.min + 2 && d1 <= w.max - 2) return;
  S.window = { min: Math.min(w.min, d0 - 60), max: Math.max(w.max, d1 + 120) };
  S.sync = {};
  clearTimeout(rangeTimer); rangeTimer = setTimeout(() => syncAll({ full: true }), 250);
}
export async function resyncCal(calId) { const c = calById(calId); if (c) { await syncCal(c, { full: true }); await persistMeta(); emit('data'); } }

export async function setCalendarVisible(calId, visible) {
  if (visible) S.hidden.delete(calId); else S.hidden.add(calId);
  captureSet();
  emit('data'); await persistMeta();
  if (visible && !S.sync[calId]) { const c = calById(calId); if (c) { try { await syncCal(c); await persistMeta(); emit('data'); } catch { /* sync ponowi */ } } }
}

// Wydarzenie zapisane w ukrytym kalendarzu znikało z ekranu zaraz po zapisie, choć było w Google: taki kalendarz włączamy i mówimy o tym
function reveal(calId) {
  const c = calById(calId); if (!c || !S.hidden.has(calId)) return;
  setCalendarVisible(calId, true).catch(() => { /* zapis ustawień ponowi się przy następnej zmianie */ });
  setTimeout(() => syncAll(), 1500); // w czasie ukrycia kalendarz nie był odświeżany
  bus.dispatchEvent(new CustomEvent('revealed', { detail: { id: calId, name: calName(c) } }));
}

// ---- zestawy kalendarzy ------------------------------------------------------------------------------------------------
// Zestaw = które kalendarze i projekty zadań są ukryte. Zmiana widoczności przy włączonym zestawie zapisuje się w tym zestawie.
export const calSets = () => S.settings.calSets || [];
export const activeSet = () => calSets().find((x) => x.id === S.settings.activeSet) || null;
export function captureSet() {
  const a = activeSet(); if (!a) return;
  a.off = [...S.hidden]; a.offLists = [...(S.settings.hiddenTaskLists || [])];
}
// nowy kalendarz albo projekt pojawia się tylko w zestawie, który jest włączony, i w pierwszym (podstawowym)
export function noteNew(field, ids) {
  const cur = activeSet();
  calSets().forEach((x, i) => { if (i > 0 && x !== cur) x[field] = [...new Set([...(x[field] || []), ...ids])]; });
  captureSet(); saveSettings();
}
export function createSet(name) {
  if (!calSets().length) S.settings.calSets = [{ id: 'main', name: 'Default', off: [...S.hidden], offLists: [...(S.settings.hiddenTaskLists || [])] }];
  const s = { id: uid().slice(0, 10), name, off: [...S.hidden], offLists: [...(S.settings.hiddenTaskLists || [])] };
  S.settings.calSets = [...S.settings.calSets, s]; S.settings.activeSet = s.id;
  emit('data'); return saveSettings();
}
export function applySet(id) {
  captureSet();
  const s = calSets().find((x) => x.id === id); if (!s) return;
  S.settings.activeSet = id; S.hidden = new Set(s.off); S.settings.hiddenTaskLists = [...(s.offLists || [])];
  emit('data'); saveSettings();
  syncAll(); // kalendarze, które były ukryte, mogą mieć stare dane
}
export function renameSet(id, name) { const s = calSets().find((x) => x.id === id); if (s) s.name = name; emit('data'); return saveSettings(); }
export function deleteSet(id) {
  const rest = calSets().filter((x) => x.id !== id);
  const was = S.settings.activeSet === id;
  if (was) applySet(calSets()[0].id);
  S.settings.calSets = rest.length > 1 ? rest : []; if (!S.settings.calSets.length) S.settings.activeSet = null;
  emit('data'); return saveSettings();
}
// ---- zarządzanie kalendarzami (od razu w Google, dlatego potrzebny internet) ----
export async function createCalendar({ name, color, account }) {
  const c = await api.calendarCreate({ summary: name, color }, account);
  S.calendars = sortCalendars([...S.calendars.filter((x) => x.id !== c.id), c]);
  noteNew('off', [c.id]); emit('calendars'); await persistMeta(); syncAll();
  return c;
}
export async function editCalendar(c, { name, color }) {
  const owner = c.accessRole === 'owner', ch = { owner };
  if (name && name !== calName(c)) { ch.summary = name; ch.override = !!c.summaryOverride; }
  if (color && color !== c.backgroundColor) ch.color = color;
  if (!ch.summary && !ch.color) return;
  await api.calendarPatch(c.id, ch);
  const x = calById(c.id) || c;
  if (ch.summary) { if (owner) x.summary = name; if (!owner || c.summaryOverride) x.summaryOverride = name; }
  if (ch.color) x.backgroundColor = color;
  S.calendars = sortCalendars(S.calendars); emit('calendars'); await persistMeta();
}
// własny kalendarz znika z Google razem z wydarzeniami; cudzy tylko z listy na tym koncie
export async function removeCalendar(c) {
  await api.calendarDelete(c.id, c.accessRole === 'owner' ? 'delete' : 'unsubscribe');
  await dropCals((id) => id === c.id);
}
async function dropCals(gone) {
  const ops = S.queue.filter((q) => gone(q.calId) || (q.dest && gone(q.dest)));
  S.queue = S.queue.filter((q) => !ops.includes(q)); await db.queueTable.delMany(ops.map((q) => q.qid));
  S.calendars = S.calendars.filter((c) => !gone(c.id));
  const ev = [...S.events.values()].filter((e) => gone(e.calId)).map((e) => e.key);
  for (const k of ev) S.events.delete(k); await db.eventsTable.delMany(ev);
  for (const k of Object.keys(S.sync)) if (gone(k)) delete S.sync[k];
  for (const id of [...S.hidden]) if (gone(id)) S.hidden.delete(id);
  if (S.settings.defaultCal && gone(S.settings.defaultCal)) S.settings.defaultCal = (S.calendars.find((x) => x.primary) || {}).id || null;
  for (const x of calSets()) x.off = x.off.filter((i) => !gone(i));
  emit('calendars'); await saveSettings();
}
// konto usunięte z aplikacji: czyścimy jego kalendarze, wydarzenia i czekające zmiany
export async function dropAccount(ns) {
  if (!ns) return;
  await dropCals((id) => nsOf(id) === ns);
  for (const x of calSets()) x.offLists = (x.offLists || []).filter((i) => nsOf(i) !== ns);
  emit('data'); await saveSettings();
}

// ---- kolejka zmian ---------------------------------------------------------------------------------------------------
let qseq = Date.now();
async function enqueue(op) {
  // koalescencja
  const same = (x) => x.calId === op.calId && x.id === op.id && !x.sending; // do żądania, które już wyszło, nic się nie dopisze
  touch(op.calId, op.id, op.type === 'delete' ? { gone: true } : {}); if (op.dest) touch(op.dest, op.id);
  if (op.type === 'patch') {
    const ins = S.queue.find((x) => x.type === 'insert' && same(x));
    if (ins) { ins.body = mergeNulls({ ...ins.body }, op.body); await db.queueTable.putMany([ins]); return; }
    const pt = S.queue.find((x) => x.type === 'patch' && same(x));
    if (pt) { pt.body = mergePatch(pt.body, op.body); await db.queueTable.putMany([pt]); return; }
  }
  if (op.type === 'delete') {
    const ins = S.queue.find((x) => x.type === 'insert' && same(x));
    const rm = S.queue.filter((x) => same(x) && (x.type === 'patch' || x.type === 'insert'));
    if (rm.length) { S.queue = S.queue.filter((x) => !rm.includes(x)); await db.queueTable.delMany(rm.map((x) => x.qid)); }
    if (ins) return;
  }
  op.qid = ++qseq;
  S.queue.push(op); await db.queueTable.putMany([op]);
}
async function dropOp(op) { S.queue = S.queue.filter((x) => x !== op); await db.queueTable.delMany([op.qid]); }
export const pendingCount = () => S.queue.length;

const setLocal = (raw, calId) => { const ev = norm(raw, calId); S.events.set(ev.key, ev); return ev; };
async function putLocal(raw, calId) { const ev = setLocal(raw, calId); await db.eventsTable.putMany([evRecord(ev)]); return ev; }
async function delLocal(calId, id) { const k = keyOf(calId, id); S.events.delete(k); await db.eventsTable.delMany([k]); }

// odpowiedź z Google + zmiany, które czekają jeszcze w kolejce: na ekranie zostaje najnowsza wersja
async function settleLocal(r, calId, op) {
  const later = S.queue.filter((x) => x !== op && x.id === op.id && x.calId === op.calId);
  touch(calId, r.id, { updated: r.updated });
  if (later.some((x) => x.type === 'delete' || x.type === 'move')) return;
  let raw = r; for (const x of later) if (x.type === 'patch') raw = mergeNulls(JSON.parse(JSON.stringify(raw)), x.body);
  await putLocal(raw, calId);
}
async function runOp(op) {
  op.sending = true;
  if (op.type === 'insert') {
    try { const r = await api.insert(op.calId, op.body); await settleLocal(r, op.calId, op); }
    catch (e) { if (e instanceof ApiError && e.status === 409) { const r = await api.patch(op.calId, op.id, op.body); await settleLocal(r, op.calId, op); } else throw e; }
  } else if (op.type === 'patch') {
    const r = await api.patch(op.calId, op.id, op.body);
    await settleLocal(r, op.calId, op);
  } else if (op.type === 'delete') {
    try { await api.remove(op.calId, op.id); } catch (e) { if (!(e instanceof ApiError && (e.status === 404 || e.status === 410))) throw e; }
    touch(op.calId, op.id, { gone: true });
  } else if (op.type === 'move') {
    const r = await api.move(op.calId, op.id, op.dest);
    touch(op.calId, op.id, { gone: true }); touch(op.dest, r.id, { updated: r.updated });
    const later = S.queue.filter((x) => x !== op && x.calId === op.dest && x.id === op.id);
    if (!later.some((x) => x.type === 'delete' || x.type === 'move')) { let raw = r; for (const x of later) if (x.type === 'patch') raw = mergeNulls(JSON.parse(JSON.stringify(raw)), x.body); await putLocal(raw, op.dest); }
    if (!S.queue.some((x) => x !== op && x.type === 'move' && x.id === op.id && x.dest === op.calId)) await delLocal(op.calId, op.id); // chyba że zaraz wraca do tego kalendarza
    if (r.id !== op.id) await delLocal(op.dest, op.id);
  }
}
let flushPromise = null;
export function flush() {
  if (flushPromise) return flushPromise;
  flushPromise = (async () => {
    let resync = false;
    const batch = [...S.queue];
    for (const op of batch) {
      if (op.hold && op.hold > Date.now()) continue;
      if (blocked(op)) continue;
      try { await runOp(op); await dropOp(op); S.online = true; if (op.body?.recurrence) setTimeout(() => syncAll(), 600); } // seria: od razu pobierz jej kolejne dni
      catch (e) {
        delete op.sending;
        if (e instanceof ApiError && e.reauth) { S.authRequired = true; bus.dispatchEvent(new Event('reauth')); return { stalled: true }; }
        if (e instanceof ApiError && e.acct) continue;
        if (e instanceof ApiError && e.transient) { if (e.offline) S.online = false; return { stalled: true }; }
        // błąd trwały: porzucamy operację, pokazujemy powód i odświeżamy dane z serwera
        await dropOp(op); resync = true;
        if (op.type === 'insert') { await delLocal(op.calId, op.id); touch(op.calId, op.id, { gone: true }); emit('data'); bus.dispatchEvent(new CustomEvent('insert-rejected', { detail: { id: op.id } })); } // Google nie przyjął wydarzenia: nie udajemy, że istnieje
        toast(`Could not save the change: ${e.message}`, 'error');
      }
    }
    if (resync) setTimeout(() => syncAll({ full: true }), 50);
    emit('queue');
    if (S.queue.some((q) => !batch.includes(q) && !blocked(q) && !(q.hold > Date.now()))) setTimeout(() => flush(), 30); // zmiany dodane w trakcie wysyłania
    return { stalled: false };
  })().finally(() => { flushPromise = null; });
  return flushPromise;
}
let kickTimer = null;
const kick = (ms = 0) => { clearTimeout(kickTimer); kickTimer = setTimeout(() => { flush().then(() => emit('queue')); }, ms); };

// ---- szkic <-> zdarzenie -----------------------------------------------------------------------------------------
export function draftFromEvent(ev) {
  const r = ev.raw.reminders;
  const rem = !r || r.useDefault ? { mode: 'default', list: [] } : { mode: (r.overrides || []).length ? 'custom' : 'none', list: [...new Set((r.overrides || []).map((x) => x.minutes))], raw: r.overrides || [] }; // raw: pamięta, które przypomnienia są mailowe
  return {
    id: ev.id, calId: ev.calId, title: ev.title, allDay: ev.allDay, location: ev.location, notes: ev.notes, colorId: ev.colorId, travel: ev.travel || 0, bgImage: ev.bgImage || null, grad: ev.grad || null,
    startMs: ev.allDay ? D.msAt(ev.s, 9 * 60) : ev.s, endMs: ev.allDay ? D.msAt(ev.s, 10 * 60) : ev.e,
    startDay: ev.startDay, endDay: ev.allDay ? ev.endDay : ev.startDay, reminders: rem, rrule: null, rruleChanged: false,
  };
}
export function newDraft({ day, startMin, endMin, allDay = false, calId } = {}) {
  const cal = (calId && calById(calId)) || defaultCalendar();
  const d = day ?? D.today();
  const sm = startMin ?? 9 * 60;
  return {
    id: null, calId: cal?.id || null, title: '', allDay, location: '', notes: '', colorId: null, travel: 0, bgImage: null, grad: null,
    startMs: D.msAt(d, sm), endMs: D.msAt(d, endMin ?? sm + 60), startDay: d, endDay: d,
    reminders: { mode: 'default', list: [] }, rrule: null, rruleChanged: false,
  };
}
export function toBody(dr, { instance = false } = {}) {
  const b = {
    summary: dr.title || null, location: dr.location || null, description: dr.notes || null, colorId: dr.colorId || null,
    extendedProperties: { private: { travelMin: String(dr.allDay ? 0 : (dr.travel || 0)), bgImage: dr.bgImage || '', grad: dr.grad || '' } },
  };
  if (dr.allDay) {
    b.start = { date: D.isoDate(dr.startDay), dateTime: null, timeZone: null };
    b.end = { date: D.isoDate(dr.endDay + 1), dateTime: null, timeZone: null };
  } else {
    b.start = { dateTime: D.toGoogleDateTime(dr.startMs), timeZone: D.TZ, date: null };
    b.end = { dateTime: D.toGoogleDateTime(dr.endMs), timeZone: D.TZ, date: null };
  }
  const r = dr.reminders;
  b.reminders = r.mode === 'default' ? { useDefault: true } : { useDefault: false, overrides: (r.mode === 'none' ? [] : r.list).flatMap((m) => { const own = (r.raw || []).filter((x) => x.minutes === m); return own.length ? own.map((x) => ({ method: x.method, minutes: m })) : [{ method: 'popup', minutes: m }]; }).slice(0, 5) };
  if (!instance && (dr.rruleChanged || !dr.id)) b.recurrence = dr.rrule ? [dr.rrule, ...(dr.rruleExtra || [])] : null;
  return b;
}
function stripNulls(o) { // dla insertu: bez kluczy null
  if (Array.isArray(o)) return o;
  if (!isObj(o)) return o;
  const r = {}; for (const [k, v] of Object.entries(o)) { if (v === null) continue; r[k] = stripNulls(v); } return r;
}
function needOnline() {
  if (!S.online && !navigator.onLine) throw new ApiError(0, { message: 'Changes to recurring events need an internet connection.' });
}

// ---- mutacje --------------------------------------------------------------------------------------------------------------
const soon = (pr) => Promise.race([pr.catch((e) => console.warn('db', e)), new Promise((res) => setTimeout(res, 400))]);
export async function createEvent(draft) {
  const id = uid();
  const body = stripNulls(toBody({ ...draft, id: null }));
  body.id = id;
  const now = new Date().toISOString();
  const raw = { kind: 'calendar#event', status: 'confirmed', created: now, updated: now, ...body };
  // ekran i kolejka od razu, zapis w pamięci telefonu w tle: zacięta pamięć nie może schować wydarzenia
  const ev = setLocal(raw, draft.calId);
  const saved = Promise.all([db.eventsTable.putMany([evRecord(ev)]), enqueue({ type: 'insert', calId: draft.calId, id, body })]);
  reveal(draft.calId); emit('data'); kick(20);
  await soon(saved);
  return ev;
}
export async function updateEvent(ev, draft, scope = 'this') {
  const inst = !!ev.recurringId;
  if (!inst || scope === 'this') {
    const body = toBody(draft, { instance: inst });
    // zmiana kalendarza (dozwolona tylko dla zwykłych wydarzeń i całych serii)
    // jak przy dodawaniu: najpierw ekran i kolejka, bez czekania na pamięć telefonu; wydarzenie jest widoczne w każdej chwili
    const move = draft.calId && draft.calId !== ev.calId && !inst;
    const raw = mergeNulls(JSON.parse(JSON.stringify((S.events.get(ev.key) || ev).raw)), body);
    const now = setLocal(raw, move ? draft.calId : ev.calId); if (move) S.events.delete(ev.key);
    const saved = Promise.all([move ? db.eventsTable.delMany([ev.key]) : null, db.eventsTable.putMany([evRecord(now)]),
      enqueue({ type: 'patch', calId: ev.calId, id: ev.id, body }), move ? enqueue({ type: 'move', calId: ev.calId, id: ev.id, dest: draft.calId }) : null]);
    if (move) reveal(draft.calId);
    emit('data'); kick(20);
    await soon(saved);
    return;
  }
  needOnline();
  const master = await getMaster(ev);
  const r = await (scope === 'all' ? patchSeries : splitSeries)(ev, draft, master);
  if (draft.calId && draft.calId !== ev.calId) reveal(draft.calId);
  return r;
}
export async function getMaster(ev) {
  const id = ev.recurringId || ev.id;
  try {
    const m = await api.getEvent(ev.calId, id);
    keepMaster(ev.calId, m); persistMeta();
    return m;
  } catch (e) { if (e instanceof ApiError && e.offline) throw new ApiError(0, { message: 'No connection. Cannot read the series rule.' }); throw e; }
}
const keepMaster = (calId, m) => { S.masters[calMasterKey(calId, m.id)] = { recurrence: m.recurrence || [], start: m.start, end: m.end }; };
export const calMasterKey = (calId, id) => calId + KEY_SEP + id;
export const cachedMaster = (ev) => S.masters[calMasterKey(ev.calId, ev.recurringId || ev.id)] || null;
// miejsce wystąpienia w serii: wydarzenie przesunięte osobno pamięta swój pierwotny termin
function slotOf(ev) {
  const o = ev.raw?.originalStartTime;
  if (o?.date) return { day: D.dayFromIso(o.date), min: 0, ms: D.msAt(D.dayFromIso(o.date), 0) };
  const ms = o?.dateTime ? Date.parse(o.dateTime) : ev.allDay ? D.msAt(ev.startDay, 0) : ev.s;
  return { day: D.dayOf(ms), min: ev.allDay && !o ? 0 : D.minOf(ms), ms };
}
const masterStart = (m) => { const all = !!m.start.date, ms = all ? 0 : Date.parse(m.start.dateTime); return { all, day: all ? D.dayFromIso(m.start.date) : D.dayOf(ms), min: all ? 0 : D.minOf(ms) }; };
const draftDay = (dr) => (dr.allDay ? dr.startDay : D.dayOf(dr.startMs));
function whenBody(draft, day) { // początek i koniec z szkicu, ale od podanego dnia (czas ścienny, odporny na zmianę czasu)
  if (draft.allDay) return { start: { date: D.isoDate(day), dateTime: null, timeZone: null }, end: { date: D.isoDate(day + (draft.endDay - draft.startDay) + 1), dateTime: null, timeZone: null } };
  const ns = D.msAt(day, D.minOf(draft.startMs));
  return { start: { dateTime: D.toGoogleDateTime(ns), timeZone: D.TZ, date: null }, end: { dateTime: D.toGoogleDateTime(ns + (draft.endMs - draft.startMs)), timeZone: D.TZ, date: null } };
}
const waitsForNet = (e) => e instanceof ApiError && (e.transient || e.reauth || e.acct);
// po udanym zapisie samo odświeżenie nie może zgłosić błędu: dane dociągnie najbliższa synchronizacja
async function refreshCals(...ids) { for (const id of new Set(ids.filter(Boolean))) { try { await resyncCal(id); } catch { setTimeout(() => syncAll(), 3000); } } }
async function patchSeries(ev, draft, master) {
  const body = toBody(draft, { instance: false });
  const m = masterStart(master), timeChanged = draft.allDay !== ev.allDay || (draft.allDay ? draft.startDay !== ev.startDay || draft.endDay !== ev.endDay : draft.startMs !== ev.s || draft.endMs !== ev.e);
  if (!draft.rruleChanged) delete body.recurrence;
  if (timeChanged) {
    const to = draftDay(draft), slot = slotOf(ev), moved = to !== ev.startDay;
    let day = m.day + (moved ? to - slot.day : 0), rec = null;
    if (!draft.rruleChanged) {
      const rule = ruleLine(master), next = rule && moved ? shiftRule(rule, slot.day, to) : null;
      if (next) { rec = master.recurrence.map((x) => (x === rule ? next : x)); day = firstMatch(next, m.day, to - slot.day); } // dzień zapisany w regule idzie za wydarzeniem
      if (draft.allDay !== m.all) rec = retypeRecurrence(rec || master.recurrence || [], draft.allDay, draft.allDay ? 0 : D.minOf(draft.startMs), m.min);
    }
    if (rec) body.recurrence = rec;
    Object.assign(body, whenBody(draft, day));
  } else { delete body.start; delete body.end; }
  const r = await api.patch(ev.calId, master.id, body); keepMaster(ev.calId, r);
  if (draft.calId && draft.calId !== ev.calId) await api.move(ev.calId, master.id, draft.calId);
  await refreshCals(ev.calId, draft.calId);
  return r;
}
function ruleLine(master) { return (master.recurrence || []).find((x) => /^RRULE:/i.test(x)); }
// reguła urwana tuż przed tym wystąpieniem i liczba wystąpień, które zostają w pierwszej części
function cutRule(master, rule, slot) {
  const pr = parseRule(rule), m = masterStart(master), cut = { ...pr }; let n = null;
  if (pr.count) { n = countBefore(rule, m.day, slot.day, m.min); cut.count = n; cut.until = null; }
  else cut.until = m.all ? untilString(slot.day - 1, true) : untilFromMs(slot.ms - 1000);
  return { rule: buildRule(cut), n };
}
// wystąpienia przesunięte osobno żyją poza regułą, więc po urwaniu serii usuwamy je wprost
async function dropMovedFrom(ev, slot) {
  const list = [...S.events.values()].filter((x) => x.calId === ev.calId && x.recurringId === ev.recurringId && x.raw?.originalStartTime && slotOf(x).ms >= slot.ms && (x.allDay ? D.msAt(x.startDay, 0) : x.s) !== slotOf(x).ms);
  for (const x of list) { try { await api.remove(x.calId, x.id); } catch (e) { if (waitsForNet(e)) await enqueue({ type: 'delete', calId: x.calId, id: x.id }); } }
}
async function splitSeries(ev, draft, master) {
  const rule = ruleLine(master);
  if (!rule) return patchSeries(ev, draft, master);
  const m = masterStart(master), slot = slotOf(ev), to = draftDay(draft);
  if (slot.day === m.day && slot.min === m.min) return patchSeries(ev, draft, master);
  const pr = parseRule(rule), cut = cutRule(master, rule, slot), others = (master.recurrence || []).filter((x) => x !== rule);
  const body = stripNulls(toBody({ ...draft, id: null }));
  let next = draft.rruleChanged ? draft.rrule : buildRule(pr.count ? { ...pr, count: Math.max(1, pr.count - cut.n) } : pr), day = to;
  if (next && !draft.rruleChanged && to !== slot.day) { const sh = shiftRule(next, slot.day, to); if (sh) { next = sh; day = firstMatch(sh, slot.day, to - slot.day); } }
  let rec = next ? [next, ...others] : [];
  if (draft.allDay !== m.all) rec = [...(draft.rruleChanged ? rec.slice(0, 1) : []), ...retypeRecurrence(draft.rruleChanged ? rec.slice(1) : rec, draft.allDay, draft.allDay ? 0 : D.minOf(draft.startMs), m.min)];
  delete body.recurrence; if (rec.length) body.recurrence = rec;
  Object.assign(body, stripNulls(whenBody(draft, day)));
  body.id = uid();
  const calId = draft.calId || ev.calId;
  // Najpierw nowa część, dopiero potem urwanie starej: zerwane połączenie nigdy nie zostawia dziury w kalendarzu.
  const undoNew = () => enqueue({ type: 'delete', calId, id: body.id });
  try { await api.insert(calId, body); }
  catch (e) { if (e instanceof ApiError && e.transient) await undoNew(); throw e; } // nie wiemy, czy Google ją dostał: sprzątamy, gdy wróci łączność
  const patch = { recurrence: [cut.rule, ...others] };
  try { keepMaster(ev.calId, await api.patch(ev.calId, master.id, patch)); }
  catch (e) {
    if (!waitsForNet(e)) { await undoNew(); kick(); throw e; }
    await enqueue({ type: 'patch', calId: ev.calId, id: master.id, body: patch }); emit('queue'); // nowa część już jest: urwanie starej poczeka w kolejce
  }
  await dropMovedFrom(ev, slot);
  await refreshCals(ev.calId, draft.calId);
}

// Usuwanie. Zwraca funkcję "cofnij" (zmiana jest wstrzymana na kilka sekund, więc cofnięcie jest bezpieczne).
export const UNDO_MS = 6000;
export async function deleteEvent(ev, scope = 'this') {
  const inst = !!ev.recurringId;
  if (inst && scope === 'following') {
    needOnline();
    const master = await getMaster(ev), rule = ruleLine(master), m = masterStart(master), slot = slotOf(ev);
    if (!rule || (slot.day === m.day && slot.min === m.min)) return deleteEvent({ ...ev, recurringId: ev.recurringId, id: ev.id }, 'all');
    keepMaster(ev.calId, await api.patch(ev.calId, master.id, { recurrence: [cutRule(master, rule, slot).rule, ...(master.recurrence || []).filter((x) => x !== rule)] }));
    await dropMovedFrom(ev, slot);
    await refreshCals(ev.calId);
    return null;
  }
  const targetId = inst && scope === 'all' ? ev.recurringId : ev.id;
  const removed = [];
  if (inst && scope === 'all') for (const x of S.events.values()) { if (x.calId === ev.calId && (x.recurringId === ev.recurringId || x.id === ev.recurringId)) removed.push(x); }
  else for (const x of S.events.values()) if (x.key === ev.key || (!inst && x.calId === ev.calId && x.recurringId === ev.id)) removed.push(x); // wzorzec serii razem z wystąpieniami
  for (const x of removed) await delLocal(x.calId, x.id);
  const snapshot = [...S.queue];
  const op = { type: 'delete', calId: ev.calId, id: targetId, hold: Date.now() + UNDO_MS };
  await enqueue(op);
  const dropped = snapshot.filter((q) => !S.queue.includes(q)); // zmiany, które usunięcie wyparło z kolejki
  emit('data');
  setTimeout(() => kick(), UNDO_MS + 50);
  return async function undo() {
    // przywróć lokalnie i usuń wstrzymaną operację
    await dropOp(op); touch(ev.calId, targetId); S.queue.push(...dropped); await db.queueTable.putMany(dropped);
    for (const x of removed) await putLocal(x.raw, x.calId);
    emit('data'); kick();
  };
}

// Przesuwanie i zmiana czasu trwania gestem
export async function reschedule(ev, { startMs, endMs, startDay, endDay }, scope = 'this') {
  const d = draftFromEvent(ev);
  if (ev.allDay) { d.startDay = startDay; d.endDay = endDay; } else { d.startMs = startMs; d.endMs = endMs; d.startDay = D.dayOf(startMs); d.endDay = D.dayOf(startMs); }
  return updateEvent(ev, d, scope);
}

// ---- wyszukiwanie ----------------------------------------------------------------------------------------------------------------
export function searchLocal(q) {
  const f = D.fold(q).trim(); if (!f) return [];
  const words = f.split(/\s+/);
  const out = [];
  for (const ev of S.events.values()) {
    if (ev.status === 'cancelled' || S.hidden.has(ev.calId)) continue;
    const hay = D.fold(`${ev.title} ${ev.location} ${ev.notes} ${calName(calById(ev.calId))}`);
    if (words.every((w) => hay.includes(w))) out.push(ev);
  }
  return out;
}
export async function searchRemote(q) {
  const t = D.today();
  const res = [];
  const cals = S.calendars.filter((c) => !S.hidden.has(c.id));
  await Promise.all(cals.map(async (c) => {
    try {
      const r = await api.events(c.id, { q, timeMin: iso(t - 730), timeMax: iso(t + 730) });
      for (const raw of r.items) if (raw.status !== 'cancelled') res.push(norm(raw, c.id));
    } catch { /* pomijamy pojedyncze błędy */ }
  }));
  return res;
}

export async function logoutAndWipe() {
  try { await api.logout(); } catch { /* */ }
  S.events.clear(); S.calendars = []; S.user = null; S.queue = []; S.sync = {};
  await db.wipe(); emit('data');
}
export function setUser(u) { S.user = u; persistMeta(); }
export { ApiError };
