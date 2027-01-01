import { expired, signInAccount } from './accounts.js?v=20270101145233';
import { sound, setSoundOn } from './sound.js?v=20270101145233';
// Start aplikacji, nawigacja (widoki, daty, gesty przesunięcia), synchronizacja w tle.
import { newYear } from './fireworks.js?v=20270101145233';
import * as D from './dates.js?v=20270101145233';
import { api } from './api.js?v=20270101145233';
import { S, setCalendarVisible, emit, init, syncAll, subscribe, bus, setUser, saveSettings, dayData, evColor, reschedule as storeReschedule, draftFromEvent, updateEvent, calById, calSets, activeSet, flush, ensureRange } from './store.js?v=20270101145233';
import { h, $, $$, ICON, onHold, wasHeld, bindPointer, lock, toast, rgba, applyTheme, applyAccent, applyTextScale, applyFont, applyTemplate } from './ui.js?v=20270101145233';
import { createGrid, stripN } from './views/grid.js?v=20270101145233';
import { setStripIcon, stripIcon, setMonthIcon, monthIcon } from './chrome.js?v=20270101145233';
import { createYear } from './views/year.js?v=20270101145233';
import { createMonth } from './views/month.js?v=20270101145233';
import { createAgenda } from './views/agenda.js?v=20270101145233';
import { createTasksView } from './views/tasks.js?v=20270101145233';
import { openTaskEditor, openTaskQuickAdd } from './tasksheets.js?v=20270101145233';
import { updateTask, T, initTasks, syncEverything, tasksEnabled, rebuildEvents, openCount } from './tasks.js?v=20270101145233';
import { openDetails, openEditor, openQuickAdd, askScope, applyDefaultReminder } from './sheets.js?v=20270101145233';
import { openSearch, openCalendars, openSettings } from './panels.js?v=20270101145233';
import { initNotify, bodyText } from './notify.js?v=20270101145233';
import { newDraft } from './store.js?v=20270101145233';

const host = $('#view'), strip = $('#strip'), titleText = $('#titleText'), subtitle = $('#subtitle'), statusChip = $('#status');
const st = { view: 'day', cursor: D.today(), inst: null, busy: false };
let notify = null;

// Undo po przeniesieniu zadania: przywraca poprzedni dzień i godzinę
const undoTask = (t) => { const was = { due: t.due, time: t.time, end: t.end }; return { ms: 6000, action: { label: 'Undo', fn: () => { const x = T.tasks.find((y) => y.listId === t.listId && y.id === t.id); if (x) updateTask(x, was); } } }; };
const ctx = {
  cursor: () => st.cursor,
  goDay: (d) => goDay(d), selectDay: (d) => selectDay(d),
  openEvent: (ev) => (ev.task ? openTaskEditor(ctx, { task: ev.task }) : openDetails(ctx, ev)),
  openTaskKey(key) { const t = T.tasks.find((x) => x.key === String(key).replace(/^task\u0001/, '')); if (t) { if (t.due != null && st.view !== 'tasks') setCursor(t.due, true); openTaskEditor(ctx, { task: t }); } },
  createAt(day, min) {
    if (min == null) return openQuickAdd(ctx, { day });
    const dr = applyDefaultReminder(newDraft({ day, startMin: min, endMin: Math.min(1440, min + 60) }));
    return openEditor(ctx, { draft: dr });
  },
  async reschedule(ev, ch, kind) {
    if (ev.task) { // zadanie z godziną: przesunięcie lub zmiana długości = nowy termin/godzina/koniec
      const t = ev.task, undo = undoTask(t);
      if (kind === 'move') {
        const day = D.dayOf(ch.startMs), a = D.minOf(ch.startMs), dur = t.end != null ? t.end - t.time : null;
        updateTask(t, { due: day, time: a, end: dur != null ? Math.min(1440, a + dur) : null });
        toast('Task moved', undo);
      } else { updateTask(t, { end: Math.min(1440, Math.round((ch.endMs - D.msAt(t.due, 0)) / 60000)) }); toast('Duration changed', undo); }
      return;
    }
    let scope = 'this';
    if (ev.recurringId) { scope = await askScope(kind === 'move' ? 'Move event?' : 'Change duration?'); if (!scope) { st.inst?.paint(); return; } }
    const was = { startMs: ev.s, endMs: ev.e };
    try { await storeReschedule(ev, ch, scope); toast(kind === 'move' ? 'Moved' : 'Duration changed', ev.recurringId ? {} : { ms: 6000, action: { label: 'Undo', fn: () => { const x = [...S.events.values()].find((y) => y.calId === ev.calId && y.id === ev.id); if (x) storeReschedule(x, was, 'this').catch((e) => toast(e.message, { kind: 'error' })); } } }); }
    catch (e) { toast(e.message, { kind: 'error' }); st.inst?.paint(); }
  },
  readOnly: (ev) => toast(ev.task ? 'Completed tasks stay where they are' : 'Read-only calendar. This event cannot be moved.', { kind: 'error' }),
  // blok z siatki upuszczony na pasku całodniowym
  async toAllDay(ev, day) {
    if (ev.task) {
      const t = ev.task, was = { due: t.due, time: t.time, end: t.end };
      updateTask(t, { due: day, time: null, end: null });
      toast('Moved to all day', { action: { label: 'Undo', fn: () => { const x = T.tasks.find((y) => y.listId === t.listId && y.id === t.id) || t; updateTask(x, was); } } }); return;
    }
    let scope = 'this';
    if (ev.recurringId) { scope = await askScope('Move event?'); if (!scope) { st.inst?.paint(); return; } }
    try { const d = draftFromEvent(ev); d.allDay = true; d.startDay = day; d.endDay = day; d.travel = 0; await updateEvent(ev, d, scope); toast('Moved to all day'); }
    catch (e) { toast(e.message, { kind: 'error' }); st.inst?.paint(); }
  },
  // przeciągnięcie wydarzenia/zadania całodniowego: min == null -> inny dzień (dalej całodniowe), min -> godzina na siatce (60 min)
  async dropAllDay(ev, day, min) {
    if (ev.task) {
      const t = ev.task, undo = undoTask(t);
      if (min == null) { if (ev.s === day) return; updateTask(t, { due: day }); toast('Task moved', undo); }
      else { updateTask(t, { due: day, time: min, end: null }); // bez długości; można ją dodać w oknie zadania (Duration)
        toast('Task scheduled', undo); }
      return;
    }
    let scope = 'this';
    if (ev.recurringId) { scope = await askScope('Move event?'); if (!scope) { st.inst?.paint(); return; } }
    try {
      if (min == null) {
        if (day === ev.s) return;
        await storeReschedule(ev, { startDay: day, endDay: day + Math.max(1, ev.e - ev.s) - 1 }, scope);
      } else {
        const d = draftFromEvent(ev);
        d.allDay = false; d.startMs = D.msAt(day, min); d.endMs = d.startMs + 60 * 60000; d.startDay = day; d.endDay = D.dayOf(d.endMs - 1);
        await updateEvent(ev, d, scope);
      }
      toast(min == null ? 'Moved' : 'Scheduled');
    } catch (e) { toast(e.message, { kind: 'error' }); st.inst?.paint(); }
  },
  refresh: () => st.inst?.paint(),
  jumpToEvent(ev) { setCursor(ev.startDay, true); setTimeout(() => openDetails(ctx, ev), 120); },
  openMonth: (first, btn) => openMonth(first, btn),
  rebuild: () => show(st.view, st.cursor, 0),
  afterSave(dr) { const d = dr.startDay; if (d !== st.cursor) setCursor(d, true); },
  showLogin: (msg) => { window.__kalRunning = false; showLogin(msg); },
  notifyChanged: () => notify?.syncNative(),
};
window.__kal = { ctx, st, S, T, sync: syncEverything }; // diagnostyka i testy e2e

// ---- widoki ---------------------------------------------------------------------------------------------------
const makeInst = (kind, anchor) => kind === 'tasks' ? createTasksView(ctx) : kind === 'day' || kind === 'days3' || kind === 'week' ? createGrid(ctx, kind, anchor) : kind === 'month' ? createMonth(ctx, anchor) : kind === 'year' ? createYear(ctx, anchor) : createAgenda(ctx, anchor);
const stepOf = (kind, cursor, dir) => kind === 'day' ? cursor + dir : kind === 'days3' ? cursor + dir : kind === 'week' ? cursor + 7 * dir : D.addMonths(cursor, kind === 'year' ? 12 * dir : dir);
// rok dociąga wydarzenia tylko dla poprzedniego, bieżącego i następnego, żeby przewijanie lat nie pobierało całej historii
const yearRange = (c) => { const y = D.ymd(c).y; return Math.abs(y - D.ymd(D.today()).y) > 1 ? [D.today(), D.today()] : [D.dayFromYmd(y, 1, 1), D.dayFromYmd(y, 12, 31)]; };
const rangeOf = (kind, c) => kind === 'year' ? yearRange(c) : kind === 'day' ? [c - 1, c + 1] : kind === 'days3' ? [c - 2, c + stripN() + 2] : kind === 'week' ? [D.weekStart(c) - 7, D.weekStart(c) + 14] : [D.monthStart(c) - 7, D.addMonths(c, 1) + 7];

function show(kind, cursor, dir = 0) {
  const old = st.inst;
  const [a, b] = rangeOf(kind, cursor); ensureRange(a, b);
  const inst = makeInst(kind, cursor);
  inst.el.style.visibility = 'hidden';
  host.append(inst.el);
  st.view = kind; st.cursor = cursor; st.inst = inst;
  requestAnimationFrame(() => { inst.paint(); inst.scrollToDefault(); inst.el.style.visibility = ''; });
  if (old) {
    if (dir) {
      old.el.style.zIndex = 1; inst.el.style.transform = `translateX(${dir * 100}%)`; inst.el.classList.add('anim'); old.el.classList.add('anim');
      requestAnimationFrame(() => requestAnimationFrame(() => { inst.el.style.transform = ''; old.el.style.transform = `translateX(${-dir * 100}%)`; }));
      setTimeout(() => { old.destroy(); old.el.remove(); inst.el.classList.remove('anim'); }, 630);
    } else { old.destroy(); old.el.remove(); inst.el.classList.add('view-in'); setTimeout(() => inst.el.classList.remove('view-in'), 400); }
  }
  updateChrome();
}
let stepping = false;
function stepStrip(dir) { // po animacji pasa: zamiana instancji bez migotania (ta sama pozycja przewijania)
  const old = st.inst;
  st.cursor += dir; const [a, b] = rangeOf('days3', st.cursor); ensureRange(a, b);
  const next = makeInst('days3', st.cursor); host.append(next.el); next.paint(); next.setScroll(old.getScroll()); next.adFrom(old.adHeight());
  st.inst = next; old.destroy(); old.el.remove(); updateChrome();
}
function slideStep(dir) {
  if (stepping) return; stepping = true;
  const [a, b] = rangeOf('days3', st.cursor + dir); ensureRange(a, b);
  st.inst.settle(dir).then(() => { stepStrip(dir); stepping = false; });
}
function setCursor(day, animate = true) {
  if (day === st.cursor && st.inst) return;
  const dir = day > st.cursor ? 1 : -1;
  const kind = st.view;
  if (kind === 'days3' && animate && Math.abs(day - st.cursor) === 1 && st.inst?.strip) { slideStep(dir); return; }
  if (kind === 'tasks') { st.cursor = day; return; }
  if (kind === 'agenda') { st.cursor = day; show('agenda', day, 0); return; }
  if (kind === 'month' && D.ymd(day).mo === D.ymd(st.cursor).mo && D.ymd(day).y === D.ymd(st.cursor).y) { st.cursor = day; st.inst.paint(); updateChrome(); return; }
  if (kind === 'year' && D.ymd(day).y === D.ymd(st.cursor).y) { st.cursor = day; st.inst.paint(); updateChrome(); return; }
  if (kind === 'week' && D.weekStart(day) === D.weekStart(st.cursor)) { st.cursor = day; show('week', day, 0); return; }
  show(kind, day, animate ? dir : 0);
}
function goDay(d) { if (st.view === 'day') return setCursor(d); const dir = d >= st.cursor ? 1 : -1; show('day', d, dir); } // wejście w dzień nie zmienia widoku zapamiętanego jako domyślny
function selectDay(d) { setCursor(d); }
function setView(kind) { if (kind === st.view) return; S.settings.view = kind; saveSettings(); show(kind, st.cursor, 0); if (kind === 'tasks') syncEverything(); }
// miesiąc i rok dzielą jedną ikonę; przejście między nimi to przybliżenie i oddalenie wokół miesiąca
const monthMode = () => (S.settings.monthMode === 'year' ? 'year' : 'month');
function zoomTo(kind, day, r) {
  show(kind, day, 0);
  const inst = st.inst, box = host.getBoundingClientRect();
  requestAnimationFrame(() => {
    r = r || inst.spot?.(day)?.getBoundingClientRect(); if (!r) return;
    inst.el.style.transformOrigin = `${r.left + r.width / 2 - box.left}px ${r.top + r.height / 2 - box.top}px`;
    try { inst.el.animate([{ transform: `scale(${kind === 'month' ? 0.3 : 2.4})`, opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 420, easing: 'cubic-bezier(.25, .75, .2, 1)' }).onfinish = () => { inst.el.style.transformOrigin = ''; }; } catch { /* bez animacji */ }
  });
}
function toMonthMode(v) { S.settings.view = v; saveSettings(); if (v === 'year' && st.view === 'month') zoomTo('year', st.cursor); else show(v, st.cursor, 0); }
function openMonth(first, btn) { // z widoku roku; nie zmienia widoku zapamiętanego jako domyślny
  const t = D.today(), same = (d) => D.monthStart(d) === first; sound('into');
  zoomTo('month', same(st.cursor) ? st.cursor : same(t) ? t : first, btn.getBoundingClientRect());
}
function goToday() {
  const t = D.today();
  if (st.cursor === t) { st.inst?.scrollToNow?.(); if (st.view === 'agenda' || st.view === 'month') st.inst?.scrollToDefault?.(); return; }
  setCursor(t);
}

function updateChrome() {
  const { y, mo } = D.ymd(st.cursor);
  if (st.view === 'tasks') titleText.textContent = 'Tasks';
  else if (st.view === 'year') { const yr = document.createElement('span'); yr.className = 'yr'; yr.textContent = String(y); titleText.replaceChildren(yr); }
  else { const yr = document.createElement('span'); yr.className = 'yr'; yr.textContent = ` ${y}`; titleText.replaceChildren(D.MONTHS[mo - 1], yr); }
  titleText.dataset.full = `${D.MONTHS[mo - 1]} ${y}`;
  subtitle.textContent = st.view === 'tasks' ? (T.lists.length ? `${T.tasks.filter((t) => !t.done).length} to do` : '') : st.view === 'days3' ? (() => { const a = D.ymd(st.cursor), b = D.ymd(st.cursor + stripN() - 1); return a.mo === b.mo ? `${a.d}–${b.d} ${D.MONTHS_GEN[b.mo - 1]}` : `${a.d} ${D.MONTHS_GEN[a.mo - 1].slice(0, 3)} – ${b.d} ${D.MONTHS_GEN[b.mo - 1].slice(0, 3)}`; })() : st.view === 'day' ? `${D.fmtDayLong(st.cursor)} · wk ${D.isoWeek(st.cursor)}` : st.view === 'week' ? `Week ${D.isoWeek(st.cursor)} · ${D.ymd(D.weekStart(st.cursor)).d}–${D.ymd(D.weekStart(st.cursor) + 6).d} ${D.MONTHS_GEN[D.ymd(D.weekStart(st.cursor) + 6).mo - 1].slice(0, 3)}` : '';
  const set = activeSet(); if (set && set !== calSets()[0] && st.view !== 'tasks') subtitle.replaceChildren(h('b', { class: 'set-name' }, set.name), subtitle.textContent ? ' · ' + subtitle.textContent : '');
  for (const b of $$('#tabs button')) b.setAttribute('aria-selected', String(b.dataset.view === (st.view === 'year' ? 'month' : st.view)));
  strip.hidden = st.view !== 'day';
  document.body.dataset.view = st.view;
  if (st.view === 'day') paintStrip();
}
function paintStrip() {
  const ws = D.weekStart(st.cursor), today = D.today();
  strip.replaceChildren(...Array.from({ length: 7 }, (_, i) => {
    const d = ws + i;
    const cols = [...new Set([...dayData(d).allDay.map((e) => evColor(e)), ...dayData(d).timed.map((t) => evColor(t.ev))])].slice(0, 3);
    return h('button', { class: `sd ${d === today ? 'today' : ''} ${d === st.cursor ? 'sel' : ''}`, dataset: { day: d }, 'aria-label': D.fmtDayLong(d), onclick: () => setCursor(d) },
      h('span', { class: 'l' }, D.WD_SHORT[i].replace('.', '')), h('span', { class: 'n' }, D.ymd(d).d), h('span', { class: 'dots' }, cols.map((c) => h('i', { style: { background: c } }))));
  }));
}
bindPointer(strip, (() => {
  let s = null;
  return {
    down(pt) { s = { x: pt.x, y: pt.y }; }, move() {},
    up(pt) { if (s && Math.abs(pt.x - s.x) > 50 && Math.abs(pt.x - s.x) > 2 * Math.abs(pt.y - s.y)) setCursor(st.cursor + (pt.x < s.x ? 7 : -7)); s = null; },
    cancel() { s = null; },
  };
})());

// Przesuwanie palcem między dniami / tygodniami / miesiącami (żywy podgląd sąsiedniej strony)
bindPointer(host, (() => {
  let sw = null;
  const W = () => host.clientWidth;
  function ensureNb(dir) {
    if (sw.nb && sw.dir === dir) return;
    if (sw.nb) { sw.nb.destroy(); sw.nb.el.remove(); }
    sw.dir = dir;
    const anchor = stepOf(st.view, st.cursor, dir);
    const [a, b] = rangeOf(st.view, anchor); ensureRange(a, b);
    sw.nb = makeInst(st.view, anchor); sw.nb.el.classList.add('swiping');
    host.append(sw.nb.el); sw.nb.paint(); sw.nb.setScroll(st.inst.getScroll());
  }
  return {
    down(pt, e) { if (stepping || lock.drag || st.view === 'agenda' || st.view === 'tasks' || document.querySelector('.sheet-root')) return false; sw = { x0: pt.x, y0: pt.y, t0: pt.t, mode: null, nb: null, dir: 0 }; },
    move(pt, e) {
      if (!sw || lock.drag) return;
      const dx = pt.x - sw.x0, dy = pt.y - sw.y0;
      if (!sw.mode) {
        if (Math.abs(dx) > 12 && Math.abs(dx) > 1.6 * Math.abs(dy)) { sw.mode = 'h'; st.inst.el.classList.add('swiping'); }
        else if (Math.abs(dy) > 12) { sw.mode = 'v'; return; } else return;
      }
      if (sw.mode !== 'h') return;
      if (e.cancelable) e.preventDefault();
      if (st.inst.strip) { // 3 dni: pas kolumn idzie za palcem, bez sąsiedniej strony
        const cw = st.inst.colW(), dir = dx < 0 ? 1 : -1;
        if (sw.dir !== dir) { sw.dir = dir; const [a, b] = rangeOf('days3', st.cursor + dir); ensureRange(a, b); }
        sw.strip = true; st.inst.slideBy(Math.abs(dx) > cw ? Math.sign(dx) * (cw + (Math.abs(dx) - cw) * 0.2) : dx); return;
      }
      ensureNb(dx < 0 ? 1 : -1);
      st.inst.el.style.transform = `translateX(${dx}px)`;
      sw.nb.el.style.transform = `translateX(${sw.dir * W() + dx}px)`;
    },
    up(pt) {
      if (sw && sw.mode === 'h' && sw.strip) {
        const dx = pt.x - sw.x0, v = dx / Math.max(1, pt.t - sw.t0), cw = st.inst.colW(), dir = sw.dir; sw = null;
        const commit = Math.sign(dx) === -dir && (Math.abs(dx) > cw * 0.3 || (Math.abs(v) > 0.45 && Math.abs(dx) > 30));
        st.inst.el.classList.remove('swiping');
        if (commit) { stepping = true; st.inst.settle(dir).then(() => { stepStrip(dir); stepping = false; }); }
        else st.inst.settle(0);
        return;
      }
      if (!sw || sw.mode !== 'h' || !sw.nb) { sw = null; return; }
      const dx = pt.x - sw.x0, v = dx / Math.max(1, pt.t - sw.t0);
      const commit = Math.abs(dx) > W() * 0.28 || (Math.abs(v) > 0.45 && Math.abs(dx) > 30);
      const cur = st.inst, nb = sw.nb, dir = sw.dir;
      cur.el.classList.add('anim'); nb.el.classList.add('anim');
      if (commit && Math.sign(dx) === -dir) {
        cur.el.style.transform = `translateX(${-dir * W()}px)`; nb.el.style.transform = 'translateX(0)';
        st.cursor = stepOf(st.view, st.cursor, dir); st.inst = nb;
        setTimeout(() => { cur.destroy(); cur.el.remove(); nb.el.classList.remove('anim', 'swiping'); nb.el.style.transform = ''; updateChrome(); nb.paint(); }, 610);
        updateChrome();
      } else {
        cur.el.style.transform = 'translateX(0)'; nb.el.style.transform = `translateX(${dir * W()}px)`;
        setTimeout(() => { nb.destroy(); nb.el.remove(); cur.el.classList.remove('anim', 'swiping'); cur.el.style.transform = ''; }, 610);
      }
      sw = null;
    },
    cancel() { if (sw?.strip) { st.inst.settle(0); st.inst.el.classList.remove('swiping'); } if (sw?.nb) { sw.nb.destroy(); sw.nb.el.remove(); st.inst.el.style.transform = ''; st.inst.el.classList.remove('swiping'); } sw = null; },
  };
})());

// ---- górny pasek, zakładki ------------------------------------------------------------------------------------
$('#search-btn').addEventListener('click', () => openSearch(ctx));
$('#cals-btn').addEventListener('click', () => openCalendars(ctx));
$('#settings-btn').addEventListener('click', () => openSettings(ctx));
// przycisk +: menu z dwiema akcjami (New event / New task); bez zadań od razu nowe wydarzenie
const fab = $('#fab');
let fabMenu = null;
function closeFab() { if (!fabMenu) return; const m = fabMenu; fabMenu = null; fab.classList.remove('open'); m.classList.add('out'); setTimeout(() => m.remove(), 200); }
function fabAction(kind) { closeFab(); if (kind === 'task') openTaskQuickAdd(ctx); else openQuickAdd(ctx, { day: st.view === 'tasks' ? D.today() : st.cursor }); }
fab.addEventListener('click', () => {
  if (fabMenu) { closeFab(); return; }
  if (!tasksEnabled()) { fabAction('event'); return; }
  const item = (kind, label, icon) => h('button', { type: 'button', class: 'fab-item', id: `fab-${kind}`, onclick: (e) => { e.stopPropagation(); fabAction(kind); } }, h('span', {}, label), h('i', { html: icon }));
  const first = st.view === 'tasks' ? [item('task', 'New task', ICON.check), item('event', 'New event', ICON.cals)] : [item('event', 'New event', ICON.cals), item('task', 'New task', ICON.check)];
  fabMenu = h('div', { class: 'fab-menu' }, h('div', { class: 'fab-scrim', onclick: closeFab }), h('div', { class: 'fab-items' }, ...first.reverse()));
  document.body.append(fabMenu); fab.classList.add('open');
});
titleText.addEventListener('click', () => { if (st.view !== 'tasks') goToday(); }); // stays in the current view, no pop-up calendar
for (const b of $$('#tabs button')) b.addEventListener('click', () => { if (wasHeld(b)) return; const v = b.dataset.view === 'month' ? monthMode() : b.dataset.view; if (st.view === v) return; sound('view_' + v); if (v === 'year') toMonthMode(v); else setView(v); });
// przytrzymanie ikony na dolnym pasku: menu z wariantami widoku; można puścić palec i stuknąć albo zjechać na opcję bez odrywania
let holdOpen = null;
function closeHoldMenu() { if (!holdOpen) return; const m = holdOpen; holdOpen = null; m.classList.add('out'); setTimeout(() => m.remove(), 180); }
function holdMenu(btn, options, pick) { // options() -> [[wartość, ikona, napis, wybrana]]
  const choose = (v) => { closeHoldMenu(); pick(v); };
  onHold(btn, () => {
    closeHoldMenu(); sound('pick');
    const r = btn.getBoundingClientRect(), opts = options();
    const box = h('div', { class: 'strip-pop', role: 'menu', style: { bottom: `${innerHeight - r.top + 8}px`, left: `${Math.max(10, r.left + r.width / 2 - 56)}px` } },
      opts.map(([v, icon, label, on]) => h('button', { type: 'button', role: 'menuitemradio', class: `strip-opt ${on ? 'on' : ''}`, 'data-n': v, 'aria-checked': String(on), onclick: () => choose(v) }, h('i', { html: icon }), h('span', {}, label))));
    // puszczenie palca po przytrzymaniu nie zamyka menu
    holdOpen = h('div', { class: 'strip-menu' }, h('div', { class: 'fab-scrim', onpointerdown: (e) => { e.currentTarget.dataset.own = '1'; }, onclick: (e) => { if (e.currentTarget.dataset.own) closeHoldMenu(); } }), box);
    document.body.append(holdOpen);
  }, 350);
  const optAt = (e) => (holdOpen ? document.elementFromPoint(e.clientX, e.clientY)?.closest?.('.strip-opt') : null);
  btn.addEventListener('pointermove', (e) => { if (!holdOpen) return; const o = optAt(e); for (const b of holdOpen.querySelectorAll('.strip-opt')) b.classList.toggle('hot', b === o); });
  btn.addEventListener('pointerup', (e) => { const o = optAt(e), v = o && options().find((x) => String(x[0]) === o.dataset.n); if (v) choose(v[0]); });
}
const stripBtn = $('#tabs [data-view="days3"]'), monthBtn = $('#tabs [data-view="month"]');
function syncStripBtn() { setStripIcon(stripN()); stripBtn.setAttribute('aria-label', `${stripN()} days`); setMonthIcon(monthMode()); monthBtn.setAttribute('aria-label', monthMode() === 'year' ? 'Year' : 'Month'); }
holdMenu(stripBtn, () => [2, 3, 4, 5].map((n) => [n, stripIcon(n), `${n} days`, n === stripN()]), (n) => {
  if (st.view === 'days3' && n === stripN()) return;
  sound('view_days3'); S.settings.stripDays = n; S.settings.view = 'days3'; saveSettings(); syncStripBtn(); show('days3', st.cursor, 0);
});
holdMenu(monthBtn, () => [['month', monthIcon('month'), 'Month', monthMode() === 'month'], ['year', monthIcon('year'), 'Year', monthMode() === 'year']], (v) => {
  S.settings.monthMode = v; saveSettings(); syncStripBtn(); if (st.view === v) return; sound('view_' + v); toMonthMode(v);
});
window.addEventListener('kal:textsize', () => { if (['day', 'days3', 'week'].includes(st.view)) ctx.rebuild(); });
document.addEventListener('keydown', (e) => {
  if (e.target.closest?.('input,textarea,select') || document.querySelector('.sheet-root')) return;
  if (e.key === 'ArrowLeft') setCursor(stepOf(st.view, st.cursor, -1)); else if (e.key === 'ArrowRight') setCursor(stepOf(st.view, st.cursor, 1));
  else if (e.key === 't') goToday(); else if (e.key === 'n') (st.view === 'tasks' ? openTaskQuickAdd(ctx) : openQuickAdd(ctx, { day: st.cursor })); else if (e.key === '/') { e.preventDefault(); openSearch(ctx); }
});

// ---- status synchronizacji -----------------------------------------------------------------------------------------
let pendSince = 0; // „waiting to send” pokazujemy dopiero, gdy wysyłanie się przeciąga: krótkie zapisy nie mrugają napisem
function paintStatus() {
  const q = S.queue.length + T.queue.length;
  let txt = '', cls = '';
  if (!q) pendSince = 0; else if (!pendSince) { pendSince = Date.now(); setTimeout(paintStatus, 5100); }
  if (navigator.onLine && S.authRequired) { txt = `Tap to sign in${q ? ` · ${q} waiting` : ''}`; cls = 'err'; }
  else if (!navigator.onLine || !S.online) { txt = q ? `Offline · ${q} ${q === 1 ? 'change' : 'changes'} waiting` : 'Offline'; cls = 'off'; }
  else if (S.syncing) { txt = 'Syncing…'; cls = 'sync'; }
  else if (q && Date.now() - pendSince > 5000) { txt = `${q} ${q === 1 ? 'change' : 'changes'} waiting to send`; cls = 'pending'; }
  else if (S.lastError) { txt = 'Sync error. Tap to retry'; cls = 'err'; }
  statusChip.textContent = txt; statusChip.className = cls; statusChip.hidden = !txt;
}
statusChip.addEventListener('click', () => { if (navigator.onLine && S.authRequired) { tellMain(); return; } toast('Syncing…'); syncEverything(); });
// Gdy palec leży na ekranie, odświeżenie z Google czeka: podmiana listy pod palcem gubiła stuknięcia.
let fingers = 0, ending = false, settleT = 0, owed = false, guardT = 0;
const touching = () => fingers > 0 || (!ending && performance.now() < settleT);
function paintSoon() { if (touching()) { owed = true; return; } owed = false; st.inst?.paint(); }
function lifted() { // to, co robi samo puszczenie palca (np. upuszczenie zadania), rysuje się od razu
  if (!fingers) return; fingers = 0; ending = true; settleT = performance.now() + 90; setTimeout(() => { ending = false; }, 0); setTimeout(() => { if (owed) paintSoon(); }, 110);
}
addEventListener('touchstart', (e) => { fingers = e.touches.length; clearTimeout(guardT); guardT = setTimeout(() => { fingers = 0; if (owed) paintSoon(); }, 6000); }, { capture: true, passive: true });
addEventListener('pointerup', (e) => { if (e.pointerType === 'touch' && fingers < 2) lifted(); }, true);
for (const n of ['touchend', 'touchcancel']) addEventListener(n, (e) => { if (!e.touches.length) lifted(); else fingers = e.touches.length; }, { capture: true, passive: true });
subscribe((kind) => {
  paintStatus();
  if (kind === 'sync' || kind === 'init') return;
  paintSoon();
  if (st.view === 'tasks') updateChrome();
  if (st.view === 'day') paintStrip();
  if (kind === 'data' || kind === 'calendars') notify?.syncNative();
});
bus.addEventListener('revealed', (e) => { const { id, name } = e.detail; setTimeout(() => toast(`“${name}” was hidden. It is now shown.`, { ms: 7000, action: { label: 'Hide', fn: () => setCalendarVisible(id, false) } }), 250); });
bus.addEventListener('toast', (e) => toast(e.detail.msg, { kind: e.detail.kind }));
window.addEventListener('online', () => { S.online = true; paintStatus(); syncEverything(); });
window.addEventListener('offline', () => { S.online = false; paintStatus(); });
document.addEventListener('visibilitychange', () => { if (!document.hidden && Date.now() - S.lastSync > 20000) syncEverything(); });
setInterval(() => { if (!document.hidden && navigator.onLine) syncEverything(); }, 60000);
// po północy przesuń "dziś"
let lastToday = D.today();
setInterval(() => { const t = D.today(); if (t !== lastToday) { if (st.cursor === lastToday) setCursor(t); lastToday = t; st.inst?.paint(); updateChrome(); } }, 30000);

// ---- baner przypomnienia -----------------------------------------------------------------------------------------------
function showBanner(p) {
  const root = $('#banners');
  const el = h('div', { class: 'banner', role: 'alert' },
    h('span', { class: 'bi', html: ICON.bell }),
    h('div', { class: 'bt' }, h('b', {}, p.title), h('span', {}, bodyText(p))),
    h('button', { class: 'bb', onclick: () => { el.remove(); if (String(p.evKey).startsWith('task')) { ctx.openTaskKey(p.evKey.replace(/^task\u0001/, '')); return; } const ev = S.events.get(p.evKey); if (ev) ctx.jumpToEvent(ev); } }, 'Show'),
    h('button', { class: 'bx', 'aria-label': 'Close', onclick: () => el.remove(), html: ICON.close }));
  root.append(el); setTimeout(() => el.remove(), 45000);
}

// ---- logowanie ----------------------------------------------------------------------------------------------------------------
function showLogin(msg, configured = true) {
  const el = $('#login');
  el.hidden = false;
  $('#login-msg').textContent = msg || 'Sign in with Google to sync your calendars. Google may ask you to sign in again about once an hour.';
  $('#login-btn').hidden = !configured;
  $('#login-setup').hidden = configured;
  $('#login-acc').hidden = true; $('#login-later').hidden = true;
}
function applyTasksSetting() {
  const on = tasksEnabled();
  $('#tabs [data-view="tasks"]').hidden = !on;
  rebuildEvents();
  if (!on && st.view === 'tasks') setView('day'); else { st.inst?.paint(); updateChrome(); }
}
// zmiana zestawu: zadania są osobnym źródłem na siatce, więc przeliczamy je razem z kalendarzami
ctx.setChanged = () => { rebuildEvents(); emit('data'); st.inst?.paint(); updateChrome(); };
ctx.accountsChanged = () => { updateChrome(); syncEverything(); };
// Wygasłe logowanie zasłania cały ekran (życzenie użytkownika: ma być jasne, czy jest zalogowany). Gdy otwarte jest okno edycji albo coś się
// pisze, ekran czeka do zamknięcia, żeby nie zgubić wpisanego tekstu. Bez internetu nie zasłania: kalendarz z pamięci zostaje widoczny.
const later = new Set(); // dodatkowe konta odłożone przyciskiem „Not now” do następnego otwarcia
const busyNow = () => !!document.querySelector('.sheet-root') || !!document.activeElement?.matches?.('input,textarea,select,[contenteditable="true"]') || touching();
let loginT = 0;
function tellMain() {
  paintStatus(); clearTimeout(loginT);
  if (!S.authRequired || !navigator.onLine || document.hidden || ($('#login').hidden === false && $('#login-acc').hidden)) return;
  if (busyNow()) { loginT = setTimeout(tellMain, 600); return; }
  showLogin('You are signed out of Google. Sign in to sync your calendars and tasks. Your changes are kept.');
}
function tellExpired() {
  if (!st.inst || S.authRequired || !navigator.onLine || !$('#login').hidden || busyNow()) return;
  const a = expired().find((x) => !later.has(x.email)); if (!a) return;
  showLogin(`You are signed out of ${a.email}. Sign in to sync its calendars and tasks.`);
  $('#login-btn').hidden = true; $('#login-acc').hidden = false; $('#login-later').hidden = false; $('#login-acc').dataset.email = a.email;
}
$('#login-acc').addEventListener('click', (e) => {
  e.preventDefault(); const email = e.currentTarget.dataset.email;
  signInAccount(email).then(() => { $('#login').hidden = true; toast(`Signed in: ${email}`); ctx.accountsChanged(); tellExpired(); })
    .catch((err) => { $('#login-msg').textContent = err instanceof Error && /^You signed in/.test(err.message) ? err.message : 'Sign-in did not finish. Tap “Sign in with Google” again. If nothing opens, allow pop-ups for this site.'; });
});
$('#login-later').addEventListener('click', () => { later.add($('#login-acc').dataset.email); $('#login').hidden = true; tellExpired(); });
setInterval(() => { if (!document.hidden) { if (S.authRequired) tellMain(); else tellExpired(); } }, 15000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) tellMain(); });
window.addEventListener('offline', () => { if (window.__kalRunning) $('#login').hidden = true; });
window.addEventListener('online', tellMain);
window.addEventListener('kal:signedin', () => { S.authRequired = false; S.online = true; $('#login').hidden = true; paintStatus(); toast('Signed in'); syncEverything(); setTimeout(tellExpired, 400); });
ctx.tasksSettingChanged = () => { applyTasksSetting(); syncEverything(); };
async function startApp() {
  window.__kalRunning = true;
  $('#login').hidden = true;
  st.view = ['day', 'days3', 'week', 'month', 'year', 'agenda', 'tasks'].includes(S.settings.view) && (S.settings.view !== 'tasks' || tasksEnabled()) ? S.settings.view : 'days3';
  st.cursor = D.today();
  show(st.view, st.cursor, 0);
  paintStatus();
  notify = initNotify({ showBanner, openEvent: (k) => { if (String(k).startsWith('task')) { ctx.openTaskKey(k); return; } const ev = S.events.get(k); if (ev) ctx.jumpToEvent(ev); } });
  applyTasksSetting();
  tellMain(); syncEverything();
  setTimeout(tellExpired, 1200);
  newYear();
}
async function boot() {
  await init();
  syncStripBtn(); applyFont(S.settings.font); applyTextScale(S.settings.textScale); applyTheme(S.settings.theme); applyTemplate(S.settings.template); applyAccent(S.settings.accent); setSoundOn(S.settings.sounds); ctx.rebuild?.();
  if (!window.__kalAutoTheme) { window.__kalAutoTheme = 1; // kal-auto-theme: przełączenie systemu w trybie Auto
    matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { if (S.settings.theme === 'auto') { applyTheme('auto'); ctx.rebuild?.(); } }); }
  await initTasks();
  if ('serviceWorker' in navigator && window.KAL_BUILD) navigator.serviceWorker.register('sw.js').catch(() => { /* bez trybu offline */ }); // start bez internetu i powiadomienia systemowe na iOS
  let cfg = null;
  try { cfg = await api.config(); } catch { /* offline */ }
  S.placePhotos = !!(cfg && cfg.placePhotos); S.mapSnapshots = !!(cfg && cfg.mapSnapshots);
  if (cfg && !cfg.configured) { showLogin('', false); return; }
  const known = !!(S.user && S.calendars.length && window.KalAccounts?.list?.().length); // jest konto i zapisane dane: pokazujemy je od razu, logowanie może poczekać
  if (cfg && !cfg.loggedIn) { if (!known) { showLogin(); return; } S.authRequired = true; startApp(); return; }
  if (cfg && cfg.loggedIn) {
    try { const me = await api.me(); setUser(me); } catch (e) { if (e.reauth && !known) { showLogin('Session expired. Please sign in again.'); return; } }
  } else if (!S.user) { showLogin('Cannot reach the server. Connect to the internet to sign in.'); return; }
  startApp();
}
bus.addEventListener('reauth', () => { if (st.inst && window.__kalRunning) tellMain(); });
boot();
void calById; void flush; void rgba;
