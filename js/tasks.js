import { needsSignIn, nsOf } from './accounts.js?v=20270101145233';
// Zadania: Google Tasks (listy = projekty, podzadania, termin jako sama data) + pola, których Google nie ma
// (priorytet, godzina, tagi, powtarzanie), zapisywane w stopce notatki zadania: "[kal: p3 t17:30 #dom r:FREQ=WEEKLY]".
// Zmiany działają offline: są zapisywane lokalnie od razu i wysyłane w kolejności, gdy wróci łączność.
import * as D from './dates.js?v=20270101145233';
import { api, ApiError } from './api.js?v=20270101145233';
import * as db from './db.js?v=20270101145233';
import { S, emit, bus, uid, syncAll, saveSettings, captureSet, noteNew, keyHash } from './store.js?v=20270101145233';
import { parseQuick } from './parser.js?v=20270101145233';
import { parseRule, expandDays } from './rrule.js?v=20270101145233';

export const T = { lists: [], tasks: [], queue: [], status: 'idle', syncing: false, lastSync: 0, loaded: false, message: '', kvIds: {}, metaKnown: false };
export const SEP = '\u0001';
export const UNDO_MS = 6000;
const toast = (msg, kind = 'info') => bus.dispatchEvent(new CustomEvent('toast', { detail: { msg, kind } }));
export const PALETTE = ['#4f8cff', '#33b679', '#f6bf26', '#e67c73', '#9e69af', '#039be5', '#f4511e', '#8e8e93'];

// ---- stopka z polami dodatkowymi ----------------------------------------------------------------------------------
const FOOT = /(?:\n{1,2}|^)\[kal:([^\]]*)\]\s*$/;
export function parseNotes(raw) {
  const text = String(raw || '');
  const m = FOOT.exec(text);
  const ex = { p: 0, time: null, end: null, color: null, grad: null, tags: [], rep: null, skip: false, head: null };
  if (!m) return { notes: text, ...ex };
  for (const tok of m[1].trim().split(/\s+/)) {
    if (tok === 'x') ex.skip = true; // „Won't do”: zamknięte bez wykonania
    else if (/^s:[a-z0-9]{3,10}$/.test(tok)) ex.head = tok.slice(2); // nagłówek w projekcie
    else if (/^p[1-3]$/.test(tok)) ex.p = +tok[1];
    else if (/^t\d{2}:\d{2}(-\d{2}:\d{2})?$/.test(tok)) {
      const [a, b] = tok.slice(1).split('-'); const mins = (s) => { const [hh, mm] = s.split(':').map(Number); return hh < 24 && mm < 60 ? hh * 60 + mm : (hh === 24 && mm === 0 ? 1440 : null); };
      ex.time = mins(a); if (b) ex.end = mins(b);
    }
    else if (/^c:[0-9a-fA-F]{6}$/.test(tok)) ex.color = '#' + tok.slice(2).toLowerCase();
    else if (/^g:[0-9a-fA-F]{6}-\d{1,3}$/.test(tok)) ex.grad = tok.slice(2).toLowerCase();
    else if (tok.startsWith('#') && tok.length > 1) ex.tags.push(tok.slice(1));
    else if (tok.startsWith('r:') && tok.length > 2) ex.rep = 'RRULE:' + tok.slice(2);
  }
  if (ex.time == null || ex.end == null || ex.end <= ex.time) ex.end = null;
  return { notes: text.slice(0, m.index), ...ex };
}
export function composeNotes(notes, ex) {
  const parts = [];
  if (ex.skip) parts.push('x');
  if (ex.p) parts.push('p' + ex.p);
  if (ex.time != null) parts.push('t' + D.fmtTime(ex.time) + (ex.end != null && ex.end > ex.time ? '-' + D.fmtTime(ex.end) : ''));
  if (ex.color) parts.push('c:' + String(ex.color).replace('#', '').toLowerCase());
  if (ex.color && ex.grad) parts.push('g:' + ex.grad);
  for (const t of ex.tags || []) parts.push('#' + t);
  if (ex.head) parts.push('s:' + ex.head);
  if (ex.rep) parts.push('r:' + ex.rep.replace(/^RRULE:/i, ''));
  const base = String(notes || '').replace(/\s+$/, '');
  if (!parts.length) return base;
  return (base ? base + '\n\n' : '') + `[kal: ${parts.join(' ')}]`;
}
export const cleanTag = (s) => String(s || '').replace(/^#+/, '').toLowerCase().replace(/[^a-z0-9_\-ąćęłńóśźż]/g, '');

// ---- model --------------------------------------------------------------------------------------------------------------
export function normTask(raw, listId) {
  const x = parseNotes(raw.notes);
  const due = raw.due ? D.dayFromIso(raw.due) : null;
  return {
    key: listId + SEP + raw.id, id: raw.id, listId, raw, title: raw.title || '', notes: x.notes, done: raw.status === 'completed', skip: raw.status === 'completed' && x.skip,
    due, parent: raw.parent || null, position: raw.position || '', p: x.p, time: x.time, end: x.end, color: x.color, grad: x.grad, tags: x.tags, rep: x.rep, head: x.head,
    completed: raw.completed ? Date.parse(raw.completed) : null, updated: raw.updated ? Date.parse(raw.updated) : 0,
  };
}
const dueIso = (day) => D.isoDate(day) + 'T00:00:00.000Z';
export const isTmp = (id) => String(id).startsWith('tmp_');
export const listById = (id) => T.lists.find((l) => l.id === id);
export const taskById = (listId, id) => T.tasks.find((t) => t.listId === listId && t.id === id);
// projekt bez wybranego koloru: paleta szablonu, a w Classic pierwszy kolor idzie za akcentem
const TPL_PALETTE = {
  bloom: ['#c2587f', '#7f9f78', '#d9a441', '#d98273', '#9e69af', '#b98a9a', '#cf5f6f', '#8f7f86'],
  iron: ['#e2501f', '#7d8791', '#d9a100', '#5f8a3c', '#b0743a', '#a33b2a', '#55606b', '#8c7f5a'],
  cyber: ['#ff2e88', '#19b8d8', '#8a5cff', '#e0b000', '#1fb88a', '#ff6a3d', '#4f6bff', '#8088a8'],
  pixel: ['#2a9c43', '#e23b3b', '#3b8fe8', '#e08a00', '#a04fd6', '#12a594', '#b0713a', '#7a7890'],
  calm: ['#7f968c', '#b09a7e', '#8d95ab', '#b08a8a', '#9a8fa8', '#7d9aa6', '#a3a07c', '#8f9391'],
  paper: ['#4a68cf', '#2f9a78', '#e07a4a', '#a556b8', '#c99a1e', '#d0506a', '#3b93b5', '#77809a'],
  ruby: ['#4b7fb8', '#d98a2b', '#8a7d78', '#4c9a64', '#8f63b5', '#c2577f', '#2f9a94', '#cf2f3d'],
  cloud: ['#5b8fe0', '#5fae88', '#e3a72f', '#d9707a', '#9a80d0', '#4fa9b8', '#d98a5a', '#8b96a8'],
  silk: ['#b57cc8', '#e08fae', '#e39a7c', '#8f94d6', '#c8945a', '#7fb0a4', '#cf6f93', '#9b8aa6'],
};
const autoPalette = () => {
  const p = TPL_PALETTE[S.settings.template]; if (p) return p;
  const a = S.settings.theme === 'pink' ? '#d4618f' : S.settings.accent;
  return a && a !== '#007aff' ? [a, ...PALETTE.slice(1)] : PALETTE;
};
export const listColor = (listId) => { const ov = S.settings.listColors?.[listId]; if (ov) return ov; const i = T.lists.findIndex((l) => l.id === listId); const pal = autoPalette(); return pal[(i < 0 ? 0 : i) % pal.length]; };
const bySibling = (a, b) => (a.position < b.position ? -1 : a.position > b.position ? 1 : a.seq - b.seq);
let seqN = 0;
export function childrenOf(t) { return T.tasks.filter((x) => x.listId === t.listId && x.parent === t.id).sort(bySibling); }
export function topLevel(listId) { return T.tasks.filter((x) => x.listId === listId && !x.parent).sort(bySibling); }
// Zadania listy w kolejności drzewa (rodzic, jego podzadania)
export function treeOf(listId) {
  const out = [];
  for (const t of topLevel(listId)) { out.push(t); out.push(...childrenOf(t)); }
  return out;
}
const LATE_COLOR = '#ff3b30';
export const tasksEnabled = () => S.settings.tasksOn !== false;
export const openCount = (listId) => T.tasks.filter((t) => t.listId === listId && !t.done).length;

// ---- przypięte i zarchiwizowane projekty: trzymane w ukrytej liście Google Tasks, żeby były takie same na każdym urządzeniu
export const META_TITLE = 'Calendar app · settings';
const metaOf = () => { const m = S.settings.taskMeta; return m && Array.isArray(m.pinned) && Array.isArray(m.archived) ? m : (S.settings.taskMeta = { pinned: [], archived: [] }); };
export const isArchived = (id) => metaOf().archived.includes(id);
export const isPinned = (id) => metaOf().pinned.includes(id);
export const activeLists = () => T.lists.filter((l) => !isArchived(l.id));
function setMetaFlag(key, id, on) {
  const m = metaOf(), set = new Set(m[key]);
  if (on) set.add(id); else set.delete(id);
  S.settings.taskMeta = { ...m, [key]: [...set] };
  if (key === 'archived' && on) S.settings.taskMeta.pinned = S.settings.taskMeta.pinned.filter((x) => x !== id);
  S.settings.taskMetaDirty = true; metaRev++; saveSettings(); changed(); pushMeta();
}
export const setPinned = (id, on) => setMetaFlag('pinned', id, on);
export const setArchived = (id, on) => setMetaFlag('archived', id, on);
// kolejność projektów: az, za, count (najwięcej do zrobienia) albo manual (własna, w `order`)
export const projSort = () => (['az', 'za', 'count', 'manual'].includes(metaOf().sort) ? metaOf().sort : 'az');
export function setProjSort(sort, order = null) {
  S.settings.taskMeta = { ...metaOf(), sort, ...(order ? { order } : {}) };
  S.settings.taskMetaDirty = true; metaRev++; saveSettings(); changed(); pushMeta();
}
export function sortProjects(lists) {
  const s = projSort(), az = (a, b) => a.title.localeCompare(b.title, 'pl', { numeric: true, sensitivity: 'base' });
  if (s === 'manual') { const pos = new Map((metaOf().order || []).map((id, i) => [id, i])); return [...lists].sort((a, b) => ((pos.get(a.id) ?? 1e6) - (pos.get(b.id) ?? 1e6)) || az(a, b)); }
  if (s === 'count') { const n = new Map(lists.map((l) => [l.id, openCount(l.id)])); return [...lists].sort((a, b) => (n.get(b.id) - n.get(a.id)) || az(a, b)); }
  return [...lists].sort(s === 'za' ? (a, b) => az(b, a) : az);
}
// ---- opis, nagłówki i sortowanie: klucz 'p:<projekt>' albo 'v:<lista>'; każdy klucz to osobny wpis w tej samej ukrytej liście
const kvAll = () => S.settings.taskKV || {};
export const kvGet = (k) => kvAll()[k] || {};
const kvDirty = (k) => { S.settings.taskKVDirty = [...new Set([...(S.settings.taskKVDirty || []), k])]; metaRev++; saveSettings(); changed(); pushMeta(); };
export function kvSet(k, patch) { S.settings.taskKV = { ...kvAll(), [k]: { ...kvGet(k), ...patch } }; kvDirty(k); }
function kvDrop(k) { const m = { ...kvAll() }; delete m[k]; S.settings.taskKV = m; kvDirty(k); }
export const headsOf = (listId) => kvGet('p:' + listId).heads || [];
export const headId = (t) => (t.head && !t.parent && headsOf(t.listId).some((x) => x.id === t.head) ? t.head : null);
export const addHead = (listId, title) => { const id = uid().toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 6); kvSet('p:' + listId, { heads: [...headsOf(listId), { id, t: title }] }); return id; };
export const setHeads = (listId, heads) => kvSet('p:' + listId, { heads });
export const setAllDayOrder = (order) => kvSet('v:allday', { order: order.slice(-900) });
const VSORT = { completed: ['date', 'az', 'za'] };
export const sortsFor = (view) => VSORT[view] || (view === 'all' || view === 'none' ? ['date', 'project', 'az', 'za', 'sub', 'manual'] : listById(view) ? ['manual', 'date', 'az', 'za', 'sub'] : ['date', 'az', 'za', 'sub', 'manual']);
const vkey = (view) => (listById(view) ? 'p:' : 'v:') + view;
export const viewSort = (view) => { const s = kvGet(vkey(view)).sort, o = sortsFor(view); return o.includes(s) ? s : o[0]; };
export const setViewSort = (view, sort) => kvSet(vkey(view), { sort });
export const setViewOrder = (view, keys) => kvSet('v:' + view, { sort: 'manual', order: keys.map(keyHash).slice(0, 900) });
const azT = (a, b) => a.title.localeCompare(b.title, 'pl', { numeric: true, sensitivity: 'base' });
export function taskCmp(view) {
  const s = viewSort(view);
  if (s === 'az') return azT;
  if (s === 'za') return (a, b) => azT(b, a);
  if (s === 'sub') { const n = new Map(); for (const t of T.tasks) if (t.parent && !t.done) { const k = t.listId + SEP + t.parent; n.set(k, (n.get(k) || 0) + 1); } return (a, b) => ((n.get(b.key) || 0) - (n.get(a.key) || 0)) || sortFlat(a, b); }
  if (s === 'manual') { if (listById(view)) return bySibling; const pos = new Map((kvGet('v:' + view).order || []).map((x, i) => [x, i])), at = (t) => pos.get(keyHash(t.key)) ?? 1e6; return (a, b) => (at(a) - at(b)) || sortFlat(a, b); }
  return sortFlat;
}
let metaTimer = null, metaBusy = false, metaRev = 0;
function pushMeta(ms = 800) {
  clearTimeout(metaTimer);
  metaTimer = setTimeout(async () => {
    if (!T.metaKnown) return; // przed pierwszą synchronizacją nie wiemy, czy ukryta lista już istnieje; wyśle to synchronizacja
    if (metaBusy) { pushMeta(600); return; }
    metaBusy = true;
    const m = metaOf(), notes = JSON.stringify({ pinned: m.pinned.filter((x) => !isTmp(x)), archived: m.archived.filter((x) => !isTmp(x)), sort: m.sort, order: (m.order || []).filter((x) => !isTmp(x)) });
    try {
      if (!T.metaListId) { const l = await api.tasklistCreate({ title: META_TITLE }); T.metaListId = l.id; T.metaTaskId = null; }
      if (S.settings.taskMetaDirty) {
        if (!T.metaTaskId) { const t = await api.taskCreate(T.metaListId, { title: 'meta', notes }); T.metaTaskId = t.id; }
        else await api.taskPatch(T.metaListId, T.metaTaskId, { notes });
        if (S.settings.taskMeta === m) S.settings.taskMetaDirty = false; saveSettings();
      }
      for (const k of [...(S.settings.taskKVDirty || [])]) {
        if (isTmp(k.slice(2))) continue; // projekt nie ma jeszcze identyfikatora z Google
        const v = kvAll()[k], id = T.kvIds[k];
        if (!v) { if (id) { try { await api.taskDelete(T.metaListId, id); } catch (e) { if (!(e instanceof ApiError && (e.status === 404 || e.status === 410))) throw e; } delete T.kvIds[k]; } }
        else { const body = { notes: JSON.stringify(v) }; if (id) { try { await api.taskPatch(T.metaListId, id, body); } catch (e) { if (e instanceof ApiError && (e.status === 404 || e.status === 410)) delete T.kvIds[k]; throw e; } } else T.kvIds[k] = (await api.taskCreate(T.metaListId, { title: k, ...body })).id; }
        if (kvAll()[k] === v) S.settings.taskKVDirty = (S.settings.taskKVDirty || []).filter((x) => x !== k);
        saveSettings();
      }
    } catch { /* spróbujemy przy następnej synchronizacji */ } finally { metaBusy = false; metaRev++; }
  }, ms);
}
function readKV(items, rev0) { // wpisy z Google; lokalne, jeszcze niewysłane zmiany mają pierwszeństwo
  const next = {}, ids = {}, dirty = new Set(S.settings.taskKVDirty || []);
  for (const x of [...items].sort((a, b) => String(a.updated || '').localeCompare(String(b.updated || '')))) {
    if (x.deleted || !/^[pv]:/.test(x.title || '')) continue;
    ids[x.title] = x.id; try { next[x.title] = JSON.parse(x.notes || '{}'); } catch { /* uszkodzony wpis */ }
  }
  T.kvIds = rev0 !== metaRev || metaBusy ? { ...ids, ...T.kvIds } : ids; if (rev0 !== metaRev || metaBusy) return; // w międzyczasie był zapis: pobrane dane są już stare
  for (const k of dirty) { if (kvAll()[k]) next[k] = kvAll()[k]; else delete next[k]; }
  S.settings.taskKV = next; saveSettings();
}
function readMeta(raw) {
  try { const j = JSON.parse(raw || '{}'); return { pinned: Array.isArray(j.pinned) ? j.pinned.map(String) : [], archived: Array.isArray(j.archived) ? j.archived.map(String) : [], sort: j.sort, order: Array.isArray(j.order) ? j.order.map(String) : [] }; } catch { return { pinned: [], archived: [] }; }
}

// ---- trwałość -----------------------------------------------------------------------------------------------------------
let saveT = null;
function persist() {
  clearTimeout(saveT);
  saveT = setTimeout(() => {
    db.kv.set('tasks', { lists: T.lists, tasks: T.tasks.map((t) => ({ listId: t.listId, raw: t.raw })), lastSync: T.lastSync }).catch(() => {});
    db.kv.set('tqueue', T.queue).catch(() => {});
  }, 30);
}
export async function persistNow() {
  clearTimeout(saveT);
  await db.kv.set('tasks', { lists: T.lists, tasks: T.tasks.map((t) => ({ listId: t.listId, raw: t.raw })), lastSync: T.lastSync });
  await db.kv.set('tqueue', T.queue);
}
export async function initTasks() {
  const d = await db.kv.get('tasks');
  if (d) { T.lists = (d.lists || []).filter((l) => l.title !== META_TITLE); T.tasks = (d.tasks || []).map((x) => normTask(x.raw, x.listId)); T.lastSync = d.lastSync || 0; }
  T.queue = (await db.kv.get('tqueue')) || [];
  for (const q of T.queue) if (q.type !== 'tcreate') delete q.sending;
  T.tasks.forEach((t) => { t.seq = ++seqN; });
  T.loaded = true;
  rebuildEvents();
  setInterval(tickLate, 20000); document.addEventListener('visibilitychange', () => { if (!document.hidden) tickLate(); });
}

// ---- zadania w kalendarzu (pseudo-wydarzenia całodniowe) --------------------------------------------------------------------------
// Niezrobione zadanie po terminie „przechodzi” na dziś: widać je dzisiaj na czerwono, ale prawdziwy termin zostaje w Google bez zmian.
export const isLate = (t, today = D.today(), min = D.nowMin()) => !t.done && t.due != null && (t.due < today || (t.due === today && t.time != null && (t.end ?? t.time) <= min));
// dzień, w którym zadanie jest pokazywane: spóźnione dziś, a zrobione po terminie w dniu zrobienia
export function shownDay(t, today = D.today()) {
  if (t.due == null) return null;
  if (!t.done) return Math.max(t.due, today);
  return t.completed ? Math.max(t.due, D.dayOf(t.completed)) : t.due;
}
let lateSig = '';
const lateNow = () => { const d = D.today(), m = D.nowMin(); let n = 0; for (const t of T.tasks) if (isLate(t, d, m)) n++; return `${d}|${n}`; };
export function tickLate() { const s = lateNow(); if (s !== lateSig) { lateSig = s; rebuildEvents(); emit('data'); emit('tasks'); } } // minęła godzina albo północ
export function rebuildEvents() {
  lateSig = lateNow(); const today = D.today(), nowM = D.nowMin();
  const evs = [], timed = [];
  if (tasksEnabled() && S.settings.showTasks !== false) {
    const hidden = new Set(S.settings.hiddenTaskLists || []);
    for (const t of T.tasks) {
      if (t.due == null || hidden.has(t.listId) || !listById(t.listId) || isArchived(t.listId)) continue;
      const late = isLate(t, today, nowM), day = shownDay(t, today), moved = day !== t.due;
      const ev = {
        late, key: 'task' + SEP + t.key, id: t.id, calId: 'tasks:' + t.listId, raw: {}, allDay: true, title: t.title, location: '', notes: '', colorId: null, recurringId: null,
        status: 'confirmed', meet: null, s: day, e: day + 1, startDay: day, endDay: day, declined: false, task: t, done: t.done, color: late ? LATE_COLOR : t.color || listColor(t.listId), grad: !late && t.color && t.grad ? `${t.color.slice(1)}-${t.grad}` : null,
        prefix: t.done ? '✓ ' : '○ ',
      };
      if (t.time == null || moved) { evs.push(ev); continue; } // godzina z minionego dnia: na dziś trafia do belki „all day”
      // zadanie z godziną: leży na siatce godzinowej (bez końca: półgodzinny blok)
      const s = D.msAt(t.due, t.time), e = D.msAt(t.due, t.end != null ? t.end : Math.min(1440, t.time + 30));
      const te = { ...ev, allDay: false, s, e, startDay: t.due, endDay: t.due, noEnd: t.end == null };
      evs.push(te);
      if (!t.done) timed.push({ ...te, e: s });
    }
  }
  S.taskEvents = evs; S.taskTimed = timed;
}
const changed = () => { rebuildEvents(); persist(); emit('data'); emit('tasks'); };

// ---- kolejka --------------------------------------------------------------------------------------------------------------
let qseq = Date.now();
// zmiana dotyczy dodatkowego konta, do którego trzeba się znowu zalogować: czeka w kolejce i nie blokuje reszty
// usunięcie oryginału (przeniesienie do projektu, zamiana na wydarzenie) czeka, aż kopia naprawdę dotrze do Google
const waits = (q) => !!((q.needs?.length && T.queue.some((c) => c.type === 'tcreate' && q.needs.includes(c.tmp))) || (q.needsEvent && S.queue.some((o) => o.type === 'insert' && o.id === q.needsEvent)));
const blocked = (q) => waits(q) || needsSignIn(q.listId || (q.type[0] === 'l' ? q.id : null) || q.account);
function keepOriginal(pred) { // kopia odrzucona: oryginał zostaje, razem ze zmianami, które miały pójść z kopią
  const hit = T.queue.filter((q) => q.type === 'tdelete' && pred(q)); if (!hit.length) return false;
  T.queue = T.queue.filter((q) => !hit.includes(q)); for (const q of hit) for (const o of q.restore || []) { delete o.sending; qpush(o); }
  T.needResync = true; return true;
}
bus.addEventListener('insert-rejected', (e) => { if (keepOriginal((q) => q.needsEvent === e.detail.id)) { persist(); scheduleFlush(50); } });
export function dropAccountTasks(ns) {
  if (!ns) return;
  T.queue = T.queue.filter((q) => ![q.listId, q.type[0] === 'l' ? q.id : null, q.account].some((x) => nsOf(x) === ns));
  T.lists = T.lists.filter((l) => nsOf(l.id) !== ns); T.tasks = T.tasks.filter((t) => nsOf(t.listId) !== ns); changed();
}
// Potwierdzone zapisy: Google potrafi jeszcze przez chwilę oddawać starszą wersję listy. Taka odpowiedź nie może cofnąć tego, co już zapisane.
const acks = new Map(), ACK_MS = 180000; // klucz zadania -> { at, updated, gone, made }
const ack = (listId, id, x) => { if (acks.size > 500) for (const [k, v] of acks) if (Date.now() - v.at > ACK_MS) acks.delete(k); acks.set(listId + SEP + id, { ...x, at: Date.now() }); };
const ackOf = (key) => { const a = acks.get(key); return a && Date.now() - a.at < ACK_MS ? a : null; };
let localRev = 0; // każda lokalna zmiana w kolejce: synchronizacja wie, że jej dane z serwera są już nieaktualne
function qpush(op) { op.qid = ++qseq; localRev++; T.queue.push(op); }
const sameId = (op, id) => op.id === id;
function remap(tmp, real) {
  const keys = new Map(T.tasks.map((t) => [t, t.key]));
  for (const t of T.tasks) {
    if (t.id === tmp) { t.id = real; t.key = t.listId + SEP + real; t.raw = { ...t.raw, id: real }; }
    if (t.parent === tmp) { t.parent = real; t.raw = { ...t.raw, parent: real }; }
  }
  for (const l of T.lists) if (l.id === tmp) l.id = real;
  for (const t of T.tasks) if (t.listId === tmp) { t.listId = real; t.key = real + SEP + t.id; }
  if (S.settings.listColors?.[tmp]) { const m = { ...S.settings.listColors }; m[real] = m[tmp]; delete m[tmp]; S.settings.listColors = m; saveSettings(); }
  for (const op of T.queue) {
    if (op.id === tmp) op.id = real;
    if (op.parent === tmp) op.parent = real;
    if (op.previous === tmp) op.previous = real;
    if (op.listId === tmp) op.listId = real;
    if (op.needs) op.needs = op.needs.filter((x) => x !== tmp); // kopia już jest w Google
  }
  { const m = S.settings.taskMeta; // nowy projekt dostał prawdziwy identyfikator
    if (m && ['pinned', 'archived', 'order'].some((k) => m[k]?.includes(tmp))) { const f = (a) => (a || []).map((x) => (x === tmp ? real : x)); S.settings.taskMeta = { ...m, pinned: f(m.pinned), archived: f(m.archived), order: f(m.order) }; S.settings.taskMetaDirty = true; saveSettings(); pushMeta(); } }
  { const swap = new Map(); for (const [t, k] of keys) if (t.key !== k) swap.set(keyHash(k), keyHash(t.key)); // ręczna kolejność pamięta zadania po skrócie identyfikatora
    if (swap.size) for (const [k, v] of Object.entries(kvAll())) if (k.startsWith('v:') && v.order?.some((x) => swap.has(x))) kvSet(k, { order: v.order.map((x) => swap.get(x) || x) });
    if (kvAll()['p:' + tmp]) { const v = kvAll()['p:' + tmp], m = { ...kvAll(), ['p:' + real]: v }; delete m['p:' + tmp]; S.settings.taskKV = m; S.settings.taskKVDirty = (S.settings.taskKVDirty || []).filter((x) => x !== 'p:' + tmp); kvDirty('p:' + real); } }
  for (const k of ['tasksList']) if (S.settings[k] === tmp) S.settings[k] = real;
}
function dropOps(pred) { T.queue = T.queue.filter((q) => !pred(q)); }

async function runOp(op) {
  if (op.type === 'lcreate') { op.sending = true; const r = await api.tasklistCreate({ title: op.title }, op.account); remap(op.tmp, r.id); noteNew('offLists', [r.id]); const l = listById(r.id); if (l) Object.assign(l, { title: r.title, etag: r.etag }); }
  else if (op.type === 'lpatch') { op.sending = true; await api.tasklistPatch(op.id, { title: op.title }); }
  else if (op.type === 'ldelete') await api.tasklistDelete(op.id);
  else if (op.type === 'tcreate') {
    let r;
    op.sending = true; // od tej chwili zmiany tego zadania idą osobnym zapisem (żądanie już wysłane)
    try { r = await api.taskCreate(op.listId, op.body, { parent: op.parent, previous: op.previous }); }
    catch (e) { // Google odrzuca nieistniejącego poprzednika (np. usuniętego w międzyczasie): ponów bez ustawiania pozycji
      if (!(e instanceof ApiError) || e.transient || e.reauth || !op.previous || ![400, 404].includes(e.status)) throw e;
      r = await api.taskCreate(op.listId, op.body, { parent: op.parent, previous: null });
    }
    const local = T.tasks.find((t) => t.listId === op.listId && t.id === op.tmp);
    remap(op.tmp, r.id); ack(op.listId, r.id, { updated: r.updated, made: true });
    if (local) { const keep = local.raw; local.raw = { ...r, ...keep, id: r.id, position: r.position, etag: r.etag }; Object.assign(local, normTask(local.raw, op.listId), { seq: local.seq }); }
  } else if (op.type === 'tpatch') { op.sending = true; const r = await api.taskPatch(op.listId, op.id, op.body); ack(op.listId, op.id, { updated: r?.updated }); } // kolejna zmiana w trakcie wysyłania idzie osobno
  else if (op.type === 'tdelete') { try { await api.taskDelete(op.listId, op.id); } catch (e) { if (!(e instanceof ApiError && (e.status === 404 || e.status === 410))) throw e; } for (const id of [op.id, ...(op.kids || [])]) ack(op.listId, id, { gone: true }); }
  else if (op.type === 'tmove') { const r = await api.taskMove(op.listId, op.id, { parent: op.parent, previous: op.previous }); ack(op.listId, op.id, { updated: r?.updated }); }
}

let flushing = null, flushTimer = null;
export function scheduleFlush(ms = 0) { clearTimeout(flushTimer); flushTimer = setTimeout(() => { flushTasks().then(() => emit('tasks')); }, ms); }
export function flushTasks() {
  if (flushing) return flushing;
  flushing = (async () => {
    let stalled = false;
    for (const op of [...T.queue]) {
      if (!T.queue.includes(op)) continue;
      if (blocked(op)) continue;
      if (op.hold && op.hold > Date.now()) { scheduleFlush(op.hold - Date.now() + 20); stalled = true; continue; }
      try { await runOp(op); T.queue = T.queue.filter((q) => q !== op); S.online = true; if (T.status !== 'ok' && T.status !== 'idle') T.status = 'ok'; }
      catch (e) {
        if (op.type !== 'tcreate') delete op.sending;
        if (e instanceof ApiError && e.reauth) { S.authRequired = true; bus.dispatchEvent(new Event('reauth')); return { stalled: true }; }
        if (e instanceof ApiError && e.status === 403 && (e.body?.error === 'scope' || e.body?.error === 'api_disabled')) { T.status = e.body.error; T.message = e.message; persist(); return { stalled: true }; }
        if (e instanceof ApiError && e.acct) { delete op.sending; continue; }
        if (e instanceof ApiError && e.transient) { if (e.offline) S.online = false; return { stalled: true }; }
        T.queue = T.queue.filter((q) => q !== op);
        if (op.type === 'tcreate') keepOriginal((q) => q.needs?.includes(op.tmp));
        T.lastError = `${new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })} · ${op.type === 'tcreate' ? 'add' : op.type === 'tpatch' ? 'save' : op.type === 'tdelete' ? 'delete' : 'move'} “${op.body?.title || ''}”: ${e.status || ''} ${e.message}`.trim();
        toast(`${op.type === 'ldelete' ? 'Could not delete the project' : op.type[0] === 'l' ? 'Could not save the project' : 'Could not save the task'}: ${e.message}`, { kind: 'error', ms: 9000 });
        T.needResync = true;
      }
      persist();
    }
    if (T.needResync) { T.needResync = false; setTimeout(() => syncTasks({ force: true }), 50); }
    // zmiany dodane w trakcie wysyłania: wyślij je zaraz, zamiast czekać na następny wyzwalacz
    if (!stalled && T.queue.some((q) => !blocked(q) && (!q.hold || q.hold <= Date.now()))) setTimeout(() => scheduleFlush(30), 0);
    return { stalled };
  })().finally(() => { flushing = null; });
  return flushing;
}

// ---- synchronizacja ---------------------------------------------------------------------------------------------------------------
let syncing = null;
let soonTimer = null;
function scheduleSyncSoon() { clearTimeout(soonTimer); soonTimer = setTimeout(() => syncTasks({ force: true }), 4000); }
export function syncTasks({ force = false } = {}) {
  if (!tasksEnabled() || !T.loaded) return Promise.resolve();
  if (syncing) return syncing;
  if (!force && Date.now() - T.lastSync < 25000 && T.status === 'ok') return Promise.resolve();
  syncing = (async () => {
    T.syncing = true; emit('tasks');
    try {
      const f = await flushTasks();
      if (f.stalled || T.queue.some((q) => !blocked(q))) return;
      const rev0 = localRev, mrev0 = metaRev;
      const ls = await api.tasklists();
      const metaL = (ls.items || []).find((l) => l.title === META_TITLE && !nsOf(l.id));
      const lists = (ls.items || []).filter((l) => l.title !== META_TITLE);
      const isStale = (id) => nsOf(id) !== '' && (ls.stale || []).includes(nsOf(id)); // konto czeka na logowanie: jego listy zostają z pamięci
      if (!metaL && !metaBusy) { T.metaListId = null; T.metaTaskId = null; } // identyfikatory podmieniamy dopiero po pobraniu: zapis w tle nie może trafić na pustkę i utworzyć kopii
      if (metaL) {
        const mr = await api.tasks(metaL.id); const mt = (mr.items || []).filter((x) => !x.deleted && !/^[pv]:/.test(x.title || '')).sort((a, b) => String(b.updated || '').localeCompare(String(a.updated || '')))[0];
        T.metaListId = metaL.id;
        readKV(mr.items || [], mrev0);
        if (mt) { T.metaTaskId = mt.id; if (!S.settings.taskMetaDirty && !metaBusy && mrev0 === metaRev) { S.settings.taskMeta = readMeta(mt.notes); saveSettings(); } }
      }
      T.metaKnown = true;
      if (S.settings.taskMetaDirty || S.settings.taskKVDirty?.length) pushMeta(0);
      const all = []; let i = 0;
      const worker = async () => { while (i < lists.length) { const l = lists[i++]; const r = await api.tasks(l.id); for (const raw of r.items || []) all.push({ listId: l.id, raw }); } };
      await Promise.all([worker(), worker(), worker()]);
      if (T.queue.some((q) => !blocked(q)) || localRev !== rev0) { scheduleSyncSoon(); return; } // w międzyczasie była lokalna zmiana (nawet już wysłana): nie nadpisujemy jej starymi danymi
      const prev = new Map(T.tasks.map((t) => [t.key, t]));
      const had = new Set(T.lists.map((l) => l.id)), fresh = had.size ? lists.filter((l) => !had.has(l.id)).map((l) => l.id) : [];
      const keepL = T.lists.filter((l) => isStale(l.id)), keepT = T.tasks.filter((t) => isStale(t.listId));
      T.lists = [...lists.map((l) => ({ id: l.id, title: l.title, etag: l.etag, updated: l.updated })), ...keepL];
      if (fresh.length) noteNew('offLists', fresh);
      // Te same zadania zostają tymi samymi obiektami: otwarte okno edycji albo trwające przeciąganie dalej wskazuje na żywe zadanie, a nie na jego starą kopię
      const got = new Set(), next = [], leaving = new Set(T.queue.filter((q) => q.type === 'tdelete').flatMap((q) => [q.id, ...(q.kids || [])].map((id) => q.listId + SEP + id)));
      for (const x of all) {
        const n = normTask(x.raw, x.listId), old = prev.get(n.key), a = ackOf(n.key); got.add(n.key);
        if (a?.gone || leaving.has(n.key)) continue; // przed chwilą usunięte albo usunięcie czeka w kolejce
        if (old && a?.updated && x.raw.updated && x.raw.updated < a.updated) { next.push(old); continue; } // odpowiedź starsza niż nasz ostatni zapis
        next.push(old ? Object.assign(old, n) : Object.assign(n, { seq: ++seqN }));
      }
      for (const t of T.tasks) if (!got.has(t.key) && ackOf(t.key)?.made && lists.some((l) => l.id === t.listId)) next.push(t); // przed chwilą dodane, Google jeszcze go nie pokazuje
      T.tasks = next;
      T.tasks.push(...keepT);
      T.lastSync = Date.now(); T.status = 'ok'; T.message = ''; S.online = true;
      changed();
    } catch (e) {
      if (e instanceof ApiError && e.reauth) { S.authRequired = true; bus.dispatchEvent(new Event('reauth')); }
      else if (e instanceof ApiError && e.status === 403 && (e.body?.error === 'scope' || e.body?.error === 'api_disabled')) { T.status = e.body.error; T.message = e.message; }
      else if (e instanceof ApiError && e.offline) S.online = false;
      else if (!e.acct) { T.message = e.message; console.warn('tasks sync', e); }
    } finally { T.syncing = false; syncing = null; emit('tasks'); }
  })();
  return syncing;
}

// ---- operacje na zadaniach (od razu lokalnie, potem w kolejce) -----------------------------------------------------------------------------
function rawFrom(t, ex) { // surowy obiekt zadania w formacie Google, z uwzględnieniem stopki
  const raw = { ...t.raw, id: t.id, title: t.title, status: t.done ? 'completed' : 'needsAction', notes: composeNotes(t.notes, ex || { p: t.p, time: t.time, end: t.end, color: t.color, grad: t.grad, tags: t.tags, rep: t.rep, head: t.head, skip: t.done && t.skip }) };
  if (!raw.notes) delete raw.notes;
  if (t.due != null) raw.due = dueIso(t.due); else delete raw.due;
  if (t.parent) raw.parent = t.parent; else delete raw.parent;
  return raw;
}
function lastSiblingId(listId, parent) {
  const sib = T.tasks.filter((x) => x.listId === listId && (x.parent || null) === (parent || null)).sort(bySibling);
  return sib.length ? sib[sib.length - 1].id : null;
}
export function createTask({ listId, title, notes = '', due = null, time = null, end = null, color = null, grad = null, p = 0, tags = [], rep = null, head = null, parent = null, done = false, skip = false }) {
  const list = listById(listId) || T.lists[0];
  if (!list) throw new Error('Add a project (task list) first.');
  const par = parent ? taskById(list.id, parent) : null;
  if (par && par.parent) throw new Error('A subtask cannot have its own subtasks.');
  const ex = { p, time, end, color, grad, tags, rep, head: par ? null : head, skip: done && skip };
  const tmp = 'tmp_' + uid().slice(0, 12);
  const prev = lastSiblingId(list.id, par?.id);
  const raw = { id: tmp, title: title || '', status: done ? 'completed' : 'needsAction', updated: new Date().toISOString(), position: '99999999999999999999' };
  const cn = composeNotes(notes, ex); if (cn) raw.notes = cn;
  if (due != null) raw.due = dueIso(due);
  if (par) raw.parent = par.id;
  const t = normTask(raw, list.id); t.seq = ++seqN;
  T.tasks.push(t);
  const body = { title: raw.title, status: raw.status }; if (cn) body.notes = cn; if (due != null) body.due = raw.due;
  qpush({ type: 'tcreate', tmp, listId: list.id, body, parent: par?.id || null, previous: prev });
  changed(); scheduleFlush(40);
  return t;
}
// changes: title, notes, due (dzień|null), time, p, tags, rep, done, skip (done bez wykonania)
export function updateTask(t, ch) {
  const ex = { p: 'p' in ch ? ch.p : t.p, time: 'time' in ch ? ch.time : t.time, end: 'end' in ch ? ch.end : t.end, color: 'color' in ch ? ch.color : t.color, grad: 'grad' in ch ? ch.grad : t.grad, tags: 'tags' in ch ? ch.tags : t.tags, rep: 'rep' in ch ? ch.rep : t.rep, head: 'head' in ch ? ch.head : t.head };
  const was = { done: t.done, due: t.due, time: t.time, rep: t.rep };
  if ('title' in ch) t.title = ch.title;
  if ('notes' in ch) t.notes = ch.notes;
  if ('due' in ch) t.due = ch.due;
  if ('done' in ch) t.done = !!ch.done;
  t.skip = ex.skip = t.done && !!('skip' in ch ? ch.skip : was.done === t.done && t.skip);
  if (ex.time == null || ex.end == null || ex.end <= ex.time) ex.end = null;
  Object.assign(t, { p: ex.p, time: ex.time, end: ex.end, color: ex.color, grad: ex.grad, tags: ex.tags, rep: ex.rep, head: ex.head });
  const raw = rawFrom(t, ex);
  if (t.done) raw.completed = t.raw.completed || new Date().toISOString(); else delete raw.completed;
  t.raw = raw; t.completed = raw.completed ? Date.parse(raw.completed) : null;
  const body = { title: raw.title, status: raw.status, notes: raw.notes ?? null, due: raw.due ?? null };
  if (!t.done) body.completed = null;
  // koalescencja
  const cr = T.queue.find((q) => q.type === 'tcreate' && q.tmp === t.id && !q.sending);
  if (cr) { cr.body = { title: body.title, status: body.status, ...(body.notes ? { notes: body.notes } : {}), ...(body.due ? { due: body.due } : {}) }; }
  else {
    const pt = T.queue.find((q) => q.type === 'tpatch' && q.listId === t.listId && q.id === t.id && !q.sending);
    if (pt) pt.body = { ...pt.body, ...body }; else qpush({ type: 'tpatch', listId: t.listId, id: t.id, body });
  }
  // powtarzanie: po ukończeniu tworzymy kolejne wystąpienie
  let next = null;
  if (!was.done && t.done && t.rep && t.due != null && !t.parent) { next = spawnNext(t); if (next) spawned.set(t, next); }
  else if (was.done && !t.done && spawned.has(t)) { // cofnięte odhaczenie: kolejne wystąpienie znika, chyba że ktoś je już zmienił
    const nt = spawned.get(t), sg = nt.spawnSig; spawned.delete(t);
    if (T.tasks.includes(nt) && !nt.done && sg === sigOf(nt)) deleteTask(nt);
  }
  changed(); scheduleFlush(40);
  return next;
}
const spawned = new WeakMap(), sigOf = (t) => JSON.stringify([t.title, t.notes, t.due, t.time, t.end, t.p, t.tags, t.rep, t.listId]);
export function nextOccurrence(t) {
  if (!t.rep || t.due == null) return null;
  const r = parseRule(t.rep);
  if (!r.freq || (r.count && r.count <= 1)) return null;
  const base = t.rep.replace(/;?COUNT=\d+/i, '');
  const from = Math.max(t.due, D.today()) + 1;
  let day; for (const far of [800, 8000, 40000]) { day = expandDays(base, t.due, from, from + far, t.time || 0).find((d) => d > t.due); if (day != null) break; } // rzadkie powtórzenia (co kilka lat): szukamy dalej
  return day == null ? null : { day, rule: r.count ? base + ';COUNT=' + (r.count - 1) : t.rep };
}
function spawnNext(t) {
  const n = nextOccurrence(t);
  if (!n) return null;
  const nt = createTask({ listId: t.listId, title: t.title, notes: t.notes, due: n.day, time: t.time, end: t.end, color: t.color, grad: t.grad, p: t.p, tags: t.tags, rep: n.rule, head: t.head });
  nt.spawnSig = sigOf(nt);
  toast('Next occurrence: ' + D.fmtDayShort(n.day, D.ymd(n.day).y !== D.ymd(D.today()).y));
  return nt;
}
export const toggleDone = (t) => updateTask(t, { done: !t.done });
export const skipTask = (t) => updateTask(t, { done: true, skip: true }); // „Won't do”, jak Cancel w Things

export function deleteTask(t, { needsEvent = null } = {}) { // needsEvent: usuwamy dopiero, gdy to wydarzenie jest już w Google
  const kids = childrenOf(t);
  const gone = [t, ...kids];
  const cr = T.queue.find((q) => q.type === 'tcreate' && q.tmp === t.id && !q.sending);
  const copies = gone.map((x) => ({ ...x }));
  const removedOps = [];
  T.tasks = T.tasks.filter((x) => !gone.includes(x));
  if (cr) { // zadanie nigdy nie dotarło do Google: wystarczy usunąć je z kolejki
    const ids = new Set(gone.map((x) => x.id));
    const drop = T.queue.filter((q) => (q.tmp && ids.has(q.tmp)) || (q.id && ids.has(q.id)) || (q.parent && ids.has(q.parent)));
    removedOps.push(...drop); T.queue = T.queue.filter((q) => !drop.includes(q));
    changed();
    return () => { T.queue.push(...removedOps); T.tasks.push(...copies.filter((c) => !T.tasks.some((x) => x.key === c.key))); changed(); scheduleFlush(40); };
  }
  const drop = T.queue.filter((q) => (q.type === 'tpatch' || q.type === 'tmove') && q.listId === t.listId && gone.some((x) => x.id === q.id));
  removedOps.push(...drop); T.queue = T.queue.filter((q) => !drop.includes(q));
  const op = { type: 'tdelete', listId: t.listId, id: t.id, kids: kids.map((x) => x.id), hold: Date.now() + UNDO_MS, ...(needsEvent ? { needsEvent, restore: removedOps } : {}) };
  qpush(op);
  changed(); scheduleFlush(UNDO_MS + 30);
  return () => { T.queue = T.queue.filter((q) => q !== op); T.queue.push(...removedOps); T.tasks.push(...copies.filter((c) => !T.tasks.some((x) => x.key === c.key))); changed(); scheduleFlush(40); };
}
// Przeniesienie do innego projektu = utworzenie kopii (z podzadaniami) w nowej liście i usunięcie oryginału
export function changeList(t, listId) {
  if (t.listId === listId || t.parent) return t;
  const kids = childrenOf(t);
  const nt = createTask({ listId, title: t.title, notes: t.notes, due: t.due, time: t.time, end: t.end, color: t.color, grad: t.grad, p: t.p, tags: t.tags, rep: t.rep, done: t.done, skip: t.skip });
  const made = [nt.id]; for (const k of kids) made.push(createTask({ listId, parent: nt.id, title: k.title, notes: k.notes, due: k.due, time: k.time, end: k.end, color: k.color, grad: k.grad, p: k.p, tags: k.tags, rep: k.rep, done: k.done, skip: k.skip }).id);
  const op = { type: 'tdelete', listId: t.listId, id: t.id, kids: kids.map((x) => x.id), needs: made }; // bez opóźnienia: to nie jest usunięcie, tylko przeniesienie
  const gone = [t, ...kids];
  const cr = T.queue.find((q) => q.type === 'tcreate' && q.tmp === t.id && !q.sending);
  T.tasks = T.tasks.filter((x) => !gone.includes(x));
  if (cr) { const ids = new Set(gone.map((x) => x.id)); T.queue = T.queue.filter((q) => !((q.tmp && ids.has(q.tmp) && q.listId === t.listId) || (q.id && ids.has(q.id) && q.listId === t.listId) || (q.parent && ids.has(q.parent) && q.listId === t.listId))); }
  else { op.restore = T.queue.filter((q) => (q.type === 'tpatch' || q.type === 'tmove') && q.listId === t.listId && gone.some((x) => x.id === q.id)); T.queue = T.queue.filter((q) => !op.restore.includes(q)); qpush(op); }
  changed(); scheduleFlush(60);
  return nt;
}
// Zmiana rodzica (podzadanie <-> zadanie główne) w obrębie listy
export function setParent(t, parentId) {
  if ((t.parent || null) === (parentId || null)) return;
  if (parentId) {
    const par = taskById(t.listId, parentId);
    if (!par || par.parent || childrenOf(t).length || par.id === t.id) throw new Error('This task cannot become a subtask.');
  }
  const prev = lastSiblingId(t.listId, parentId);
  t.parent = parentId || null; t.raw = { ...t.raw }; if (parentId) t.raw.parent = parentId; else delete t.raw.parent;
  t.seq = ++seqN; t.position = '99999999999999999999';
  const cr = T.queue.find((q) => q.type === 'tcreate' && q.tmp === t.id && !q.sending);
  if (cr) { cr.parent = parentId || null; cr.previous = prev === t.id ? null : prev; }
  else qpush({ type: 'tmove', listId: t.listId, id: t.id, parent: parentId || null, previous: prev === t.id ? null : prev });
  changed(); scheduleFlush(40);
}

// Ręczna kolejność: zadanie główne ląduje zaraz po `after` albo tuż przed `before`
export function moveTask(t, { after = null, before = null }) {
  const order = topLevel(t.listId).filter((x) => x !== t);
  let i = after ? order.indexOf(after) + 1 : before ? order.indexOf(before) : order.length; if (i < 0) i = order.length;
  const prev = order[i - 1]?.id || null; order.splice(i, 0, t);
  // lokalne pozycje do czasu, aż Google poda swoje
  order.forEach((x, k) => { x.position = String(k + 1).padStart(20, '0'); x.raw = { ...x.raw, position: x.position }; });
  const cr = T.queue.find((q) => q.type === 'tcreate' && q.tmp === t.id && !q.sending);
  if (cr && !(prev && isTmp(prev))) cr.previous = prev;
  else qpush({ type: 'tmove', listId: t.listId, id: t.id, parent: null, previous: prev });
  changed(); scheduleFlush(40);
}

// ---- projekty (listy) -------------------------------------------------------------------------------------------------------------------------
export function createList(title, account = '') {
  const tmp = 'tmp_' + uid().slice(0, 12);
  const l = { id: tmp, title: title.trim() || 'Untitled' };
  T.lists.push(l);
  qpush({ type: 'lcreate', tmp, title: l.title, account });
  changed(); scheduleFlush(40);
  return l;
}
export function renameList(l, title) {
  l.title = title.trim() || l.title;
  const cr = T.queue.find((q) => q.type === 'lcreate' && q.tmp === l.id && !q.sending);
  if (cr) cr.title = l.title;
  else { const pt = T.queue.find((q) => q.type === 'lpatch' && q.id === l.id && !q.sending); if (pt) pt.title = l.title; else qpush({ type: 'lpatch', id: l.id, title: l.title }); }
  changed(); scheduleFlush(40);
}
export function deleteList(l) {
  const cr = T.queue.find((q) => q.type === 'lcreate' && q.tmp === l.id);
  S.settings.listColors = { ...Object.fromEntries(T.lists.map((x, i) => [x.id, PALETTE[i % PALETTE.length]])), ...(S.settings.listColors || {}) }; delete S.settings.listColors[l.id]; saveSettings(); // domyślne kolory idą po kolejności: bez tego pozostałe projekty zmieniłyby kolor
  T.tasks = T.tasks.filter((t) => t.listId !== l.id);
  T.lists = T.lists.filter((x) => x !== l);
  dropOps((q) => q.listId === l.id || q.tmp === l.id || (q.type.startsWith('l') && q.id === l.id));
  if (!cr) qpush({ type: 'ldelete', id: l.id });
  if (kvAll()['p:' + l.id]) kvDrop('p:' + l.id);
  changed(); scheduleFlush(40);
}
export function setListColor(listId, hex) {
  const m = { ...(S.settings.listColors || {}) };
  if (hex) m[listId] = hex; else delete m[listId];
  S.settings.listColors = m; saveSettings(); rebuildEvents(); emit('data'); emit('tasks');
}
export async function setListInCalendar(listId, on) {
  const set = new Set(S.settings.hiddenTaskLists || []);
  if (on) set.delete(listId); else set.add(listId);
  S.settings.hiddenTaskLists = [...set]; captureSet();
  rebuildEvents(); emit('data');
}

// ---- widoki pomocnicze (do listy zadań) -----------------------------------------------------------------------------------------------------------
export function bucketOf(t, today = D.today()) {
  if (t.due == null) return 'none';
  if (t.due < today) return 'late';
  if (t.due === today) return 'today';
  if (t.due === today + 1) return 'tomorrow';
  return 'later';
}
export function sortFlat(a, b) {
  return ((a.due ?? 1e9) - (b.due ?? 1e9)) || ((a.time ?? 1e4) - (b.time ?? 1e4)) || (b.p - a.p) || a.title.localeCompare(b.title, 'pl');
}
export function allTags() { return [...new Set(T.tasks.flatMap((t) => t.tags))].sort((a, b) => a.localeCompare(b, 'pl')); }
export function searchTasks(q) {
  const f = D.fold(q); if (!f) return [];
  return T.tasks.filter((t) => D.fold(t.title + ' ' + t.notes + ' ' + t.tags.join(' ')).includes(f)).sort(sortFlat).slice(0, 30);
}

// ---- szybkie dodawanie: "Kupić mleko jutro o 18 !2 #dom" ---------------------------------------------------------------------------------------
export function parseTaskText(text, now = { day: D.today(), min: D.nowMin() }) {
  let t = String(text || ''); const tags = []; let p = 0;
  t = t.replace(/(^|\s)#([\p{L}\d_-]+)/gu, (m, sp, tag) => { const c = cleanTag(tag); if (c && !tags.includes(c)) tags.push(c); return sp; });
  t = t.replace(/(^|\s)!([1-3])(?=\s|$)/g, (m, sp, n) => { p = +n; return sp; });
  const q = parseQuick(t.trim(), now, { defaultDay: now.day });
  const hasDue = q.hasDate || q.hasTime || !!q.rrule;
  return {
    title: (q.title || '').trim(), due: hasDue ? q.startDay : null, time: q.hasTime ? q.startMin : null, end: q.hasTime && q.explicitEnd && q.endMin != null && q.endDay === q.startDay && q.endMin > q.startMin ? q.endMin : null, p, tags,
    rep: q.rrule || null, notes: q.location ? 'Place: ' + q.location : '',
  };
}
export async function syncEverything(opts = {}) { await syncAll(opts); await syncTasks({ force: true }); }
