import { createSorter } from '../dragsort.js?v=20261222170635';
import { askText } from '../panels.js?v=20261222170635';
import { sound } from '../sound.js?v=20261222170635';
// Widok „Zadania”: Dziś, Nadchodzące, Bez terminu oraz projekty (listy Google Tasks) z podzadaniami.
import * as D from '../dates.js?v=20261222170635';
import { S, saveSettings } from '../store.js?v=20261222170635';
import { h, createFader, glideFrom, linkify, actionSheet, toast, ICON, confetti, onHold, wasHeld } from '../ui.js?v=20261222170635';
import {
  T, listById, childrenOf, topLevel, toggleDone, skipTask, updateTask, bucketOf, sortFlat, listColor, openCount, syncTasks, tasksEnabled, isArchived, isPinned, setPinned, setArchived, projSort, setProjSort, sortProjects, kvGet, headsOf, headId, addHead, setHeads, moveTask, taskCmp, viewSort, sortsFor, setViewSort, setViewOrder, isLate, shownDay,
} from '../tasks.js?v=20261222170635';
import { openTaskEditor, openListSheet, askDeleteProject, askClose, dueLabel, PRIO, PRIO_COLOR } from '../tasksheets.js?v=20261222170635';

export const SMART = [['today', 'Today'], ['upcoming', 'Upcoming'], ['none', 'No date'], ['projects', 'Projects'], ['all', 'All tasks'], ['completed', 'Done']];

export function taskRow(ctx, t, { showList = false, indent = false, parent = null, noDate = false, fold = null } = {}) {
  const today = D.today();
  const late = isLate(t), old = late && t.due < today; // po terminie: „dziś”, na czerwono, z pierwotną datą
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
  if (t.due != null && !noDate) meta.push(h('span', { class: `m due ${late ? 'late' : ''}` }, (old ? `Due today · from ${D.fmtDayShort(t.due, D.ymd(t.due).y !== D.ymd(today).y).replace(/^\S+ /, '')}` : dueLabel(t.due, today)) + (t.time != null ? ' ' + D.fmtTime(t.time) + (t.end != null ? '–' + D.fmtTime(t.end) : '') : '')));
  else if (t.time != null) meta.push(h('span', { class: 'm' }, D.fmtTime(t.time) + (t.end != null ? '–' + D.fmtTime(t.end) : '')));
  if (t.rep) meta.push(h('span', { class: 'm ic', title: 'Repeats', html: ICON.repeat }));
  if (t.p) meta.push(h('span', { class: 'm prio', title: 'Priority: ' + PRIO[t.p][1].toLowerCase(), style: { color: pc }, html: ICON.flag }));
  if (kids.length) meta.push(h('span', { class: 'm' }, `${kids.filter((k) => k.done).length}/${kids.length}`));
  for (const g of t.tags) meta.push(h('span', { class: 'm tag' }, '#' + g));
  if (showList) meta.push(h('span', { class: 'm list' }, h('i', { style: { background: t.color || listColor(t.listId) } }), listById(t.listId)?.title || ''));
  if (parent && showList) meta.push(h('span', { class: 'm' }, '↳ ' + parent.title));
  return h('div', { class: `t-row ${t.done ? 'done' : ''} ${indent ? 'sub' : ''}`, role: 'button', tabindex: '0', dataset: { key: t.key }, onclick: () => openTaskEditor(ctx, { task: t }),
    onkeydown: (e) => { if (e.key === 'Enter') openTaskEditor(ctx, { task: t }); } },
  check, h('div', { class: 't-main' }, h('div', { class: 't-title' }, t.title || '(No title)'), t.notes?.trim() ? h('div', { class: 't-note-l' }, t.notes.trim().replace(/\n\s*\n+/g, '\n')) : null, meta.length ? h('div', { class: 't-meta' }, meta) : null),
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
  const NAV = ['projects', 'today', 'upcoming', 'none', 'all', 'completed'], navAt = (v) => Math.max(0, NAV.indexOf(v));
  const setSel = (v) => {
    const cur = sel(), inP = !!listById(cur), toP = !!listById(v);
    if (v === cur) { scroller.scrollTo({ top: 0, behavior: 'smooth' }); return; }
    const kind = toP ? 'push' : inP && v === 'projects' ? 'pop' : 'side', dir = navAt(v) >= navAt(inP ? 'projects' : cur) ? 1 : -1;
    sound(kind === 'push' ? 'into' : kind === 'pop' ? 'back' : 'chip' + navAt(v));
    const leave = pageTurn(kind, dir);
    S.settings.tasksList = v; saveSettings(); showDone = false; swOpen = null; paint(); scroller.scrollTop = 0; ctx.chrome?.(); leave();
  };
  // przejście między listami: wejście w projekt wsuwa go z prawej (powrót odwrotnie), a zmiana pastylki delikatnie przesuwa listę w jej stronę
  let turn = null;
  function pageTurn(kind, dir) {
    turn?.();
    const old = scroller.cloneNode(false), top = scroller.scrollTop; old.removeAttribute('id'); old.classList.add('t-old'); old.setAttribute('aria-hidden', 'true');
    Object.assign(old.style, { top: `${scroller.offsetTop}px`, height: `${scroller.offsetHeight}px` });
    old.append(...scroller.childNodes); scroller.after(old); old.scrollTop = top;
    return () => {
      const far = 'cubic-bezier(.32, .72, .2, 1)', run = (n, a, b, ms, easing, delay = 0) => n.animate([a, b], { duration: ms, delay, easing, fill: 'both' }); let as = [];
      const x = (v, o = 1) => ({ transform: `translateX(${v})`, opacity: o });
      try {
        if (kind === 'push') { scroller.classList.add('t-over'); as = [run(scroller, x('100%'), x('0'), 480, far), run(old, x('0'), x('-28%', .35), 480, far)]; }
        else if (kind === 'pop') { old.classList.add('t-over'); as = [run(old, x('0'), x('100%'), 480, far), run(scroller, x('-28%', .35), x('0'), 480, far)]; }
        else as = [run(old, x('0'), x(`${-36 * dir}px`, 0), 130, 'ease-in'), run(scroller, x(`${56 * dir}px`, 0), x('0'), 360, far, 70)];
      } catch { /* bez animacji */ }
      const end = () => { if (turn !== end) return; turn = null; clearTimeout(tm); for (const a of as) a.cancel(); old.remove(); scroller.classList.remove('t-over'); };
      const tm = setTimeout(end, kind === 'side' ? 440 : 490); turn = end;
    };
  }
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
    if (on && chips.clientWidth) { // wybrana pastylka zawsze w całości na ekranie
      const a = on.offsetLeft - 16, b = on.offsetLeft + on.offsetWidth + 16 - chips.clientWidth, x = chips.scrollLeft; const to = a < x ? a : b > x ? b : x;
      if (Math.abs(to - x) > 1) requestAnimationFrame(() => chips.scrollTo({ left: to, behavior: 'smooth' }));
    }
  }

  // przesunięcie wiersza projektu: w prawo odsłania po lewej Archive, w lewo po prawej Delete
  let swOpen = null; // { id, dir }: który wiersz jest odsłonięty (przetrwa odświeżenie listy)
  function closeSwipe() { if (!swOpen) return; swOpen = null; for (const r of scroller.querySelectorAll('.p-swipe')) { r._x?.(0); } }
  function setArch(l, on) {
    swOpen = null; setArchived(l.id, on); paint();
    toast(on ? 'Project archived' : 'Restored from archive', { ms: 4000, action: { label: 'Undo', fn: () => { setArchived(l.id, !on); paint(); } } });
  }
  function swipeRow(l, row) {
    const arch = isArchived(l.id);
    const L = h('div', { class: 'sw-acts l' }, h('button', { type: 'button', class: 'sw-b arch', 'data-act': 'archive', tabindex: '-1', onclick: () => setArch(l, !arch) }, h('span', { html: arch ? ICON.refresh : ICON.box }), arch ? 'Restore' : 'Archive'));
    const R = h('div', { class: 'sw-acts r' }, h('button', { type: 'button', class: 'sw-b del', 'data-act': 'delete', tabindex: '-1', onclick: async () => { if (await askDeleteProject(l, { archive: arch ? null : () => setArch(l, true) })) paint(); closeSwipe(); } }, h('span', { html: ICON.trash }), 'Delete'));
    const wOf = (dir) => (dir > 0 ? L : R).offsetWidth || 120; // pastylka rośnie razem z tekstem
    const wrap = h('div', { class: 'p-swipe', 'data-swipe': l.id }, L, R, row);
    const put = (x, anim = true) => { row.style.transition = anim ? '' : 'none'; row.style.transform = x ? `translateX(${x}px)` : ''; for (const [e, on] of [[L, x > 0], [R, x < 0]]) { e.style.transition = on || !anim ? 'none' : 'visibility 0s .5s'; e.style.visibility = on ? 'visible' : ''; } }; // przy zamykaniu przyciski znikają dopiero, gdy wiersz je zasłoni
    wrap._x = put;
    let sx = 0, sy = 0, x0 = 0, x = 0, mode = null, skip = false;
    row.addEventListener('touchstart', (e) => {
      skip = false; if (e.touches.length !== 1) { mode = null; return; }
      if (swOpen && swOpen.id !== l.id) { closeSwipe(); skip = true; }
      sx = e.touches[0].clientX; sy = e.touches[0].clientY; x0 = x = swOpen?.id === l.id ? swOpen.dir * wOf(swOpen.dir) : 0; mode = 'wait';
    }, { passive: true });
    row.addEventListener('touchmove', (e) => {
      if (!mode) return; const dx = e.touches[0].clientX - sx, dy = e.touches[0].clientY - sy;
      if (mode === 'wait') { if (Math.abs(dy) > 8 && Math.abs(dy) > Math.abs(dx)) { mode = null; return; } if (Math.abs(dx) < 8) return; mode = 'swipe'; skip = true; }
      e.preventDefault(); x = x0 + dx; const w = wOf(x), over = Math.abs(x) - w; if (over > 0) x = Math.sign(x) * (w + over * .25); put(x, false);
    }, { passive: false });
    const end = () => {
      if (mode !== 'swipe') { mode = null; return; } mode = null;
      const dir = Math.sign(x), opened = x0 !== 0 && Math.sign(x0) === dir;
      const w = wOf(dir);
      if (Math.abs(x) > w * (opened ? .7 : .35)) { swOpen = { id: l.id, dir }; put(dir * w); } else { swOpen = null; put(0); }
    };
    row.addEventListener('touchend', end); row.addEventListener('touchcancel', end);
    row.addEventListener('click', (e) => { if (skip || swOpen) { e.stopImmediatePropagation(); e.preventDefault(); if (!skip) closeSwipe(); skip = false; } }, { capture: true });
    if (swOpen?.id === l.id) requestAnimationFrame(() => { if (swOpen?.id === l.id) put(swOpen.dir * wOf(swOpen.dir), false); });
    return wrap;
  }
  scroller.addEventListener('scroll', () => { if (swOpen && !document.querySelector('.sheet')) closeSwipe(); }, { passive: true });

  // sortowanie projektów; Manual: wiersz przeciąga się za uchwyt z prawej
  const SORTS = [['az', 'Name A–Z'], ['za', 'Name Z–A'], ['count', 'Most tasks'], ['manual', 'Manual']];
  const shownOrder = () => [...scroller.querySelectorAll('.p-swipe')].map((e) => e.dataset.swipe);
  async function pickSort() {
    closeSwipe(); const cur = projSort();
    const v = await actionSheet({ title: 'Sort projects', actions: SORTS.map(([k, l]) => ({ label: k === cur ? `✓ ${l}` : l, value: k })) });
    if (!v || v === cur) return; sound('sort');
    // pierwszy raz ręcznie: startujemy od kolejności, którą widać teraz
    setProjSort(v, v === 'manual' && !S.settings.taskMeta?.order?.length ? shownOrder() : null); paint(); scroller.scrollTop = 0;
    if (v === 'manual') toast('Drag the handle to reorder', { ms: 3000 });
  }
  const sorter = createSorter(scroller);
  function dragHandle() {
    const g = h('span', { class: 'p-grip', 'aria-label': 'Drag to reorder', html: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M5 8.5h14M5 12h14M5 15.5h14"/></svg>' });
    g.addEventListener('click', (e) => { e.stopPropagation(); e.preventDefault(); });
    g.addEventListener('touchstart', (e) => e.stopPropagation(), { passive: true }); // uchwyt nie uruchamia przesuwania w bok
    let pid = null;
    g.addEventListener('pointerdown', (e) => {
      if (sorter.active || (e.pointerType === 'mouse' && e.button)) return; closeSwipe();
      const wrap = g.closest('.p-swipe'), els = [...wrap.parentElement.querySelectorAll('.p-swipe')];
      pid = e.pointerId; try { g.setPointerCapture(pid); } catch { /* */ }
      sorter.start({ el: wrap, els, y: e.clientY, done: (from, to) => {
        if (from !== to) {
          const sec = els.map((x) => x.dataset.swipe), [id] = sec.splice(from, 1); sec.splice(to, 0, id);
          // podmieniamy kolejność tylko w tej sekcji; projekty spoza ekranu (np. zwinięte archiwum) zostają na swoich miejscach
          const all = sortProjects(T.lists).map((l) => l.id), set = new Set(sec); let i = 0;
          setProjSort('manual', all.map((x) => (set.has(x) ? sec[i++] : x)));
        }
        paint();
      } });
    });
    g.addEventListener('pointermove', (e) => { if (e.pointerId === pid) sorter.move(e.clientY); });
    const end = (ok) => (e) => { if (e.pointerId !== pid) return; pid = null; sorter.end(ok); };
    g.addEventListener('pointerup', end(true)); g.addEventListener('pointercancel', end(false));
    return g;
  }

  // ---- sortowanie zadań na liście, nagłówki w projekcie (jak w Things 3) ----
  const SORT_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M8 5v14M4.5 15.5L8 19l3.5-3.5M16 19V5M12.5 8.5L16 5l3.5 3.5"/></svg>';
  const sortName = (v, k) => ({ date: v === 'none' ? 'Priority' : v === 'completed' ? 'Date done' : 'Due date', project: 'Project', az: 'Name A–Z', za: 'Name Z–A', sub: 'Most subtasks', manual: 'Manual' })[k];
  function sortTasksBtn(v) {
    return h('button', { type: 'button', class: 'p-sort', id: 't-tsort', onclick: async () => {
      const cur = viewSort(v), k = await actionSheet({ title: 'Sort tasks', actions: sortsFor(v).map((x) => ({ label: x === cur ? `✓ ${sortName(v, x)}` : sortName(v, x), value: x })) });
      if (!k || k === cur) return; sound('sort');
      if (k === 'manual' && !listById(v) && !kvGet('v:' + v).order?.length) setViewOrder(v, [...scroller.querySelectorAll('.t-fam')].map((x) => x.dataset.fam)); else setViewSort(v, k);
      paint(); if (k === 'manual') toast('Hold a task to move it', { ms: 3000 });
    } }, h('span', { class: 'p-sort-i', html: SORT_ICON }), sortName(v, viewSort(v)));
  }
  const bar = (v, left) => h('div', { class: 't-bar' }, left || h('span'), sortTasksBtn(v));
  // przytrzymanie zadania w trybie Manual na liście z różnych projektów (w obrębie jednej grupy)
  function holdInView(v, wrap) {
    sorter.hold(wrap, (y) => {
      const els = [...wrap.parentElement.querySelectorAll(':scope > .t-fam')];
      return sorter.start({ el: wrap, els, y, done: (from, to) => {
        if (from !== to) {
          const sec = els.map((x) => x.dataset.fam), [k] = sec.splice(from, 1); sec.splice(to, 0, k);
          const all = [...scroller.querySelectorAll('.t-fam')].map((x) => x.dataset.fam), set = new Set(sec); let i = 0;
          setViewOrder(v, all.map((x) => (set.has(x) ? sec[i++] : x)));
        }
        paint();
      } });
    }, { skip: '.t-check, .t-fold' });
  }
  // wiersz listy zbiorczej; w Manual da się go przenieść
  const viewRow = (v, t, opts, kids = []) => { const w = h('div', { class: 't-fam', 'data-fam': t.key }); family(w, t, kids, opts); if (viewSort(v) === 'manual' && !t.done) holdInView(v, w); return w; };
  const byProject = (v, items, mk) => sortProjects(T.lists).map((l) => { const its = items.filter((t) => t.listId === l.id); return its.length ? h('section', { class: 't-sec' }, h('button', { type: 'button', class: 'th-head proj', onclick: () => setSel(l.id) }, h('i', { style: { background: listColor(l.id) } }), h('span', { class: 'th-t' }, l.title), h('span', { class: 'th-c' }, '›')), its.map(mk)) : null; }).filter(Boolean);

  async function headMenu(l, hd) {
    const v = await actionSheet({ title: hd.t, actions: [{ label: 'Add task', value: 'add' }, { label: 'Rename', value: 'ren' }, { label: 'Delete heading', value: 'del', style: 'destructive' }] });
    if (v === 'add') openTaskEditor(ctx, { listId: l.id, preset: { head: hd.id } });
    if (v === 'ren') { const t = await askText({ title: 'Rename heading', label: 'Heading', value: hd.t, max: 80 }); if (t) { setHeads(l.id, headsOf(l.id).map((x) => (x.id === hd.id ? { ...x, t } : x))); paint(); } }
    if (v === 'del') { const was = headsOf(l.id); setHeads(l.id, was.filter((x) => x.id !== hd.id)); paint(); toast('Heading deleted, tasks kept', { ms: 5000, action: { label: 'Undo', fn: () => { setHeads(l.id, was); paint(); } } }); }
  }
  function projectBody(l, openTops) {
    const heads = headsOf(l.id), manual = viewSort(l.id) === 'manual', cmp = taskCmp(l.id);
    const box = h('div', { class: 't-heads' });
    const mk = (t) => {
      const w = h('div', { class: 't-fam', 'data-fam': t.key }); family(w, t, childrenOf(t)); if (!manual || t.done) return w;
      sorter.hold(w, (y) => {
        const els = [...box.querySelectorAll('.t-fam, .th-head')];
        return sorter.start({ el: w, els, y, done: (from, to) => {
          if (from !== to) {
            const o = els.filter((x) => x !== w); o.splice(to, 0, w);
            let k = to - 1; while (k >= 0 && !o[k].dataset.head) k--;
            const head = k >= 0 ? o[k].dataset.head : null, get = (x) => (x?.dataset.fam ? T.tasks.find((q) => q.key === x.dataset.fam) : null);
            const cur = get(w), after = get(o[to - 1]), before = get(o[to + 1]);
            if (cur) { if (after || before) moveTask(cur, { after, before }); if (headId(cur) !== head) updateTask(cur, { head }); }
          }
          paint();
        } });
      }, { skip: '.t-check, .t-fold' });
      return w;
    };
    const part = (id) => openTops.filter((t) => headId(t) === id).sort((a, b) => (a.done - b.done) || cmp(a, b)).map(mk);
    box.append(h('section', { class: 't-sec' }, part(null)));
    for (const hd of heads) {
      const row = h('div', { class: 'th-head', role: 'button', tabindex: '0', 'data-head': hd.id, onclick: () => headMenu(l, hd), onkeydown: (e) => { if (e.key === 'Enter') headMenu(l, hd); } }, h('span', { class: 'th-t' }, hd.t), h('span', { class: 'th-m', 'aria-hidden': 'true' }, '•••'));
      const sec = h('section', { class: 't-sec th-sec', 'data-sec': hd.id }, row, part(hd.id));
      sorter.hold(row, (y) => { // nagłówek przenosi się razem ze swoimi zadaniami
        const els = [...box.querySelectorAll('.th-sec')];
        return sorter.start({ el: sec, els, y, done: (from, to) => { if (from !== to) { const a = [...headsOf(l.id)], [x] = a.splice(from, 1); a.splice(to, 0, x); setHeads(l.id, a); } paint(); } });
      });
      box.append(sec);
    }
    return box;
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
    const toggle = () => { sound(open ? 'fold' : 'unfold'); if (open) unfolded.delete(k); else unfolded.add(k); try { localStorage.setItem('kal.unfolded', JSON.stringify([...unfolded].slice(-300))); } catch { /* bez zapisu */ } paint(); };
    box.append(taskRow(ctx, t, { ...opts, fold: kids.length ? { open, toggle } : null }));
    if (open) for (const c of kids) box.append(taskRow(ctx, c, { indent: true }));
  }

  const fade = createFader();
  function paint() {
    const els = () => scroller.querySelectorAll('.t-row, .p-swipe, .th-head, .p-desc'), glide = sel() === painted && !sorter.active && performance.now() - sorter.ended > 150 ? glideFrom(els(), idOf) : null; // po ułożeniu palcem wiersze są już na miejscu
    paintNow(); painted = sel(); glide?.(els());
    fade(els(), idOf, sel());
  }
  let painted = null;
  const idOf = (e) => (e.dataset.key ? [e.dataset.key, 't|' + e.querySelector('.t-title')?.textContent] : [`${e.className.split(' ')[0]}|${e.dataset.swipe || e.dataset.head || e.textContent}`, e.classList.contains('p-swipe') ? 'p|' + e.querySelector('.p-name')?.textContent : '']);
  function paintNow() {
    if (sorter.active) return; // w trakcie przeciągania lista stoi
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
      const cmp = taskCmp(cur), items = live().filter((t) => t.due != null && (t.done ? shownDay(t) === t0 : t.due <= t0)).sort((a, b) => (a.done - b.done) || cmp(a, b));
      const parents = new Map(T.tasks.map((t) => [t.listId + t.id, t]));
      const opts = { showList: true };
      const late = items.filter((t) => !t.done && t.due < t0), td = items.filter((t) => t.done || t.due === t0);
      const nOpen = (a) => a.filter((t) => !t.done).length;
      const mk = (a) => a.map((t) => viewRow(cur, t, { ...opts, parent: t.parent ? parents.get(t.listId + t.parent) : null }));
      if (items.length) scroller.append(bar(cur));
      if (late.length) scroller.append(h('section', { class: 't-sec' }, h('div', { class: 'ag-day sticky t-sechead late' }, 'Overdue', h('span', {}, String(late.length))), mk(late)));
      if (td.length) scroller.append(h('section', { class: 't-sec' }, h('div', { class: 'ag-day sticky t-sechead' }, 'Today', h('span', {}, String(nOpen(td)))), mk(td)));
      if (!items.length) scroller.append(h('div', { class: 'empty big', id: 't-empty' }, 'Nothing for today.'));
    } else if (cur === 'all') {
      // wszystko do zrobienia ze wszystkich projektów na jednej liście: najpierw z terminem, potem bez; podzadania pod swoim zadaniem
      const items = open(), ids = new Map(items.map((t) => [t.listId + t.id, t]));
      const all = new Map(T.tasks.map((t) => [t.listId + t.id, t]));
      const kids = new Map(); const tops = [];
      for (const t of items) { const k = t.parent && t.listId + t.parent; if (k && ids.has(k)) kids.set(k, [...(kids.get(k) || []), t]); else tops.push(t); }
      if (items.length) scroller.append(bar(cur));
      const cmp = taskCmp(cur), byP = viewSort(cur) === 'project';
      const mk = (t) => viewRow(cur, t, { showList: !byP, parent: t.parent ? all.get(t.listId + t.parent) : null }, (kids.get(t.listId + t.id) || []).sort(sortFlat));
      tops.sort(cmp);
      if (byP) scroller.append(...byProject(cur, tops, mk)); else if (items.length) scroller.append(h('section', { class: 't-sec' }, tops.map(mk)));
      if (!items.length) scroller.append(h('div', { class: 'empty big', id: 't-empty' }, 'All done.'));
    } else if (cur === 'upcoming') {
      const cmp = taskCmp(cur), items = open().filter((t) => t.due != null && t.due > t0).sort((a, b) => (a.due - b.due) || cmp(a, b));
      if (items.length) scroller.append(bar(cur));
      let last = null, sec = null;
      for (const t of items) {
        if (t.due !== last) { last = t.due; sec = h('section', { class: 't-sec' }, h('div', { class: 'ag-day sticky t-sechead' }, h('div', { class: 'one-ln' }, h('b', {}, D.relDayLabel(t.due) ? D.relDayLabel(t.due) + ', ' : ''), D.fmtDayShort(t.due, true)))); scroller.append(sec); }
        sec.append(viewRow(cur, t, { showList: true, noDate: true })); // data jest w nagłówku dnia
      }
      if (!items.length) scroller.append(h('div', { class: 'empty big', id: 't-empty' }, 'No tasks with a future due date.'));
    } else if (cur === 'none') {
      const items = open().filter((t) => t.due == null).sort(taskCmp(cur)), byP = viewSort(cur) === 'project', mk = (t) => viewRow(cur, t, { showList: !byP });
      if (items.length) scroller.append(bar(cur), ...(byP ? byProject(cur, items, mk) : [h('section', { class: 't-sec' }, items.map(mk))]));
      else scroller.append(h('div', { class: 'empty big', id: 't-empty' }, 'Everything has a due date.'));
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
      const vs = viewSort(cur), dd = (t) => { const ms = t.completed || t.updated || 0; return ms ? D.dayOf(ms) : 0; };
      if (vs !== 'date') { const cmp = taskCmp(cur); items.sort((a, b) => (dd(b) - dd(a)) || cmp(a, b)); }
      if (items.length) scroller.append(bar(cur));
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
      const desc = kvGet('p:' + l.id).desc;
      if (desc) scroller.append(h('div', { class: 'p-desc', role: 'button', tabindex: '0', onclick: (e) => { if (!e.target.closest('a')) openListSheet(ctx, l, () => paint()); } }, linkify(desc)));
      scroller.append(h('div', { class: 'p-actions' },
        arch ? null : h('button', { class: 'pill-btn', id: 't-pin', onclick: () => { setPinned(l.id, !pin); toast(pin ? 'Unpinned' : 'Pinned'); paint(); } }, pin ? 'Unpin' : 'Pin'),
        h('button', { class: 'pill-btn', id: 't-archive', onclick: () => { setArchived(l.id, !arch); toast(arch ? 'Restored from archive' : 'Moved to archive'); if (!arch) setSel('projects'); else paint(); } }, arch ? 'Restore' : 'Archive'),
        h('button', { class: 'pill-btn', id: 't-list-edit', onclick: () => openListSheet(ctx, l, () => paint()) }, 'Edit')));
      scroller.append(bar(cur, h('button', { type: 'button', class: 'p-sort th-add', id: 't-addhead', onclick: async () => { const t = await askText({ title: 'New heading', label: 'Heading', ok: 'Add', max: 80 }); if (t) { addHead(l.id, t); paint(); } } }, h('span', { class: 'p-sort-i', html: ICON.plus }), 'Heading')));
      const tops = topLevel(l.id);
      const recent = Date.now() - 86400000;
      const keepDone = (t) => t.done && ((t.completed || 0) > recent || t.due === t0); // zrobione w ostatniej dobie zostają na liście
      const openTops = tops.filter((t) => !t.done || keepDone(t)).sort((a, b) => a.done - b.done), doneTops = tops.filter((t) => t.done && !keepDone(t));
      if (openTops.length || headsOf(l.id).length) scroller.append(projectBody(l, openTops)); else scroller.append(h('div', { class: 'empty big', id: 't-empty' }, tops.length ? 'All done.' : 'This project is empty. Tap + to add a task.'));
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
