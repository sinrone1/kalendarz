import { grouped, multi, accounts } from './accounts.js?v=20261226170335';
import { taskToEvent } from './convert.js?v=20261226170335';
import { sound } from './sound.js?v=20261226170335';
// Arkusze zadań: edytor zadania (z podzadaniami), szybkie dodawanie, edycja projektu.
import * as D from './dates.js?v=20261226170335';
import { h, sheet, actionSheet, toast, ICON, growTitle, notesField, splitEmoji, withEmoji, emojiButton, gradientPicker, confetti, onHold, wasHeld } from './ui.js?v=20261226170335';
import { timeBtn } from './timepick.js?v=20261226170335';
import { S, saveSettings } from './store.js?v=20261226170335';
import { ruleToState, composeRule, repeatRows } from './repeat.js?v=20261226170335';
import { describeRule } from './rrule.js?v=20261226170335';
import {
  T, listById, taskById, childrenOf, topLevel, createTask, updateTask, deleteTask, toggleDone, changeList, setParent, createList, renameList, deleteList,
  setListInCalendar, setListColor, PALETTE, cleanTag, parseTaskText, listColor, UNDO_MS, openCount, isArchived, activeLists, headsOf, headId, kvGet, kvSet,
} from './tasks.js?v=20261226170335';

export function swatches(current, onPick, { allowDefault = true, idp = 'sw' } = {}) {
  const box = h('div', { class: 'swatches', id: idp });
  const paint = (cur) => box.replaceChildren(
    ...(allowDefault ? [h('button', { type: 'button', class: `swatch def ${!cur ? 'on' : ''}`, 'data-color': '', 'aria-label': 'Default project color', onclick: () => { onPick(null); paint(null); } }, 'A')] : []),
    ...PALETTE.map((c) => h('button', { type: 'button', class: `swatch ${cur === c ? 'on' : ''}`, 'data-color': c, 'aria-label': 'Color ' + c, 'aria-pressed': String(cur === c), style: { background: c }, onclick: () => { onPick(c); paint(c); }, ...(cur === c ? { html: ICON.check } : {}) })));
  paint(current); return box;
}
const SR = typeof window !== 'undefined' && (window.SpeechRecognition || window.webkitSpeechRecognition);
export const PRIO = [['0', 'None'], ['1', 'Low'], ['2', 'Medium'], ['3', 'High']];
export const PRIO_COLOR = { 1: 'var(--p1)', 2: '#ff9f0a', 3: '#ff453a' };
const sw = (checked, onChange, id) => h('label', { class: 'switch' }, h('input', { type: 'checkbox', checked, id, onchange: (e) => onChange(e.target.checked) }), h('i'));
const parseTags = (s) => [...new Set(String(s || '').split(/[\s,]+/).map(cleanTag).filter(Boolean))];

export function dueLabel(day, today = D.today()) {
  if (day == null) return '';
  if (day === today) return 'Today';
  if (day === today + 1) return 'Tomorrow';
  if (day === today - 1) return 'Yesterday';
  return D.fmtDayShort(day, D.ymd(day).y !== D.ymd(today).y);
}

// ---- „Won't do” -------------------------------------------------------------------------------------------------------------
// menu po przytrzymaniu kółka (jak w Things): dopiero wybór coś zmienia; zwraca 'done' | 'skip' | null
export function askClose(title, { withDone = true } = {}) {
  return actionSheet({
    title: title || 'Task',
    message: "Won't do closes this task without completing it. It stays in the Done list with a ✕, and you can restore it anytime.",
    actions: [...(withDone ? [{ label: 'Mark as done', value: 'done' }] : []), { label: "Won't do this task", value: 'skip' }],
  });
}

// ---- edytor zadania --------------------------------------------------------------------------------------------------------
export function openTaskEditor(ctx, { task = null, listId = null, parentId = null, preset = null, heading = null, hint = null, onAdded = null, subs = null } = {}) { // subs: podzadania kopiowane razem z duplikatem
  if (!T.lists.length) { toast('No projects. Sync tasks or add a project.', { kind: 'error' }); return null; }
  const isNew = !task;
  const sel = S.settings.tasksList;
  const dr = task
    ? { title: task.title, notes: task.notes, listId: task.listId, parentId: task.parent, due: task.due, time: task.time, end: task.end ?? null, color: task.color ?? null, grad: task.grad ?? null, p: task.p, tags: [...task.tags], rep: task.rep, head: headId(task), done: task.done, skip: task.skip }
    : { title: '', notes: '', listId: listId || (listById(sel) ? sel : (activeLists()[0] || T.lists[0]).id), parentId, due: sel === 'today' && !preset ? D.today() : null, time: null, end: null, color: null, grad: null, p: 0, tags: [], rep: null, head: null, done: false, ...(preset || {}) };
  if (!listById(dr.listId)) dr.listId = T.lists[0].id;
  const err = h('div', { class: 'form-err', role: 'alert' });
  const hasKids = !isNew && childrenOf(task).length > 0;

  const sp0 = splitEmoji(dr.title); dr.title = sp0.rest; const emo = emojiButton(sp0.emoji);
  const title = growTitle({ class: 'f-title', id: 'tf-title', placeholder: 'Task title', autocomplete: 'off', enterkeyhint: 'done', oninput: (e) => { dr.title = e.target.value; } }, dr.title);
  const check = h('button', { type: 'button', class: `t-check big ${dr.done ? 'on' : ''} ${dr.skip ? 'skip' : ''}`, id: 'tf-done', 'aria-label': 'Done', 'aria-pressed': String(dr.done), onclick: (e) => { if (wasHeld(check)) return; dr.done = !dr.done; dr.skip = false; check.classList.remove('skip'); if (dr.done) confetti(e.currentTarget); check.classList.toggle('on', dr.done); check.setAttribute('aria-pressed', String(dr.done)); check.innerHTML = dr.done ? ICON.check : '';
    // istniejące zadanie: ptaszek od razu zapisuje (razem z innymi zmianami) i zamyka okno, bez Save
    if (!isNew) setTimeout(() => save(dr.done ? 'Done' : 'Task restored'), 420); } });
  check.innerHTML = dr.skip ? ICON.close : dr.done ? ICON.check : '';
  // „Won't do”: przycisk na dole albo przytrzymanie kółka; tak jak ptaszek zapisuje i zamyka od razu
  const dontDo = async (withDone) => {
    if (dr.skip) return;
    const v = await askClose(withEmoji(emo.get(), dr.title.trim()), { withDone: withDone === true && !dr.done });
    if (v === 'done') { delete check.dataset.held; check.click(); return; }
    if (v !== 'skip') return;
    dr.done = true; dr.skip = true; check.classList.add('on', 'skip'); check.innerHTML = ICON.close; sound('undo'); setTimeout(() => save("Marked as Won't do"), 420); };
  if (!isNew) onHold(check, () => dontDo(true));
  const notes = notesField({ id: 'tf-notes', placeholder: 'Notes', rows: 3 }, dr.notes, (v) => { dr.notes = v; });

  const projCard = h('div', { class: 'card' });
  function renderProj() {
    projCard.replaceChildren();
    const dot = h('i', { class: 'dot sm', style: { background: listColor(dr.listId) } });
    const listSel = h('select', { id: 'tf-list', onchange: (e) => { dr.listId = e.target.value; dr.parentId = null; dr.head = null; renderProj(); } },
      grouped(h, T.lists.filter((l) => !isArchived(l.id) || l.id === dr.listId), (l) => l.id, (l) => h('option', { value: l.id, selected: l.id === dr.listId }, l.title)));
    projCard.append(h('div', { class: 'row' }, h('label', { for: 'tf-list' }, 'Project'), h('div', { class: 'inl' }, dot, listSel)));
    if (headsOf(dr.listId).length && !dr.parentId) projCard.append(h('div', { class: 'row' }, h('label', { for: 'tf-head' }, 'Heading'),
      h('select', { id: 'tf-head', onchange: (e) => { dr.head = e.target.value || null; } }, h('option', { value: '' }, 'None'), headsOf(dr.listId).map((x) => h('option', { value: x.id, selected: x.id === dr.head }, x.t)))));
    if (!(task && !task.parent && hasKids) && !(task && dr.listId !== task.listId)) {
      const cands = topLevel(dr.listId).filter((x) => x !== task && !x.done);
      if (cands.length || dr.parentId) {
        projCard.append(h('div', { class: 'row' }, h('label', { for: 'tf-parent' }, 'Subtask of'),
          h('select', { id: 'tf-parent', onchange: (e) => { dr.parentId = e.target.value || null; if (dr.parentId) dr.head = null; renderProj(); } },
            h('option', { value: '' }, 'None (top-level task)'), cands.map((x) => h('option', { value: x.id, selected: x.id === dr.parentId }, x.title || '(No title)')))));
      }
    }
  }
  let rs = ruleToState(dr.rep, dr.due ?? D.today());
  const dueCard = h('div', { class: 'card' });
  function renderDue() {
    dueCard.replaceChildren();
    dueCard.append(h('div', { class: 'row' }, h('label', { for: 'tf-hasdue' }, 'Due date'), sw(dr.due != null, (v) => { dr.due = v ? (dr.due ?? D.today()) : null; if (!v) { dr.time = null; dr.end = null; dr.rep = null; rs = ruleToState(null, D.today()); } renderDue(); }, 'tf-hasdue')));
    if (dr.due != null) {
      dueCard.append(h('div', { class: 'row' }, h('label', { for: 'tf-due' }, 'Date'), h('input', { type: 'date', id: 'tf-due', value: D.isoDate(dr.due), onchange: (e) => { if (e.target.value) { dr.due = D.dayFromIso(e.target.value); renderDue(); } } })));
      dueCard.append(h('div', { class: 'row quick' }, [['Today', 0], ['Tomorrow', 1], ['In a week', 7]].map(([l, n]) => h('button', { type: 'button', class: 'pill-btn', 'data-add': n, onclick: () => { dr.due = D.today() + n; renderDue(); } }, l))));
      dueCard.append(h('div', { class: 'row' }, h('label', { for: 'tf-time' }, 'Time'), h('div', { class: 'inl' },
        timeBtn({ id: 'tf-time', minutes: dr.time, placeholder: 'Set time', title: 'Time', clearable: true,
          initial: () => Math.min(23, Math.floor(D.nowMin() / 60) + 1) * 60,
          onPick: (m) => { const old = dr.time; dr.time = m; if (dr.end != null) { dr.end = m == null ? null : Math.min(1435, m + (dr.end - (old ?? m))); if (dr.end <= dr.time) dr.end = null; } renderDue(); } }))));
      // standardowo zadanie nie ma długości; po wybraniu Duration pojawia się dokładna godzina końca
      if (dr.time != null) {
        const cur = dr.end != null ? dr.end - dr.time : 0, DUR = [0, 15, 30, 45, 60, 90, 120, 180, 240];
        const lbl = (m) => (!m ? 'None' : m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`);
        dueCard.append(h('div', { class: 'row' }, h('label', { for: 'tf-dur' }, 'Duration'), h('select', { id: 'tf-dur', onchange: (e) => { const m = +e.target.value; dr.end = m ? Math.min(1440, dr.time + m) : null; renderDue(); } },
          (DUR.includes(cur) ? DUR : [...DUR, cur].sort((a, b) => a - b)).map((m) => h('option', { value: String(m), selected: m === cur }, lbl(m))))));
      }
      if (dr.time != null && dr.end != null) dueCard.append(h('div', { class: 'row' }, h('label', { for: 'tf-end' }, 'End time'), h('div', { class: 'inl' },
        timeBtn({ id: 'tf-end', minutes: dr.end, placeholder: 'Add end', title: 'End time', clearable: true,
          initial: () => Math.min(1435, dr.time + 60),
          onPick: (m) => { if (m != null && m <= dr.time) { toast('End must be after start', { kind: 'error' }); return false; } dr.end = m; renderDue(); } }))));
      dr.rep = composeRule(rs, dr.due, true); // zmiana daty przestawia też np. „drugi wtorek”
      repeatRows(dueCard, rs, { idp: 'tf', day: dr.due, changed: () => { dr.rep = composeRule(rs, dr.due, true); }, redraw: renderDue });
      dueCard.append(h('div', { class: 'row sub' }, h('span', { class: 'muted' }, 'Google Tasks stores only the date. Time and repeat work in this app and are saved in the task notes.')));
    }
  }
  const prio = h('div', { class: 'seg full', id: 'tf-prio' }, PRIO.map(([v, l]) => h('button', { type: 'button', 'data-p': v, class: String(dr.p) === v ? 'on' : '', onclick: (e) => { dr.p = +v; for (const b of prio.children) b.classList.toggle('on', b === e.currentTarget); } }, l)));
  const colorPick = swatches(dr.color, (c) => { dr.color = c; }, { idp: 'tf-color' });
  const tags = h('input', { type: 'text', id: 'tf-tags', placeholder: 'e.g. home work', value: dr.tags.map((x) => '#' + x).join(' '), autocomplete: 'off', autocapitalize: 'none' });

  // podzadania
  const subCard = h('div', { class: 'card', id: 'tf-subs' });
  function renderSubs() {
    subCard.replaceChildren();
    if (isNew && subs?.length) {
      subCard.append(h('div', { class: 'row sub-h' }, h('label', {}, 'Subtasks')));
      for (const k of subs) subCard.append(h('div', { class: 'row subtask' }, h('span', { class: 'sub-title', style: { flex: '1' } }, k.title || '(No title)'),
        h('button', { type: 'button', class: 'icon-x', 'aria-label': 'Do not copy this subtask', onclick: () => { subs = subs.filter((x) => x !== k); renderSubs(); }, html: ICON.close })));
      return;
    }
    if (isNew || task.parent) return;
    subCard.append(h('div', { class: 'row sub-h' }, h('label', {}, 'Subtasks')));
    for (const k of childrenOf(task)) {
      subCard.append(h('div', { class: `row subtask ${k.done ? 'done' : ''}`, dataset: { key: k.key } },
        h('button', { type: 'button', class: `t-check ${k.done ? 'on' : ''} ${k.skip ? 'skip' : ''}`, 'aria-label': 'Done', onclick: (e) => { if (!k.done) confetti(e.currentTarget); toggleDone(k); renderSubs(); }, html: k.skip ? ICON.close : k.done ? ICON.check : '' }),
        h('button', { type: 'button', class: 'sub-title', onclick: () => openTaskEditor(ctx, { task: k }) }, k.title || '(No title)')));
    }
    const add = h('input', { type: 'text', id: 'tf-newsub', placeholder: 'Add subtask', autocomplete: 'off', enterkeyhint: 'done', onkeydown: (e) => {
      if (e.key !== 'Enter') return; e.preventDefault();
      const v = add.value.trim(); if (!v) return;
      try { createTask({ listId: task.listId, parent: task.id, title: v }); } catch (er) { toast(er.message, { kind: 'error' }); return; }
      renderSubs(); setTimeout(() => subCard.querySelector('#tf-newsub')?.focus(), 30);
    } });
    subCard.append(h('div', { class: 'row' }, h('span', { class: 'ic', html: ICON.plus }), add));
  }

  const body = h('div', { class: 'editor task-editor' },
    hint ? h('div', { class: 'conv-hint' }, hint) : null,
    h('div', { class: 'card' }, h('div', { class: 'row tl' }, check, emo.el, title)),
    h('div', { class: 'card' }, notes),
    projCard, dueCard,
    h('div', { class: 'card' }, h('div', { class: 'row col-row' }, h('label', {}, 'Priority'), prio), h('div', { class: 'row' }, h('label', { for: 'tf-tags' }, 'Tags'), tags), h('div', { class: 'row col-row' }, h('label', {}, 'Color'), colorPick)),
    gradientPicker(dr.color && dr.grad ? `${dr.color.slice(1)}-${dr.grad}` : null, (g) => { if (g) { const [a, b, d] = g.split('-'); dr.color = '#' + a; dr.grad = `${b}-${d}`; } else dr.grad = null; }, 'tf-grad'),
    subCard, err,
    !isNew ? h('button', { class: 'btn wide', id: 'tf-dup', onclick: duplicate }, h('span', { html: ICON.copy }), 'Duplicate') : null,
    !isNew ? h('button', { class: 'btn wide', id: 'tf-toevent', onclick: () => { s.close('next'); setTimeout(() => taskToEvent(ctx, task, { ...dr, title: withEmoji(emo.get(), dr.title.trim()), tags: parseTags(tags.value) }), 240); } }, h('span', { html: ICON.cals }), 'Convert to event') : null,
    !isNew && !dr.skip ? h('button', { class: 'btn wide', id: 'tf-skip', onclick: () => dontDo(false) }, h('span', { html: ICON.close }), "Won't do") : null,
    !isNew ? h('button', { class: 'btn danger wide', id: 'tf-del', onclick: () => { const undo = deleteTask(task); s.close(); toast('Task deleted', { action: { label: 'Undo', fn: () => undo() }, ms: UNDO_MS }); } }, h('span', { html: ICON.trash }), 'Delete task') : null);

  // kopia otwiera się jako nowe zadanie (niezrobione), więc przed dodaniem można zmienić datę albo tytuł
  function duplicate() {
    const kids = task.parent ? [] : childrenOf(task).map((k) => ({ title: k.title, notes: k.notes, due: k.due, time: k.time, end: k.end, color: k.color, grad: k.grad, p: k.p, tags: [...k.tags], rep: k.rep }));
    const copy = { ...dr, title: withEmoji(emo.get(), dr.title.trim()), tags: parseTags(tags.value), done: false, skip: false };
    s.close('next'); setTimeout(() => openTaskEditor(ctx, { heading: 'Duplicate task', listId: copy.listId, parentId: copy.parentId, preset: copy, subs: kids }), 240);
  }
  function save(msg) {
    err.textContent = '';
    const t = withEmoji(emo.get(), dr.title.trim());
    if (!t) { err.textContent = 'Enter a task title.'; title.focus(); return; }
    const tg = parseTags(tags.value);
    const time = dr.due != null ? dr.time : null, end = time != null ? dr.end : null, rep = dr.due != null ? dr.rep : null;
    let made = null;
    try {
      if (isNew) {
        made = createTask({ listId: dr.listId, title: t, notes: dr.notes, due: dr.due, time, end, color: dr.color, grad: dr.grad, p: dr.p, tags: tg, rep, head: dr.head, parent: dr.parentId, done: dr.done });
        if (subs && !made.parent) for (const k of subs) createTask({ ...k, listId: made.listId, parent: made.id });
      } else {
        updateTask(task, { title: t, notes: dr.notes, due: dr.due, time, end, color: dr.color, grad: dr.grad, p: dr.p, tags: tg, rep, head: dr.head, done: dr.done, skip: !!dr.skip });
        if (dr.listId !== task.listId) { if (!task.parent) { const nt = changeList(task, dr.listId); if (dr.head) updateTask(nt, { head: dr.head }); } }
        else if ((dr.parentId || null) !== (task.parent || null)) setParent(task, dr.parentId);
      }
    } catch (e) { err.textContent = e.message; return; }
    s.close();
    if (made && onAdded) { onAdded(made); return; }
    toast(typeof msg === 'string' ? msg : isNew ? `Task added: ${t}` : 'Task saved');
  }
  const s = sheet({ whoosh: true, title: heading || (isNew ? 'New task' : 'Task'), body, tall: true, modal: true, cls: 'editor-sheet', left: { label: 'Cancel', onClick: (a) => a.close(), attrs: { id: 'tf-cancel' } }, right: { label: isNew ? 'Add' : 'Save', onClick: save, attrs: { id: 'tf-save' } } });
  renderProj(); renderDue(); renderSubs();
  if (isNew && !onAdded && !subs) setTimeout(() => title.focus(), 320);
  return s;
}

// ---- szybkie dodawanie -------------------------------------------------------------------------------------------------------
export function openTaskQuickAdd(ctx, { listId = null, text = '' } = {}) {
  if (!T.lists.length) { toast('No projects. Sync tasks or add a project.', { kind: 'error' }); return null; }
  const sel = S.settings.tasksList;
  let listChoice = listId || (listById(sel) ? sel : (activeLists()[0] || T.lists[0]).id);
  let listening = null, parsed = null, prioChoice = null;
  const now = () => ({ day: D.today(), min: D.nowMin() });
  const input = h('input', { type: 'text', id: 'tq-input', class: 'qa-input', placeholder: 'e.g. Buy milk tomorrow at 6pm !2 #home', value: text, autocomplete: 'off', autocapitalize: 'sentences', enterkeyhint: 'done', 'aria-label': 'New task' });
  const preview = h('div', { class: 'qa-preview', id: 'tq-preview' });
  const listSel = h('select', { id: 'tq-list', 'aria-label': 'Project', onchange: (e) => { listChoice = e.target.value; update(); } }, grouped(h, T.lists.filter((l) => !isArchived(l.id) || l.id === listChoice), (l) => l.id, (l) => h('option', { value: l.id, selected: l.id === listChoice }, l.title)));
  function eff() { // przy widoku „Dziś” zadanie bez daty dostaje dzisiejszy termin
    const p = parseTaskText(input.value, now());
    if (p.due == null && sel === 'today') p.due = D.today();
    if (prioChoice != null) p.p = prioChoice;
    return p;
  }
  const prioSeg = h('div', { class: 'seg full', id: 'tq-prio' }, PRIO.map(([v, l]) => h('button', { type: 'button', 'data-p': v, onclick: () => { prioChoice = +v; update(); } }, l)));
  function update() {
    parsed = eff();
    for (const b of prioSeg.children) b.classList.toggle('on', +b.dataset.p === (parsed.p || 0));
    preview.replaceChildren(...[
      h('div', { class: 'qp-title' }, h('i', { class: 'dot', style: { background: listColor(listChoice) } }), parsed.title || h('span', { class: 'muted' }, 'Title')),
      h('div', { class: 'qp-line', id: 'tq-when' }, h('span', { html: ICON.day }), parsed.due != null ? `${D.fmtDayLong(parsed.due)}${parsed.time != null ? ', ' + D.fmtTime(parsed.time) + (parsed.end != null ? '–' + D.fmtTime(parsed.end) : '') : ''}` : 'No due date'),
      parsed.rep ? h('div', { class: 'qp-line' }, h('span', { html: ICON.repeat }), describeRule(parsed.rep)) : null,
      parsed.p ? h('div', { class: 'qp-line' }, h('span', { html: ICON.flag, style: { color: PRIO_COLOR[parsed.p] } }), `Priority: ${PRIO[parsed.p][1].toLowerCase()}`) : null,
      parsed.tags.length ? h('div', { class: 'qp-line' }, h('span', { class: 'ic-hash' }, '#'), parsed.tags.join(', ')) : null].filter(Boolean));
  }
  function add(more) {
    update();
    if (more) { const pr = { ...parsed }; delete pr.notes; s.close(); setTimeout(() => openTaskEditor(ctx, { listId: listChoice, preset: { ...pr, notes: parsed.notes } }), 240); return; }
    if (!parsed.title) { toast('Enter a task title', { kind: 'error' }); input.focus(); return; }
    try { createTask({ listId: listChoice, title: parsed.title, notes: parsed.notes, due: parsed.due, time: parsed.time, end: parsed.end, p: parsed.p, tags: parsed.tags, rep: parsed.rep }); } catch (e) { toast(e.message, { kind: 'error' }); return; }
    s.close(); toast(`Task added: ${parsed.title}`);
  }
  input.addEventListener('input', update);
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); add(false); } });
  const mic = SR ? h('button', { type: 'button', class: 'mic', id: 'tq-mic', 'aria-label': 'Dictate', onclick: () => toggleMic() }, h('span', { html: ICON.mic })) : null;
  function toggleMic() {
    if (listening) { listening.stop(); return; }
    const r = new SR(); r.lang = 'en-GB'; r.interimResults = true; r.continuous = false; r.maxAlternatives = 1;
    r.onresult = (e) => { input.value = Array.from(e.results).map((x) => x[0].transcript).join(' ').trim(); update(); };
    r.onend = () => { listening = null; mic.classList.remove('on'); };
    r.onerror = (e) => { listening = null; mic.classList.remove('on'); toast(e.error === 'not-allowed' ? 'Microphone permission denied. You can dictate with the microphone on the iOS keyboard.' : 'Could not recognise speech. Try dictating with the iOS keyboard microphone.', { kind: 'error' }); };
    try { r.start(); listening = r; mic.classList.add('on'); } catch { /* już trwa */ }
  }
  const body = h('div', { class: 'qa' },
    h('div', { class: 'qa-field' }, input, mic), preview,
    h('div', { class: 'qa-row' }, h('label', { for: 'tq-list' }, 'Project'), listSel),
    h('div', { class: 'qa-row stack' }, h('label', {}, 'Priority'), prioSeg),
    h('p', { class: 'qa-hint' }, 'Type or dictate, e.g. “Call mum tomorrow at 6pm”, “Take out the bins every Tuesday”. Extras: “!1”, “!2”, “!3” set the priority, “#home” adds a tag.'),
    h('div', { class: 'qa-actions' }, h('button', { class: 'btn', id: 'tq-more', onclick: () => add(true) }, 'More options…'), h('button', { class: 'btn primary', id: 'tq-add', onclick: () => add(false) }, 'Add')));
  const s = sheet({ title: 'New task', body, cls: 'quick', left: { label: 'Cancel', onClick: (a) => a.close() }, onClose: () => { try { listening?.abort(); } catch { /* */ } } });
  update();
  setTimeout(() => input.focus(), 320);
  return s;
}

// usunięcie projektu razem z zadaniami, zawsze z potwierdzeniem; z listy projektów można zamiast tego wybrać archiwum
export async function askDeleteProject(list, { archive = null } = {}) {
  const n = T.tasks.filter((t) => t.listId === list.id).length;
  const v = await actionSheet({ title: `Delete “${list.title}”?`, message: n ? `${n} ${n === 1 ? 'task' : 'tasks'} will also be deleted from Google Tasks. This cannot be undone.` : 'The project will be deleted from Google Tasks. This cannot be undone.',
    actions: [{ label: n ? 'Delete project and tasks' : 'Delete project', value: 'del', style: 'destructive' }, ...(archive ? [{ label: 'Archive instead', value: 'arch' }] : [])] });
  if (v === 'arch') { archive(); return false; }
  if (v !== 'del') return false;
  const cur = listById(list.id); if (!cur) return false; // lista mogła się odświeżyć, gdy pytanie było otwarte
  deleteList(cur); if (S.settings.tasksList === cur.id) { S.settings.tasksList = 'today'; saveSettings(); }
  toast('Project deleted'); return true;
}

// ---- projekt -----------------------------------------------------------------------------------------------------------------------
export function openListSheet(ctx, list = null, onDone = null) {
  const isNew = !list;
  let name = list ? list.title : '', account = '';
  let color = list ? (S.settings.listColors?.[list.id] || null) : null;
  const input = growTitle({ id: 'pl-name', placeholder: 'Project name', autocomplete: 'off', enterkeyhint: 'done', oninput: (e) => { name = e.target.value; } }, name, () => save());
  let desc = list ? (kvGet('p:' + list.id).desc || '') : ''; const desc0 = desc;
  const descBox = notesField({ id: 'pl-desc', placeholder: 'Description', rows: 3, maxlength: '4000' }, desc, (v) => { desc = v; });
  const inCal = !isNew && !(S.settings.hiddenTaskLists || []).includes(list.id);
  const body = h('div', { class: 'editor' },
    h('div', { class: 'card' }, h('div', { class: 'row' }, input)),
    h('div', { class: 'card' }, descBox),
    isNew && multi() ? h('div', { class: 'card' }, h('div', { class: 'row' }, h('label', { for: 'pl-acct' }, 'Account'), h('select', { id: 'pl-acct', onchange: (e) => { account = e.target.value; } }, accounts().map((x) => h('option', { value: x.ns }, x.email))))) : null,
    h('div', { class: 'card' }, h('div', { class: 'row col-row' }, h('label', {}, 'Color'), swatches(color, (c) => { color = c; }, { idp: 'pl-color' }))),
    !isNew ? h('div', { class: 'card' }, h('div', { class: 'row' }, h('label', { for: 'pl-cal' }, 'Show due dates in calendar'), sw(inCal, async (v) => { await setListInCalendar(list.id, v); await saveSettings(); }, 'pl-cal'))) : null,
    !isNew ? h('button', { class: 'btn danger wide', id: 'pl-del', onclick: async () => {
      if (await askDeleteProject(list)) { s.close(); onDone?.(); }
    } }, h('span', { html: ICON.trash }), 'Delete project') : null);
  function save() {
    const t = name.trim();
    if (!t) { toast('Enter a project name', { kind: 'error' }); input.focus(); return; }
    const putDesc = (id) => { if (desc.trim() !== desc0.trim()) kvSet('p:' + id, { desc: desc.trim() }); };
    if (isNew) { const l = createList(t, account); putDesc(l.id); S.settings.tasksList = l.id; saveSettings(); if (color) setListColor(l.id, color); } else { putDesc(list.id); renameList(list, t); if ((S.settings.listColors?.[list.id] || null) !== color) setListColor(list.id, color); }
    s.close(); onDone?.();
  }
  const s = sheet({ title: isNew ? 'New project' : 'Project', body, cls: 'compact', left: { label: 'Cancel', onClick: (a) => a.close() }, right: { label: isNew ? 'Add' : 'Save', onClick: save, attrs: { id: 'pl-save' } } });
  if (isNew) setTimeout(() => input.focus(), 320);
  void taskById; void openCount;
  return s;
}
