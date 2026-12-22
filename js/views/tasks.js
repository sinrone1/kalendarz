import { sound } from '../sound.js?v=20261222135223';
// Widok „Zadania”: Dziś, Nadchodzące, Bez terminu oraz projekty (listy Google Tasks) z podzadaniami.
import * as D from '../dates.js?v=20261222135223';
import { S, saveSettings } from '../store.js?v=20261222135223';
import { h, actionSheet, toast, ICON, confetti, onHold, wasHeld } from '../ui.js?v=20261222135223';
import {
  T, listById, childrenOf, topLevel, toggleDone, skipTask, updateTask, bucketOf, sortFlat, listColor, openCount, syncTasks, tasksEnabled, isArchived, isPinned, setPinned, setArchived, projSort, setProjSort, sortProjects,
} from '../tasks.js?v=20261222135223';
import { openTaskEditor, openListSheet, askDeleteProject, askClose, dueLabel, PRIO, PRIO_COLOR } from '../tasksheets.js?v=20261222135223';

export const SMART = [['today', 'Today'], ['upcoming', 'Upcoming'], ['none', 'No date'], ['projects', 'Projects'], ['all', 'All tasks'], ['completed', 'Done']];

export function taskRow(ctx, t, { showList = false, indent = false, parent = null, noDate = false, fold = null } = {}) {
  const today = D.today();
  const late = !t.done && t.due != null && t.due < today;
  const pc = t.p ? PRIO_COLOR[t.p] : null;
  const check = h('button', {
    type: 'button', class: `t-check ${t.done ? 'on' : ''} ${t.skip ? 'skip' : ''}`, 'aria-label': t.done ? 'Mark as not done' : 'Mark as done', 'aria-pressed': String(t.done),
    style: pc && !t.done ? { '--ring': pc } : {}, html: t.skip ? ICON.close : t.done ? ICON.check : '',
    onclick: (e) => {
      e.stopPropagation(); if (wasHeld(e.currentTarget)) return;
      const was = t.done;
      // najpierw krótka animacja ptaszka i wiersza, potem zapis (zapis od razu przebudowuje listę)
      const btn = e.currentTarget, row = btn.closest('.t-row');
      if (btn.dataset.busy) return; btn.dataset.busy = '1';
      btn.classList.toggle('on', !was); btn.classList.remove('skip'); btn.innerHTML = was ? '' : ICON.check; btn.classList.add('pop');
      if (!was) confetti(btn);
      row?.classList.add(was ? 'undoing' : 'completing');
      setTimeout(() => toggleDone(t), 320);
      toast(was ? 'Task restored' : 'Done', { ms: 2600, action: { label: 'Undo', fn: () => { const x = T.tasks.find((y) => y.listId === t.listId && y.id === t.id); if (x) toggleDone(x); } } });
    },
  });
  // przytrzymanie kółka: „Won't do” (jak Cancel w Things): zadanie znika z listy do zrobienia, ale nie liczy się jako wykonane
  onHold(check, async (btn) => {
    if (t.skip || btn.dataset.busy) return;
    const v = await askClose(t.title, { withDone: !t.done });
    const cur = () => T.tasks.find((y) => y.listId === t.listId && y.id === t.id) || t; // lista mogła się odświeżyć, gdy menu było otwarte
    if (v === 'done') { if (btn.isConnected) { delete btn.dataset.held; btn.click(); } else { confetti(null); toggleDone(cur()); } return; }
    if (v !== 'skip') return;
    btn.dataset.busy = '1';
    const was = t.done, row = btn.closest('.t-row');
    btn.classList.add('on', 'skip', 'pop'); btn.innerHTML = ICON.close; row?.classList.add('completing'); sound('undo');
    setTimeout(() => skipTask(cur()), 320);
    toast("Marked as Won't do", { ms: 2600, action: { label: 'Undo', fn: () => { const x = T.tasks.find((y) => y.listId === t.listId && y.id === t.id); if (x) updateTask(x, { done: was, skip: false }); } } });
  });
  const kids = t.parent ? [] : childrenOf(t);
  const meta = [];
  if (t.due != null && !noDate) meta.push(h('span', { class: `m due ${late ? 'late' : ''}` }, dueLabel(t.due, today) + (t.time != null ? ' ' + D.fmtTime(t.time) + (t.end != null ? '–' + D.fmtTime(t.end) : '') : '')));
  else if (t.time != null) meta.push(h('span', { class: 'm' }, D.fmtTime(t.time) + (t.end != null ? '–' + D.fmtTime(t.end) : '')));
  if (t.rep) meta.push(h('span', { class: 'm ic', title: 'Repeats', html: ICON.repeat }));
  if (t.p) meta.push(h('span', { class: 'm prio', title: 'Priority: ' + PRIO[t.p][1].toLowerCase(), style: { color: pc }, html: ICON.flag }));
  if (kids.length) meta.push(h('span', { class: 'm' }, `${kids.filter((k) => k.done).length}/${kids.length}`));
  for (const g of t.tags) meta.push(h('span', { class: 'm tag' }, '#' + g));
  if (showList) meta.push(h('span', { class: 'm list' }, h('i', { style: { background: t.color || listColor(t.listId) } }), listById(t.listId)?.title || ''));
  if (parent && showList) meta.push(h('span', { class: 'm' }, '↳ ' + parent.title));
  return h('div', { class: `t-row ${t.done ? 'done' : ''} ${indent ? 'sub' : ''}`, role: 'button', tabindex: '0', dataset: { key: t.key }, onclick: () => openTaskEditor(ctx, { task: t }),
    onkeydown: (e) => { if (e.key === 'Enter') openTaskEditor(ctx, { task: t }); } },
  check, h('div', { class: 't-main' }, h('div', { class: 't-title' }, t.title || '(No title)'), meta.length ? h('div', { class: 't-meta' }, meta) : null),
  fold ? h('button', { type: 'button', class: `t-fold ${fold.open ? 'open' : ''}`, 'aria-expanded': String(fold.open), 'aria-label': fold.open ? 'Hide subtasks' : 'Show subtasks', html: CHEV,
    onclick: (e) => { e.stopPropagation(); fold.toggle(); }, onkeydown: (e) => e.stopPropagation() }) : null);
}
const CHEV = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9.5l6 6 6-6"/></svg>';
// zadania z rozwiniętymi podzadaniami; standardowo wszystko jest zwinięte (jak w Google Tasks)
const unfolded = new Set((() => { try { return JSON.parse(localStorage.getItem('kal.unfolded') || '[]'); } catch { return []; } })());

export function createTasksView(ctx) {
  const el = h('div', { class: 'page tasks' });
  const chips = h('div', { class: 't-chips', id: 't-chips' });
  const scroller = h('div', { class: 'scroller t-scroll' });
  el.append(chips, scroller);
  let showDone = false;

  const sel = () => { const v = S.settings.tasksList || 'today'; return SMART.some(([k]) => k === v) || listById(v) ? v : 'today'; };
  const setSel = (v) => { S.settings.tasksList = v; saveSettings(); showDone = false; swOpen = null; paint(); scroller.scrollTop = 0; ctx.chrome?.(); };
  const open = () => T.tasks.filter((t) => !t.done && !isArchived(t.listId));
  const live = () => T.tasks.filter((t) => !isArchived(t.listId));
  let archOpen = false;
  const today = () => D.today();
  const counts = () => ({
    all: open().length,
    today: open().filter((t) => t.due != null && t.due <= today()).length,
    upcoming: open().filter((t) => t.due != null && t.due > today()).length,
    none: open().filter((t) => t.due == null).length,
    projects: 0, completed: 0,
  });

  function paintChips() {
    const c = counts(), cur = sel();
    const chip = (id, label, n, color) => h('button', { type: 'button', class: `t-chip ${cur === id ? 'on' : ''}`, 'data-list': id, 'aria-pressed': String(cur === id), onclick: () => setSel(id) },
      color ? h('i', { style: { background: color } }) : null, label, n ? h('em', {}, String(n)) : null);
    const inProject = !!listById(cur);
    // Projects jako pierwszy, wyróżniony przycisk z ikoną folderu; reszta filtrów za nim
    const projOn = cur === 'projects' || inProject;
    const proj = h('button', { type: 'button', class: `t-chip proj ${projOn ? 'on' : ''}`, 'data-list': 'projects', 'aria-pressed': String(projOn), onclick: () => setSel('projects') }, h('span', { class: 'pi', html: ICON.folder }), (SMART.find(([k]) => k === 'projects') || [0, 'Projects'])[1]);
    chips.replaceChildren(proj, h('span', { class: 't-sep' }), ...SMART.filter(([k]) => k !== 'projects').map(([k, l]) => chip(k, l, c[k])));
    const on = chips.querySelector('.t-chip.on');
    if (on) { const l = on.offsetLeft - 16; if (Math.abs(chips.scrollLeft - l) > chips.clientWidth) chips.scrollLeft = l; }
  }

  // przesunięcie wiersza projektu w bok odsłania Archive i Delete
  let swOpen = null; // { id, dir }: który wiersz jest odsłonięty (przetrwa odświeżenie listy)
  const SW = 176;
  function closeSwipe() { if (!swOpen) return; swOpen = null; for (const r of scroller.querySelectorAll('.p-swipe')) { r._x?.(0); } }
  function setArch(l, on) {
    swOpen = null; setArchived(l.id, on); paint();
    toast(on ? 'Project archived' : 'Restored from archive', { ms: 4000, action: { label: 'Undo', fn: () => { setArchived(l.id, !on); paint(); } } });
  }
  function swipeRow(l, row) {
    const arch = isArchived(l.id);
    const acts = (side) => { const a = h('button', { type: 'button', class: 'sw-b arch', 'data-act': 'archive', tabindex: '-1', onclick: () => setArch(l, !arch) }, h('span', { html: arch ? ICON.refresh : ICON.box }), arch ? 'Restore' : 'Archive');
      const d = h('button', { type: 'button', class: 'sw-b del', 'data-act': 'delete', tabindex: '-1', onclick: async () => { if (await askDeleteProject(l, { archive: arch ? null : () => setArch(l, true) })) paint(); closeSwipe(); } }, h('span', { html: ICON.trash }), 'Delete');
      return h('div', { class: `sw-acts ${side}` }, side === 'l' ? [d, a] : [a, d]); };
    const L = acts('l'), R = acts('r'), wrap = h('div', { class: 'p-swipe', 'data-swipe': l.id }, L, R, row);
    const put = (x, anim = true) => { row.style.transition = anim ? '' : 'none'; row.style.transform = x ? `translateX(${x}px)` : ''; L.style.visibility = x > 0 ? 'visible' : ''; R.style.visibility = x < 0 ? 'visible' : ''; };
    wrap._x = put;
    let sx = 0, sy = 0, x0 = 0, x = 0, mode = null, skip = false;
    row.addEventListener('touchstart', (e) => {
      skip = false; if (e.touches.length !== 1) { mode = null; return; }
      if (swOpen && swOpen.id !== l.id) { closeSwipe(); skip = true; }
      sx = e.touches[0].clientX; sy = e.touches[0].clientY; x0 = x = swOpen?.id === l.id ? swOpen.dir * SW : 0; mode = 'wait';
    }, { passive: true });
    row.addEventListener('touchmove', (e) => {
      if (!mode) return; const dx = e.touches[0].clientX - sx, dy = e.touches[0].clientY - sy;
      if (mode === 'wait') { if (Math.abs(dy) > 8 && Math.abs(dy) > Math.abs(dx)) { mode = null; return; } if (Math.abs(dx) < 8) return; mode = 'swipe'; skip = true; }
      e.preventDefault(); x = x0 + dx; const over = Math.abs(x) - SW; if (over > 0) x = Math.sign(x) * (SW + over * .25); put(x, false);
    }, { passive: false });
    const end = () => {
      if (mode !== 'swipe') { mode = null; return; } mode = null;
      const dir = Math.sign(x), opened = x0 !== 0 && Math.sign(x0) === dir;
      if (Math.abs(x) > (opened ? SW * .7 : SW * .3)) { swOpen = { id: l.id, dir }; put(dir * SW); } else { swOpen = null; put(0); }
    };
    row.addEventListener('touchend', end); row.addEventListener('touchcancel', end);
    row.addEventListener('click', (e) => { if (skip || swOpen) { e.stopImmediatePropagation(); e.preventDefault(); if (!skip) closeSwipe(); skip = false; } }, { capture: true });
    if (swOpen?.id === l.id) put(swOpen.dir * SW, false);
    return wrap;
  }
  scroller.addEventListener('scroll', () => { if (swOpen && !document.querySelector('.sheet')) closeSwipe(); }, { passive: true });

  // sortowanie projektów; Manual: wiersz przeciąga się za uchwyt z prawej
  const SORTS = [['az', 'Name A–Z'], ['za', 'Name Z–A'], ['count', 'Most tasks'], ['manual', 'Manual']];
  const shownOrder = () => [...scroller.querySelectorAll('.p-swipe')].map((e) => e.dataset.swipe);
  async function pickSort() {
    closeSwipe(); const cur = projSort();
    const v = await actionSheet({ title: 'Sort projects', actions: SORTS.map(([k, l]) => ({ label: k === cur ? `✓ ${l}` : l, value: k })) });
    if (!v || v === cur) return;
    // pierwszy raz ręcznie: startujemy od kolejności, którą widać teraz
    setProjSort(v, v === 'manual' && !S.settings.taskMeta?.order?.length ? shownOrder() : null); paint(); scroller.scrollTop = 0;
    if (v === 'manual') toast('Drag the handle to reorder', { ms: 3000 });
  }
  let pd = null; // przeciągany projekt
  function dragHandle() {
    const g = h('span', { class: 'p-grip', 'aria-label': 'Drag to reorder', html: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M5 8.5h14M5 12h14M5 15.5h14"/></svg>' });
    g.addEventListener('click', (e) => { e.stopPropagation(); e.preventDefault(); });
    g.addEventListener('touchstart', (e) => e.stopPropagation(), { passive: true }); // uchwyt nie uruchamia przesuwania w bok
    const move = () => {
      const y = pd.y - pd.y0 + scroller.scrollTop - pd.st0; pd.wrap.style.transform = `translateY(${y}px)`;
      const mid = pd.top + pd.hh / 2 + y; let to = 0;
      pd.items.forEach((it, i) => { if (i !== pd.from && it.top + it.hh / 2 < mid) to++; });
      if (to !== pd.to) { pd.to = to; sound('pick'); }
      pd.items.forEach((it, i) => { if (i === pd.from) return; const k = i > pd.from ? i - 1 : i; it.el.style.transform = i > pd.from && k < pd.to ? `translateY(${-pd.hh}px)` : i < pd.from && k >= pd.to ? `translateY(${pd.hh}px)` : ''; });
    };
    const loop = () => {
      if (!pd) return; const r = scroller.getBoundingClientRect(); let d = 0;
      if (pd.y < r.top + 50) d = -Math.ceil((r.top + 50 - pd.y) / 5); else if (pd.y > r.bottom - 60) d = Math.ceil((pd.y - r.bottom + 60) / 5);
      if (d) { const b = scroller.scrollTop; scroller.scrollTop += Math.max(-14, Math.min(14, d)); if (scroller.scrollTop !== b) move(); }
      pd.raf = requestAnimationFrame(loop);
    };
    g.addEventListener('pointerdown', (e) => {
      if (pd || (e.pointerType === 'mouse' && e.button)) return; closeSwipe();
      const wrap = g.closest('.p-swipe'), els = [...wrap.parentElement.querySelectorAll('.p-swipe')];
      const items = els.map((el) => ({ el, top: el.offsetTop, hh: el.offsetHeight })), from = els.indexOf(wrap);
      pd = { wrap, items, from, to: from, top: items[from].top, hh: items[from].hh, y: e.clientY, y0: e.clientY, st0: scroller.scrollTop, id: e.pointerId };
      try { g.setPointerCapture(e.pointerId); } catch { /* */ }
      wrap.classList.add('drag'); wrap.parentElement.classList.add('sorting'); sound('lift'); pd.raf = requestAnimationFrame(loop);
    });
    g.addEventListener('pointermove', (e) => { if (!pd || e.pointerId !== pd.id) return; pd.y = e.clientY; move(); });
    const end = (ok) => (e) => {
      if (!pd || e.pointerId !== pd.id) return; const p = pd; pd = null; cancelAnimationFrame(p.raf);
      if (ok) sound('drop');
      if (ok && p.to !== p.from) {
        const sec = p.items.map((it) => it.el.dataset.swipe), [id] = sec.splice(p.from, 1); sec.splice(p.to, 0, id);
        // podmieniamy kolejność tylko w tej sekcji; projekty spoza ekranu (np. zwinięte archiwum) zostają na swoich miejscach
        const all = sortProjects(T.lists).map((l) => l.id), set = new Set(sec); let i = 0;
        setProjSort('manual', all.map((x) => (set.has(x) ? sec[i++] : x)));
      }
      paint();
    };
    g.addEventListener('pointerup', end(true)); g.addEventListener('pointercancel', end(false));
    return g;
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

  // zadanie główne i, jeśli rozwinięte, jego podzadania
  function family(box, t, kids, opts = {}) {
    const k = t.listId + '/' + t.id, open = unfolded.has(k);
    const toggle = () => { if (open) unfolded.delete(k); else unfolded.add(k); try { localStorage.setItem('kal.unfolded', JSON.stringify([...unfolded].slice(-300))); } catch { /* bez zapisu */ } paint(); };
    box.append(taskRow(ctx, t, { ...opts, fold: kids.length ? { open, toggle } : null }));
    if (open) for (const c of kids) box.append(taskRow(ctx, c, { indent: true }));
  }

  function group(title, items, opts = {}) {
    if (!items.length) return null;
    return h('section', { class: 't-sec' }, h('div', { class: 'ag-day sticky t-sechead' }, title, h('span', {}, String(items.length))), items.map((t) => taskRow(ctx, t, opts)));
  }

  function paint() {
    if (pd) return; // w trakcie przeciągania lista stoi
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
      const items = live().filter((t) => t.due != null && (t.done ? t.due === t0 : t.due <= t0)).sort((a, b) => (a.done - b.done) || sortFlat(a, b));
      const parents = new Map(T.tasks.map((t) => [t.listId + t.id, t]));
      const opts = { showList: true };
      const late = items.filter((t) => t.due < t0), td = items.filter((t) => t.due === t0);
      const nOpen = (a) => a.filter((t) => !t.done).length;
      const mk = (a) => a.map((t) => taskRow(ctx, t, { ...opts, parent: t.parent ? parents.get(t.listId + t.parent) : null }));
      if (late.length) scroller.append(h('section', { class: 't-sec' }, h('div', { class: 'ag-day sticky t-sechead late' }, 'Overdue', h('span', {}, String(late.length))), mk(late)));
      if (td.length) scroller.append(h('section', { class: 't-sec' }, h('div', { class: 'ag-day sticky t-sechead' }, 'Today', h('span', {}, String(nOpen(td)))), mk(td)));
      if (!items.length) scroller.append(h('div', { class: 'empty big', id: 't-empty' }, 'Nothing for today.'));
    } else if (cur === 'all') {
      // wszystko do zrobienia ze wszystkich projektów na jednej liście: najpierw z terminem, potem bez; podzadania pod swoim zadaniem
      const items = open(), ids = new Map(items.map((t) => [t.listId + t.id, t]));
      const all = new Map(T.tasks.map((t) => [t.listId + t.id, t]));
      const kids = new Map(); const tops = [];
      for (const t of items) { const k = t.parent && t.listId + t.parent; if (k && ids.has(k)) kids.set(k, [...(kids.get(k) || []), t]); else tops.push(t); }
      const sec = h('section', { class: 't-sec' });
      for (const t of tops.sort(sortFlat)) {
        family(sec, t, (kids.get(t.listId + t.id) || []).sort(sortFlat), { showList: true, parent: t.parent ? all.get(t.listId + t.parent) : null });
      }
      scroller.append(items.length ? sec : h('div', { class: 'empty big', id: 't-empty' }, 'All done.'));
    } else if (cur === 'upcoming') {
      const items = open().filter((t) => t.due != null && t.due > t0).sort(sortFlat);
      let last = null, sec = null;
      for (const t of items) {
        if (t.due !== last) { last = t.due; sec = h('section', { class: 't-sec' }, h('div', { class: 'ag-day sticky t-sechead' }, h('div', { class: 'one-ln' }, h('b', {}, D.relDayLabel(t.due) ? D.relDayLabel(t.due) + ', ' : ''), D.fmtDayShort(t.due, true)))); scroller.append(sec); }
        sec.append(taskRow(ctx, t, { showList: true, noDate: true })); // data jest w nagłówku dnia
      }
      if (!items.length) scroller.append(h('div', { class: 'empty big', id: 't-empty' }, 'No tasks with a future due date.'));
    } else if (cur === 'none') {
      const items = open().filter((t) => t.due == null).sort(sortFlat);
      const g = group('No due date', items, { showList: true });
      if (g) scroller.append(g); else scroller.append(h('div', { class: 'empty big', id: 't-empty' }, 'Everything has a due date.'));
    } else if (cur === 'projects') {
      const manual = projSort() === 'manual';
      const sortBtn = h('button', { type: 'button', class: 'p-sort', id: 't-sort', onclick: pickSort }, h('span', { class: 'p-sort-i', html: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M8 5v14M4.5 15.5L8 19l3.5-3.5M16 19V5M12.5 8.5L16 5l3.5 3.5"/></svg>' }), SORTS.find(([k]) => k === projSort())[1]);
      const row = (l) => swipeRow(l, h('button', { type: 'button', class: 'p-row', 'data-list': l.id, onclick: () => setSel(l.id) },
        h('i', { style: { background: listColor(l.id) } }), h('span', { class: 'p-name' }, l.title),
        isPinned(l.id) ? h('span', { class: 'p-pin', 'aria-label': 'Pinned', html: ICON.flag }) : null,
        h('em', {}, String(openCount(l.id) || '')), manual ? dragHandle() : h('span', { class: 'p-chev' }, '›')));
      const act = T.lists.filter((l) => !isArchived(l.id));
      const pinned = sortProjects(act.filter((l) => isPinned(l.id)));
      const rest = sortProjects(act.filter((l) => !isPinned(l.id)));
      const arch = sortProjects(T.lists.filter((l) => isArchived(l.id)));
      if (pinned.length) scroller.append(h('section', { class: 't-sec' }, h('div', { class: 'ag-day t-sechead' }, 'Pinned', sortBtn), pinned.map(row)));
      scroller.append(h('section', { class: 't-sec' }, h('div', { class: 'ag-day t-sechead' }, h('div', {}, 'Projects ', h('span', {}, String(rest.length))), pinned.length ? null : sortBtn), rest.map(row),
        h('button', { type: 'button', class: 'p-row p-add', id: 't-addlist', onclick: () => openListSheet(ctx, null, () => paint()) }, h('span', { class: 'p-plus', html: ICON.plus }), h('span', { class: 'p-name' }, 'New project'))));
      if (arch.length) {
        scroller.append(h('button', { class: 'ag-more', id: 't-arch-toggle', onclick: () => { archOpen = !archOpen; paint(); } }, `${archOpen ? 'Hide' : 'Show'} archive (${arch.length})`));
        if (archOpen) scroller.append(h('section', { class: 't-sec p-arch' }, h('div', { class: 'ag-day t-sechead' }, 'Archive'), arch.map(row)));
      }
    } else if (cur === 'completed') {
      const items = T.tasks.filter((t) => t.done).sort((a, b) => (b.completed || b.updated || 0) - (a.completed || a.updated || 0)).slice(0, 300);
      const parents = new Map(T.tasks.map((t) => [t.listId + t.id, t]));
      let last = null, sec = null;
      for (const t of items) {
        const ms = t.completed || t.updated || 0;
        const day = ms ? D.dayOf(ms) : null;
        if (day !== last) {
          last = day;
          const lab = day == null ? 'Earlier' : (D.relDayLabel(day) || D.fmtDayShort(day, true));
          sec = h('section', { class: 't-sec' }, h('div', { class: 'ag-day sticky t-sechead' }, lab)); scroller.append(sec);
        }
        sec.append(taskRow(ctx, t, { showList: true, parent: t.parent ? parents.get(t.listId + t.parent) : null }));
      }
      if (!items.length) scroller.append(h('div', { class: 'empty big', id: 't-empty' }, 'Nothing completed yet.'));
    } else {
      const l = listById(cur);
      const arch = isArchived(l.id), pin = isPinned(l.id);
      scroller.append(h('button', { type: 'button', class: 'p-back', id: 't-back', onclick: () => setSel('projects') }, '‹ Projects'));
      scroller.append(h('div', { class: 't-lhead' }, h('i', { style: { background: listColor(l.id) } }), h('h2', {}, l.title), h('span', { class: 'muted' }, arch ? 'Archived' : `${openCount(l.id)} to do`)));
      scroller.append(h('div', { class: 'p-actions' },
        arch ? null : h('button', { class: 'pill-btn', id: 't-pin', onclick: () => { setPinned(l.id, !pin); toast(pin ? 'Unpinned' : 'Pinned'); paint(); } }, pin ? 'Unpin' : 'Pin'),
        h('button', { class: 'pill-btn', id: 't-archive', onclick: () => { setArchived(l.id, !arch); toast(arch ? 'Restored from archive' : 'Moved to archive'); if (!arch) setSel('projects'); else paint(); } }, arch ? 'Restore' : 'Archive'),
        h('button', { class: 'pill-btn', id: 't-list-edit', onclick: () => openListSheet(ctx, l, () => paint()) }, 'Edit')));
      const tops = topLevel(l.id);
      const recent = Date.now() - 86400000;
      const keepDone = (t) => t.done && ((t.completed || 0) > recent || t.due === t0); // zrobione w ostatniej dobie zostają na liście
      const openTops = tops.filter((t) => !t.done || keepDone(t)).sort((a, b) => a.done - b.done), doneTops = tops.filter((t) => t.done && !keepDone(t));
      const sec = h('section', { class: 't-sec' });
      for (const t of openTops) family(sec, t, childrenOf(t));
      if (openTops.length) scroller.append(sec); else scroller.append(h('div', { class: 'empty big', id: 't-empty' }, tops.length ? 'All done.' : 'This project is empty. Tap + to add a task.'));
      if (doneTops.length) {
        scroller.append(h('button', { class: 'ag-more t-donetoggle', id: 't-done-toggle', onclick: () => { showDone = !showDone; paint(); } }, `${showDone ? 'Hide' : 'Show'} completed (${doneTops.length})`));
        if (showDone) { const ds = h('section', { class: 't-sec' }); for (const t of doneTops) family(ds, t, childrenOf(t)); scroller.append(ds); }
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
