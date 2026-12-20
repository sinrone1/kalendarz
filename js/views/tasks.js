// Widok „Zadania”: Dziś, Nadchodzące, Bez terminu oraz projekty (listy Google Tasks) z podzadaniami.
import * as D from '../dates.js?v=20261220164720';
import { S, saveSettings } from '../store.js?v=20261220164720';
import { h, toast, ICON } from '../ui.js?v=20261220164720';
import {
  T, listById, childrenOf, topLevel, toggleDone, bucketOf, sortFlat, listColor, openCount, syncTasks, tasksEnabled,
} from '../tasks.js?v=20261220164720';
import { openTaskEditor, openListSheet, dueLabel, PRIO, PRIO_COLOR } from '../tasksheets.js?v=20261220164720';

export const SMART = [['today', 'Today'], ['upcoming', 'Upcoming'], ['none', 'No due date']];

export function taskRow(ctx, t, { showList = false, indent = false, parent = null } = {}) {
  const today = D.today();
  const late = !t.done && t.due != null && t.due < today;
  const pc = t.p ? PRIO_COLOR[t.p] : null;
  const check = h('button', {
    type: 'button', class: `t-check ${t.done ? 'on' : ''}`, 'aria-label': t.done ? 'Mark as not done' : 'Mark as done', 'aria-pressed': String(t.done),
    style: pc && !t.done ? { '--ring': pc } : {}, html: t.done ? ICON.check : '',
    onclick: (e) => {
      e.stopPropagation();
      const was = t.done;
      toggleDone(t);
      toast(was ? 'Task restored' : 'Done', { ms: 2600, action: { label: 'Undo', fn: () => { const x = T.tasks.find((y) => y.listId === t.listId && y.id === t.id); if (x) toggleDone(x); } } });
    },
  });
  const kids = t.parent ? [] : childrenOf(t);
  const meta = [];
  if (t.due != null) meta.push(h('span', { class: `m due ${late ? 'late' : ''}` }, dueLabel(t.due, today) + (t.time != null ? ' ' + D.fmtTime(t.time) + (t.end != null ? '–' + D.fmtTime(t.end) : '') : '')));
  else if (t.time != null) meta.push(h('span', { class: 'm' }, D.fmtTime(t.time) + (t.end != null ? '–' + D.fmtTime(t.end) : '')));
  if (t.rep) meta.push(h('span', { class: 'm ic', title: 'Repeats', html: ICON.repeat }));
  if (t.p) meta.push(h('span', { class: 'm prio', title: 'Priority: ' + PRIO[t.p][1].toLowerCase(), style: { color: pc }, html: ICON.flag }));
  if (kids.length) meta.push(h('span', { class: 'm' }, `${kids.filter((k) => k.done).length}/${kids.length}`));
  for (const g of t.tags) meta.push(h('span', { class: 'm tag' }, '#' + g));
  if (showList) meta.push(h('span', { class: 'm list' }, h('i', { style: { background: t.color || listColor(t.listId) } }), listById(t.listId)?.title || ''));
  if (parent && showList) meta.push(h('span', { class: 'm' }, '↳ ' + parent.title));
  return h('div', { class: `t-row ${t.done ? 'done' : ''} ${indent ? 'sub' : ''}`, role: 'button', tabindex: '0', dataset: { key: t.key }, onclick: () => openTaskEditor(ctx, { task: t }),
    onkeydown: (e) => { if (e.key === 'Enter') openTaskEditor(ctx, { task: t }); } },
  check, h('div', { class: 't-main' }, h('div', { class: 't-title' }, t.title || '(No title)'), meta.length ? h('div', { class: 't-meta' }, meta) : null));
}

export function createTasksView(ctx) {
  const el = h('div', { class: 'page tasks' });
  const chips = h('div', { class: 't-chips', id: 't-chips' });
  const scroller = h('div', { class: 'scroller t-scroll' });
  el.append(chips, scroller);
  let showDone = false;

  const sel = () => { const v = S.settings.tasksList || 'today'; return SMART.some(([k]) => k === v) || listById(v) ? v : 'today'; };
  const setSel = (v) => { S.settings.tasksList = v; saveSettings(); showDone = false; paint(); scroller.scrollTop = 0; ctx.chrome?.(); };
  const open = () => T.tasks.filter((t) => !t.done);
  const today = () => D.today();
  const counts = () => ({
    today: open().filter((t) => t.due != null && t.due <= today()).length,
    upcoming: open().filter((t) => t.due != null && t.due > today()).length,
    none: open().filter((t) => t.due == null).length,
  });

  function paintChips() {
    const c = counts(), cur = sel();
    const chip = (id, label, n, color) => h('button', { type: 'button', class: `t-chip ${cur === id ? 'on' : ''}`, 'data-list': id, 'aria-pressed': String(cur === id), onclick: () => setSel(id) },
      color ? h('i', { style: { background: color } }) : null, label, n ? h('em', {}, String(n)) : null);
    chips.replaceChildren(
      ...SMART.map(([k, l]) => chip(k, l, c[k])),
      h('span', { class: 't-sep' }),
      ...T.lists.map((l) => chip(l.id, l.title, openCount(l.id), listColor(l.id))),
      h('button', { type: 'button', class: 't-chip add', id: 't-addlist', 'aria-label': 'New project', onclick: () => openListSheet(ctx, null, () => paint()) }, h('span', { html: ICON.plus }), 'Project'));
    const on = chips.querySelector('.t-chip.on');
    if (on) { const l = on.offsetLeft - 16; if (Math.abs(chips.scrollLeft - l) > chips.clientWidth) chips.scrollLeft = l; }
  }

  function statusCard() {
    if (T.status === 'scope') {
      return h('div', { class: 't-note', id: 't-status' }, h('b', {}, 'Tasks need extra Google permission'),
        h('p', {}, 'This account was signed in for the calendar only. Sign in again and allow access to tasks. Changes made offline will then be sent.'),
        h('a', { class: 'btn primary', id: 't-relogin', href: '/auth/login' }, 'Sign in again'));
    }
    if (T.status === 'api_disabled') {
      return h('div', { class: 't-note', id: 't-status' }, h('b', {}, 'Google Tasks API is turned off'),
        h('p', {}, 'In the Google Cloud project this app uses, enable “Google Tasks API” (APIs & Services → Library → Google Tasks API → Enable). Then come back here and tap “Try again”.'),
        h('button', { class: 'btn primary', id: 't-retry', onclick: () => { T.status = 'idle'; syncTasks({ force: true }); } }, 'Try again'));
    }
    return null;
  }

  function group(title, items, opts = {}) {
    if (!items.length) return null;
    return h('section', { class: 't-sec' }, h('div', { class: 'ag-day sticky t-sechead' }, title, h('span', {}, String(items.length))), items.map((t) => taskRow(ctx, t, opts)));
  }

  function paint() {
    const keep = scroller.scrollTop;
    paintChips();
    scroller.replaceChildren();
    const note = statusCard(); if (note) scroller.append(note);
    if (!tasksEnabled()) { scroller.append(h('div', { class: 'empty big' }, 'Tasks are turned off in Settings.')); return; }
    if (!T.lists.length) {
      scroller.append(h('div', { class: 'empty big', id: 't-empty' }, T.syncing ? 'Loading tasks…' : T.status === 'ok' ? 'You have no projects yet.' : 'No tasks. Connect to the internet to download them.'));
      if (T.status === 'ok') scroller.append(h('div', { class: 't-center' }, h('button', { class: 'btn primary', onclick: () => openListSheet(ctx, null, () => paint()) }, 'Add project')));
      return;
    }
    const cur = sel(), t0 = today();
    if (cur === 'today') {
      // zrobione na dziś zostają w planie dnia (przyciemnione, z ptaszkiem)
      const items = T.tasks.filter((t) => t.due != null && (t.done ? t.due === t0 : t.due <= t0)).sort((a, b) => (a.done - b.done) || sortFlat(a, b));
      const parents = new Map(T.tasks.map((t) => [t.listId + t.id, t]));
      const opts = { showList: true };
      const late = items.filter((t) => t.due < t0), td = items.filter((t) => t.due === t0);
      const nOpen = (a) => a.filter((t) => !t.done).length;
      const mk = (a) => a.map((t) => taskRow(ctx, t, { ...opts, parent: t.parent ? parents.get(t.listId + t.parent) : null }));
      if (late.length) scroller.append(h('section', { class: 't-sec' }, h('div', { class: 'ag-day sticky t-sechead late' }, 'Overdue', h('span', {}, String(late.length))), mk(late)));
      if (td.length) scroller.append(h('section', { class: 't-sec' }, h('div', { class: 'ag-day sticky t-sechead' }, 'Today', h('span', {}, String(nOpen(td)))), mk(td)));
      if (!items.length) scroller.append(h('div', { class: 'empty big', id: 't-empty' }, 'Nothing for today.'));
    } else if (cur === 'upcoming') {
      const items = open().filter((t) => t.due != null && t.due > t0).sort(sortFlat);
      let last = null, sec = null;
      for (const t of items) {
        if (t.due !== last) { last = t.due; sec = h('section', { class: 't-sec' }, h('div', { class: 'ag-day sticky t-sechead' }, h('b', {}, D.relDayLabel(t.due) ? D.relDayLabel(t.due) + ', ' : ''), D.fmtDayLong(t.due, D.ymd(t.due).y !== D.ymd(t0).y))); scroller.append(sec); }
        sec.append(taskRow(ctx, t, { showList: true }));
      }
      if (!items.length) scroller.append(h('div', { class: 'empty big', id: 't-empty' }, 'No tasks with a future due date.'));
    } else if (cur === 'none') {
      const items = open().filter((t) => t.due == null).sort(sortFlat);
      const g = group('No due date', items, { showList: true });
      if (g) scroller.append(g); else scroller.append(h('div', { class: 'empty big', id: 't-empty' }, 'Everything has a due date.'));
    } else {
      const l = listById(cur);
      scroller.append(h('div', { class: 't-lhead' }, h('i', { style: { background: listColor(l.id) } }), h('h2', {}, l.title), h('span', { class: 'muted' }, `${openCount(l.id)} to do`),
        h('button', { class: 'pill-btn', id: 't-list-edit', onclick: () => openListSheet(ctx, l, () => paint()) }, 'Edit')));
      const tops = topLevel(l.id);
      const keepDone = (t) => t.done && t.due === t0; // zrobione na dziś zostają na liście
      const openTops = tops.filter((t) => !t.done || keepDone(t)), doneTops = tops.filter((t) => t.done && !keepDone(t));
      const sec = h('section', { class: 't-sec' });
      for (const t of openTops) { sec.append(taskRow(ctx, t)); for (const k of childrenOf(t)) sec.append(taskRow(ctx, k, { indent: true })); }
      if (openTops.length) scroller.append(sec); else scroller.append(h('div', { class: 'empty big', id: 't-empty' }, tops.length ? 'All done.' : 'This project is empty. Tap + to add a task.'));
      if (doneTops.length) {
        scroller.append(h('button', { class: 'ag-more t-donetoggle', id: 't-done-toggle', onclick: () => { showDone = !showDone; paint(); } }, `${showDone ? 'Hide' : 'Show'} completed (${doneTops.length})`));
        if (showDone) { const ds = h('section', { class: 't-sec' }); for (const t of doneTops) { ds.append(taskRow(ctx, t)); for (const k of childrenOf(t)) ds.append(taskRow(ctx, k, { indent: true })); } scroller.append(ds); }
      }
    }
    scroller.scrollTop = keep;
  }
  paint();
  return {
    el, paint, kind: 'tasks', anchor: 0, scroller, getScroll: () => scroller.scrollTop, setScroll: (v) => { scroller.scrollTop = v; }, scrollToDefault() { scroller.scrollTop = 0; },
    scrollToNow() { scroller.scrollTop = 0; }, destroy() {},
  };
}
