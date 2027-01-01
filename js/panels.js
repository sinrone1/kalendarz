import { accounts, canAdd, nsOf, needsSignIn, grouped, addAccount, signInAccount, removeAccount } from './accounts.js?v=20270101122419';
import { fireworks } from './fireworks.js?v=20270101122419';
import { sound, setSoundOn } from './sound.js?v=20270101122419';
// Panele: wyszukiwarka, kalendarze, ustawienia.
import * as D from './dates.js?v=20270101122419';
import { S, subscribe, calById, calSets, activeSet, createSet, applySet, renameSet, deleteSet, dropAccount, createCalendar, editCalendar, removeCalendar, calName, evColor, searchLocal, searchRemote, setCalendarVisible, syncAll, writableCals, saveSettings, logoutAndWipe, canEdit, emit } from './store.js?v=20270101122419';
import { MAP_APPS } from './places.js?v=20270101122419';
import { h, sheet, actionSheet, toast, ICON, $, applyTheme, ACCENTS, applyAccent, TEXT_SIZES, applyTextScale, FONTS, applyFont, fontOf, TEMPLATES, applyTemplate } from './ui.js?v=20270101122419';
import { support, requestPermission } from './notify.js?v=20270101122419';
import * as db from './db.js?v=20270101122419';
import { searchTasks, syncEverything, tasksEnabled, T, listById, setListInCalendar, listColor, activeLists, dropAccountTasks } from './tasks.js?v=20270101122419';
import { dueLabel, openListSheet } from './tasksheets.js?v=20270101122419';

// ---- wyszukiwarka ---------------------------------------------------------------------------------------
export function openSearch(ctx) {
  const input = h('input', { type: 'search', id: 'search-input', class: 'search-input', placeholder: 'Search events, places, notes', autocomplete: 'off', enterkeyhint: 'search', 'aria-label': 'Search' });
  const list = h('div', { class: 'search-list', id: 'search-results' });
  const status = h('div', { class: 'search-status' });
  let seq = 0, timer = null;
  const body = h('div', { class: 'search' }, h('div', { class: 'search-bar' }, h('span', { html: ICON.search }), input), status, list);
  const s = sheet({ title: 'Search', body, tall: true, cls: 'search-sheet', left: { label: 'Close', onClick: (a) => a.close() } });

  function render(evs, q) {
    list.replaceChildren();
    if (!q.trim()) { status.textContent = ''; return; }
    const today = D.today();
    const uniq = new Map(evs.map((e) => [e.calId + e.id, e]));
    const all = [...uniq.values()].sort((a, b) => a.startDay - b.startDay || a.s - b.s);
    const upcoming = all.filter((e) => e.endDay >= today), past = all.filter((e) => e.endDay < today).reverse();
    const group = (title, items) => {
      if (!items.length) return;
      list.append(h('div', { class: 'sr-head' }, title));
      let last = null;
      for (const ev of items.slice(0, 120)) {
        if (ev.startDay !== last) { list.append(h('div', { class: 'sr-day' }, D.fmtDayLong(ev.startDay, D.ymd(ev.startDay).y !== D.ymd(today).y))); last = ev.startDay; }
        const c = evColor(ev);
        list.append(h('button', { class: 'ag-row', dataset: { key: ev.key }, onclick: () => { s.close(); ctx.jumpToEvent(ev); } },
          h('div', { class: 'when' }, ev.allDay ? h('b', {}, 'all day') : [h('b', {}, D.fmtMs(ev.s)), h('span', {}, D.fmtMs(ev.e))]), h('i', { class: 'bar', style: { background: c } }),
          h('div', { class: 'what' }, h('div', { class: 'tt' }, ev.title || '(No title)'), h('div', { class: 'sub' }, [ev.location, calName(calById(ev.calId))].filter(Boolean).join(' · ')))));
      }
    };
    const tk = tasksEnabled() ? searchTasks(q) : [];
    if (tk.length) {
      list.append(h('div', { class: 'sr-head' }, 'Tasks'));
      for (const t of tk) {
        list.append(h('button', { class: `ag-row task ${t.done ? 'done' : ''}`, dataset: { key: t.key }, onclick: () => { s.close(); ctx.openTaskKey(t.key); } },
          h('div', { class: 'when' }, h('b', {}, t.due != null ? dueLabel(t.due) : 'task'), h('span', {}, t.skip ? "won't do" : t.done ? 'done' : '')), h('i', { class: 'bar', style: { background: '#8e8e93' } }),
          h('div', { class: 'what' }, h('div', { class: 'tt' }, t.title || '(No title)'), h('div', { class: 'sub' }, [listById(t.listId)?.title, ...t.tags.map((x) => '#' + x)].filter(Boolean).join(' · ')))));
      }
    }
    group('Upcoming', upcoming); group('Earlier', past);
    status.textContent = all.length + tk.length ? `Found: ${all.length + tk.length}` : 'No results';
  }
  function run() {
    const q = input.value; const my = ++seq;
    const local = searchLocal(q); render(local, q);
    clearTimeout(timer);
    if (q.trim().length >= 2 && navigator.onLine) {
      timer = setTimeout(async () => {
        status.textContent = 'Also searching Google Calendar…';
        const remote = await searchRemote(q.trim());
        if (my === seq) render([...local, ...remote], q);
      }, 350);
    }
  }
  input.addEventListener('input', run);
  setTimeout(() => input.focus(), 320);
  return s;
}

// ---- kalendarze --------------------------------------------------------------------------------------------
export function askText({ title, label, value = '', ok = 'Save', max = 30 }) {
  return new Promise((resolve) => {
    let v = value, done = false;
    const fin = (x) => { if (done) return; done = true; s.close(); resolve(x); };
    const input = h('input', { type: 'text', id: 'ask-text', value, placeholder: label, 'aria-label': label, autocomplete: 'off', autocapitalize: 'sentences', maxlength: String(max), enterkeyhint: 'done', oninput: (e) => { v = e.target.value; }, onkeydown: (e) => { if (e.key === 'Enter') { e.preventDefault(); if (v.trim()) fin(v.trim()); } } });
    const s = sheet({ title, cls: 'compact', body: h('div', { class: 'editor' }, h('div', { class: 'card' }, h('div', { class: 'row' }, input))), left: { label: 'Cancel', onClick: () => fin(null) }, right: { label: ok, onClick: () => { if (v.trim()) fin(v.trim()); }, attrs: { id: 'ask-ok' } }, onClose: () => { if (!done) { done = true; resolve(null); } } });
    setTimeout(() => input.focus(), 320);
  });
}

// ---- konta Google ------------------------------------------------------------------------------------------
export async function connectAccount(ctx, email = null) {
  try {
    const r = email ? await signInAccount(email) : await addAccount();
    toast(email ? `Signed in: ${email}` : r.existed ? `${r.email} is already connected` : `Added account: ${r.email}`);
    ctx.accountsChanged?.(); return true;
  } catch (e) {
    toast(e?.message && !e.type ? e.message : 'Sign-in did not finish. If nothing opened, allow pop-ups for this site.', { kind: 'error', ms: 6000 });
    ctx.accountsChanged?.(); return false;
  }
}
async function disconnectAccount(ctx, a) {
  const n = S.queue.filter((q) => nsOf(q.calId) === a.ns).length + T.queue.filter((q) => nsOf(q.listId) === a.ns).length;
  const v = await actionSheet({ title: `Remove ${a.email}?`, message: `Its calendars and tasks disappear from this app. Nothing is deleted in Google.${n ? ` ${n} ${n === 1 ? 'change' : 'changes'} not sent yet will be lost.` : ''}`, actions: [{ label: 'Remove account', value: 'rm', style: 'destructive' }] });
  if (v !== 'rm') return false;
  removeAccount(a.email); await dropAccount(a.ns); dropAccountTasks(a.ns);
  toast('Account removed'); ctx.accountsChanged?.(); return true;
}

// ---- nowy kalendarz i edycja kalendarza ----
const CAL_COLORS = [['#d50000', 'Tomato'], ['#e67c73', 'Flamingo'], ['#d81b60', 'Cherry blossom'], ['#f4511e', 'Tangerine'], ['#ef6c00', 'Pumpkin'], ['#f6bf26', 'Banana'], ['#c0ca33', 'Avocado'], ['#33b679', 'Sage'], ['#0b8043', 'Basil'], ['#009688', 'Eucalyptus'], ['#039be5', 'Peacock'], ['#3f51b5', 'Blueberry'], ['#7986cb', 'Lavender'], ['#8e24aa', 'Grape'], ['#795548', 'Cocoa'], ['#616161', 'Graphite']];
export function openCalendarEditor(c = null, account = '') {
  const isNew = !c, owner = isNew || c.accessRole === 'owner';
  let name = c ? calName(c) : '', color = (c && c.backgroundColor) || CAL_COLORS[10][0], busy = false;
  const err = h('div', { class: 'form-err', role: 'alert' });
  const input = h('input', { type: 'text', id: 'ce-name', class: 'f-title', value: name, placeholder: 'Calendar name', 'aria-label': 'Calendar name', autocomplete: 'off', autocapitalize: 'sentences', maxlength: '100', enterkeyhint: 'done', oninput: (e) => { name = e.target.value; } });
  const cols = CAL_COLORS.some(([x]) => x === color.toLowerCase()) ? CAL_COLORS : [[color, 'Current color'], ...CAL_COLORS];
  const sw = h('div', { class: 'swatches', id: 'ce-colors' });
  const paintSw = () => sw.replaceChildren(...cols.map(([x, n]) => { const on = x.toLowerCase() === color.toLowerCase(); return h('button', { type: 'button', class: `sw ${on ? 'on' : ''}`, 'aria-label': n, 'aria-pressed': String(on), style: { background: x, color: '#fff' }, onclick: () => { color = x; paintSw(); }, ...(on ? { html: ICON.check } : {}) }); }));
  paintSw();
  // zapis idzie prosto do Google: okno zamyka się dopiero, gdy się uda
  const go = async (fn, ok) => {
    if (busy) return; err.textContent = '';
    if (!navigator.onLine) { err.textContent = 'Changing calendars needs an internet connection.'; return; }
    busy = true; s.el.classList.add('busy');
    try { await fn(); s.close(); toast(ok); } catch (e) { err.textContent = e.message; } finally { busy = false; s.el.classList.remove('busy'); }
  };
  const save = () => {
    const n = name.trim(); if (!n) { err.textContent = 'Enter a calendar name.'; input.focus(); return; }
    go(() => (isNew ? createCalendar({ name: n, color, account }) : editCalendar(c, { name: n, color })), isNew ? `Added calendar: ${n}` : 'Calendar saved');
  };
  const del = async () => {
    const n = [...S.events.values()].filter((e) => e.calId === c.id).length;
    const v = await actionSheet(owner
      ? { title: `Delete “${calName(c)}”?`, message: `This deletes the calendar and all its events from Google, for everyone it is shared with${n ? `. At least ${n} ${n === 1 ? 'event' : 'events'} will be lost` : ''}. This cannot be undone.`, actions: [{ label: 'Delete calendar and events', value: 'del', style: 'destructive' }] }
      : { title: `Remove “${calName(c)}”?`, message: 'It disappears from your calendar list. The calendar itself is not deleted.', actions: [{ label: 'Remove from my list', value: 'del', style: 'destructive' }] });
    if (v === 'del') go(() => removeCalendar(c), owner ? 'Calendar deleted' : 'Calendar removed');
  };
  const acct = isNew && accounts().length > 1 ? accounts().find((a) => a.ns === account)?.email : null;
  const s = sheet({ title: isNew ? 'New calendar' : 'Edit calendar', cls: 'compact', body: h('div', { class: 'editor' },
    acct ? h('div', { class: 'conv-hint' }, `Account: ${acct}`) : null,
    h('div', { class: 'card' }, h('div', { class: 'row' }, input)),
    h('div', { class: 'card' }, h('div', { class: 'row col-row' }, h('label', {}, 'Color'), sw)),
    err,
    isNew ? null : c.primary ? h('div', { class: 'conv-hint' }, 'This is the main calendar of the account. Google does not allow deleting it.')
      : h('button', { class: 'btn danger wide', id: 'ce-del', type: 'button', onclick: del }, h('span', { html: ICON.trash }), owner ? 'Delete calendar' : 'Remove from my list')),
  left: { label: 'Cancel', onClick: (a) => a.close() }, right: { label: isNew ? 'Add' : 'Save', onClick: save, attrs: { id: 'ce-save' } } });
  if (isNew) setTimeout(() => input.focus(), 320);
  return s;
}

export function openCalendars(ctx) {
  const setsRow = h('div', { class: 't-chips sets', id: 'cal-sets' });
  const list = h('div', { class: 'cal-list' });
  const foot = h('div', { class: 'cal-foot' });
  const tick = (on, color) => h('i', { class: 'cal-dot', style: { '--c': color, background: on ? color : 'transparent', borderColor: color } }, on ? h('span', { html: ICON.check }) : null);
  async function newSet() {
    const name = await askText({ title: 'New calendar set', label: 'e.g. Work', ok: 'Add' }); if (!name) return;
    await createSet(name); ctx.setChanged?.(); paint(); toast(`Set “${name}” added. Choose what it shows.`);
  }
  async function editSet(x, first) {
    const v = await actionSheet({ title: x.name, message: first ? 'This is your basic set.' : '', actions: [{ label: 'Rename', value: 'ren' }, ...(first ? [] : [{ label: 'Delete set', value: 'del', style: 'destructive' }])] });
    if (v === 'ren') { const n = await askText({ title: 'Rename set', label: 'Name', value: x.name }); if (n) await renameSet(x.id, n); }
    if (v === 'del') { await deleteSet(x.id); toast('Set deleted. Calendars and events are not affected.'); }
    ctx.setChanged?.(); paint();
  }
  function paint() {
    const cur = activeSet(), sets = calSets();
    setsRow.replaceChildren(
      ...sets.map((x, i) => h('button', { type: 'button', class: `t-chip ${cur === x ? 'on' : ''}`, 'aria-pressed': String(cur === x), dataset: { set: x.id }, onclick: () => { if (activeSet() === x) { editSet(x, i === 0); return; } applySet(x.id); ctx.setChanged?.(); paint(); } }, x.name, cur === x ? h('span', { class: 'more', 'aria-label': 'Edit set' }, '•••') : null)),
      h('button', { type: 'button', class: 't-chip add', id: 'set-add', onclick: newSet }, h('span', { html: ICON.plus }), sets.length ? 'New' : 'New calendar set'));
    const accs = accounts(), many = accs.length > 1;
    const withEdit = (name, fn, can, row) => h('div', { class: 'cal-line' }, row, can ? h('button', { type: 'button', class: 'cal-edit', 'aria-label': `Edit ${name}`, onclick: fn }, '•••') : null);
    const addCal = (ns) => (canAdd() && !needsSignIn(ns) ? h('button', { type: 'button', class: 'link-btn add-cal', dataset: { addcal: ns }, onclick: () => openCalendarEditor(null, ns) }, h('span', { html: ICON.plus }), 'New calendar') : null);
    const calRow = (c) => {
      const on = !S.hidden.has(c.id);
      return withEdit(calName(c), () => openCalendarEditor(c), !needsSignIn(c.id), h('button', { class: `cal-row ${on ? 'on' : ''}`, 'aria-pressed': String(on), dataset: { cal: c.id }, onclick: async () => { await setCalendarVisible(c.id, S.hidden.has(c.id)); paint(); } },
        tick(on, c.backgroundColor), h('span', { class: 'cal-name' }, calName(c)),
        c.accessRole === 'reader' || c.accessRole === 'freeBusyReader' ? h('span', { class: 'tag' }, 'read-only') : null,
        c.primary ? h('span', { class: 'tag' }, 'primary') : null));
    };
    const listRow = (l) => {
      const on = !(S.settings.hiddenTaskLists || []).includes(l.id);
      return withEdit(l.title, () => openListSheet(ctx, l, paint), true, h('button', { class: `cal-row ${on ? 'on' : ''}`, 'aria-pressed': String(on), dataset: { list: l.id }, onclick: async () => { await setListInCalendar(l.id, !on); await saveSettings(); paint(); } }, tick(on, listColor(l.id)), h('span', { class: 'cal-name' }, l.title), h('span', { class: 'tag' }, 'tasks')));
    };
    const lists = tasksEnabled() && S.settings.showTasks !== false ? activeLists() : [];
    const secs = many ? accs.map((a) => h('section', { class: 'acct' },
      h('div', { class: 'acct-h' }, h('span', {}, a.email), a.ok || a.main ? null : h('button', { class: 'pill-btn', type: 'button', dataset: { signin: a.email }, onclick: async () => { await connectAccount(ctx, a.email); paint(); } }, 'Sign in')),
      S.calendars.filter((c) => nsOf(c.id) === a.ns).map(calRow), addCal(a.ns), lists.filter((l) => nsOf(l.id) === a.ns).map(listRow)))
      : [h('section', { class: 'acct' }, S.calendars.map(calRow), addCal('')), lists.length ? h('section', { class: 'acct' }, h('div', { class: 'acct-h' }, h('span', {}, 'Task projects')), lists.map(listRow)) : null];
    list.replaceChildren(...secs.filter(Boolean));
    foot.replaceChildren(S.calendars.length ? '' : 'No calendars. Sync the app.', canAdd() ? h('button', { class: 'btn wide', id: 'cal-addacct', type: 'button', onclick: async () => { await connectAccount(ctx); paint(); } }, h('span', { html: ICON.plus }), 'Add Google account') : '');
  }
  paint();
  const sig = () => [...S.calendars.map((c) => c.id + calName(c) + c.backgroundColor), ...T.lists.map((l) => l.id + l.title + listColor(l.id)), ...accounts().map((x) => x.email + x.ok)].join('|');
  let was = sig();
  const un = subscribe(() => { const n = sig(); if (n !== was) { was = n; paint(); } }); // kalendarze i projekty nowego konta dochodzą po chwili
  const s = sheet({ title: 'Calendars', tall: true, body: h('div', { class: 'cals' }, setsRow, list, foot), left: { label: 'Close', onClick: (a) => a.close() }, right: { label: 'Settings', onClick: (a) => { a.close(); setTimeout(() => openSettings(ctx), 240); }, attrs: { id: 'btn-settings' } }, onClose: () => un() });
  return s;
}

// ---- ustawienia ------------------------------------------------------------------------------------------------
const sel = (id, opts, value, onChange) => h('select', { id, onchange: (e) => onChange(e.target.value) }, id === 'set-cal' ? grouped(h, opts, (c) => c.id, (c) => h('option', { value: c.id, selected: c.id === value }, calName(c))) : opts.map(([v, l]) => h('option', { value: String(v), selected: String(v) === String(value) }, l)));

const ICON_LOOK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3a9 9 0 1 0 0 18c1.400 0 2-.8 2-1.800 0-1.300-1-1.600-1-2.700 0-.9.8-1.500 1.800-1.500H17a4 4 0 0 0 4-4c0-4.500-4-8-9-8z"/><path d="M7.500 12h.01M9.500 7.800h.01M14.500 7.800h.01" stroke-width="3"/></svg>';
// Settings → Appearance: wszystko, co zmienia wygląd (szablony, motyw, akcent, tekst, font, wysokość godziny)
const THEMES = [['auto', 'Auto'], ['light', 'Light'], ['dark', 'Dark'], ['pink', 'Pastel Pink'], ['blue', 'Pastel Blue']];
const nameIn = (list, k) => (list.find((x) => x[0] === k) || list[0])[1];
export const appearanceNow = () => `${nameIn(TEMPLATES, S.settings.template || 'classic')} · ${nameIn(THEMES, S.settings.theme || 'light')}`;
export function openAppearance(ctx, onDone) {
  const body = h('div', { class: 'settings' },
    h('div', { class: 'card' },
      (() => {
        const cur = () => S.settings.template || 'classic';
        const lock = () => { // szablon ma własny akcent, a pastelowe motywy należą do Classic
          const own = cur() !== 'classic', th = document.getElementById('set-theme'), ac = document.getElementById('set-accent')?.closest('.row');
          if (th) { for (const o of th.options) if (o.value === 'pink' || o.value === 'blue') o.hidden = o.disabled = own; th.value = S.settings.theme || 'light'; }
          if (ac) ac.hidden = own || S.settings.theme === 'pink' || S.settings.theme === 'blue';
        };
        const box = h('div', { class: 'tpl-grid', id: 'set-template', role: 'radiogroup', 'aria-label': 'Template' }, TEMPLATES.map(([k, name]) => h('button', { type: 'button', role: 'radio', class: `tpl-b ${k} ${k === cur() ? 'on' : ''}`, 'data-tpl-k': k, 'aria-checked': String(k === cur()), onclick: async () => {
          if (k === cur()) return; S.settings.template = k; if (k !== 'classic' && (S.settings.theme === 'pink' || S.settings.theme === 'blue')) S.settings.theme = 'light';
          applyTheme(S.settings.theme || 'light'); applyTemplate(k); sound('into'); lock(); for (const b of document.querySelectorAll('#set-font .font-b')) { const on = b.dataset.font === fontOf(S.settings.font, k); b.classList.toggle('on', on); b.setAttribute('aria-checked', String(on)); }
          for (const b of box.children) { const on = b.dataset.tplK === k; b.classList.toggle('on', on); b.setAttribute('aria-checked', String(on)); }
          await saveSettings(); ctx.setChanged(); ctx.rebuild();
        } }, h('span', { class: 'tpl-p' }, h('b', {}, 'May'), h('i'), h('i'), h('i'), h('em')), h('span', { class: 'tpl-n' }, name))));
        setTimeout(lock, 0);
        return h('div', { class: 'row col font-row' }, h('div', { class: 'ts-head' }, h('span', {}, 'Template')), box);
      })()),
    h('div', { class: 'card' },
      h('div', { class: 'row' }, h('label', { for: 'set-theme' }, 'Theme'), sel('set-theme', THEMES, S.settings.theme || 'light', async (v) => { S.settings.theme = v; applyTheme(v); { const row = document.getElementById('set-accent')?.closest('.row'); if (row) row.hidden = (S.settings.template || 'classic') !== 'classic' || v === 'pink' || v === 'blue'; } await saveSettings(); ctx.setChanged(); ctx.rebuild(); })),
      h('div', { class: 'row col', hidden: S.settings.theme === 'pink' || S.settings.theme === 'blue' }, h('label', {}, 'Accent color'), h('div', { class: 'swatches accents', id: 'set-accent' }, ACCENTS.map(([c, n]) => h('button', { type: 'button', class: `sw ${(S.settings.accent || '#007aff') === c ? 'on' : ''}`, 'aria-label': n, 'aria-pressed': String((S.settings.accent || '#007aff') === c), style: { background: c }, ...((S.settings.accent || '#007aff') === c ? { html: ICON.check } : {}), onclick: (e) => { const me = e.currentTarget; S.settings.accent = c; applyAccent(c); saveSettings(); ctx.setChanged(); const box = me.parentNode; for (const b of box.children) { const on = b === me; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); b.innerHTML = on ? ICON.check : ''; } } }))))),
    h('div', { class: 'card' },
      (() => {
        const idx = () => { const i = TEXT_SIZES.indexOf(S.settings.textScale || 1); return i < 0 ? 2 : i; };
        const val = h('span', { class: 'muted', id: 'ts-val' }, Math.round(TEXT_SIZES[idx()] * 100) + '%');
        const rng = h('input', { type: 'range', id: 'set-textsize', min: '0', max: String(TEXT_SIZES.length - 1), step: '1', value: String(idx()), 'aria-label': 'Text size',
          oninput: (e) => { const k = TEXT_SIZES[+e.target.value]; S.settings.textScale = k; val.textContent = Math.round(k * 100) + '%'; applyTextScale(k); }, onchange: () => saveSettings() });
        return h('div', { class: 'row col ts-row' }, h('div', { class: 'ts-head' }, h('label', { for: 'set-textsize' }, 'Text size'), val), h('div', { class: 'ts-line' }, h('span', { class: 'ts-a' }, 'A'), rng, h('span', { class: 'ts-A' }, 'A')));
      })(),
      (() => {
        const cur = () => fontOf(S.settings.font, S.settings.template);
        const box = h('div', { class: 'font-grid', role: 'radiogroup', 'aria-label': 'Font', id: 'set-font' }, FONTS.map(([k, name, stack]) => h('button', { type: 'button', role: 'radio', class: `font-b ${k === cur() ? 'on' : ''}`, 'data-font': k, 'aria-checked': String(k === cur()), style: { fontFamily: stack }, onclick: async () => {
          S.settings.font = k; applyFont(k); sound('pick');
          for (const b of box.children) { b.classList.toggle('on', b.dataset.font === k); b.setAttribute('aria-checked', String(b.dataset.font === k)); }
          await saveSettings();
        } }, h('b', {}, 'Aa'), h('span', {}, name))));
        return h('div', { class: 'row col font-row' }, h('div', { class: 'ts-head' }, h('span', {}, 'Font')), box);
      })()),
    h('div', { class: 'card' },
      (() => { // wybór ustawia wszystkie widoki naraz; rozsuwanie palcami zmienia tylko bieżący
        const PRE = [[64, 'Compact'], [80, 'Medium'], [96, 'Standard'], [120, 'Large']], box = h('div', { class: 'hour-box' });
        const own = () => Object.keys(S.settings.hourBy || {}).length > 0;
        const setAll = async (v) => { S.settings.hourH = v; S.settings.hourBy = {}; draw(); await saveSettings(); ctx.rebuild(); };
        const draw = () => {
          const preset = PRE.some(([v]) => v === S.settings.hourH), mixed = own() || !preset;
          box.replaceChildren(h('div', { class: 'row' }, h('label', { for: 'set-density' }, 'Hour height'), sel('set-density', mixed ? [['', 'Custom'], ...PRE] : PRE, mixed ? '' : S.settings.hourH, (v) => { if (v) setAll(+v); })),
            h('div', { class: 'row hint-row' }, h('span', { class: 'muted' }, own() ? 'Some views have their own height. Pick a size or reset to make them all the same.' : 'Applies to all views. Pinch the grid to change only the view you are in.')),
            mixed ? h('button', { type: 'button', class: 'row nav', id: 'set-hour-reset', onclick: () => { sound('pick'); setAll(96); } }, h('span', { class: 'nav-t reset-t' }, 'Reset all views')) : '');
        };
        draw(); return box;
      })()),
    h('div', { class: 'card' }, h('button', { type: 'button', class: 'row nav', id: 'set-fireworks', onclick: () => fireworks(new Date().getFullYear() + (new Date().getMonth() > 5 ? 1 : 0)) }, h('span', { class: 'nav-t' }, 'New Year fireworks'), h('span', { class: 'muted' }, 'Play'))));
  sound('into');
  return sheet({ title: 'Appearance', body, tall: true, cls: 'push', left: { label: 'Settings', attrs: { class: 'sheet-btn back', id: 'ap-back' }, onClick: (a) => { sound('back'); a.close(); } }, onClose: () => onDone?.() });
}
export function openSettings(ctx) {
  const sup = support();
  const lastSync = S.lastSync ? new Date(S.lastSync).toLocaleString('en-GB', { timeZone: D.TZ, hour12: false, day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : 'not yet';
  const rem = S.settings.defaultReminder;
  const notifStatus = h('div', { class: 'help', id: 'notif-status' });
  function notifText() {
    const parts = [];
    if (sup.native) parts.push('Native app: reminders are scheduled as local iOS notifications (limit of 64 pending; the next 60 are scheduled).');
    else {
      parts.push('Event reminders are saved in Google Calendar. When the app is closed, they are delivered by Google Calendar or by the Google account added in iOS (Settings → Calendar → Accounts).');
      if (!sup.standalone) parts.push('System notifications from this app on iPhone work after adding it to the Home Screen (Share → Add to Home Screen).');
      parts.push('While the app is open, reminders appear at the top of the screen.');
    }
    notifStatus.textContent = parts.join(' ');
  }
  notifText();
  const notifToggle = h('label', { class: 'switch' }, h('input', { type: 'checkbox', id: 'set-notify', checked: S.settings.notify, onchange: async (e) => {
    if (e.target.checked) {
      const r = await requestPermission();
      if (r !== 'granted') { e.target.checked = false; S.settings.notify = false; toast(r === 'unsupported' ? 'This browser does not support system notifications. Reminders will show in the app.' : 'Notification permission denied (Settings → Notifications).', { kind: 'error', ms: 5000 }); }
      else S.settings.notify = true;
    } else S.settings.notify = false;
    await saveSettings(); ctx.notifyChanged?.();
  } }), h('i'));
  const acctCard = h('div', { class: 'card', id: 'acct-card' });
  function paintAccts() {
    const extra = accounts().filter((a) => !a.main);
    acctCard.replaceChildren(...[
      h('div', { class: 'row' }, h('div', { class: 'who' }, h('b', {}, S.user?.name || 'Google account'), h('span', { class: 'muted' }, S.user?.email || '')), h('button', { class: 'btn danger sm', id: 'btn-logout', onclick: async () => {
        if (extra.length) { const v = await actionSheet({ title: 'Sign out?', message: 'This is the main account, so signing out disconnects all accounts from this app.', actions: [{ label: 'Sign out of all accounts', value: 'out', style: 'destructive' }] }); if (v !== 'out') return; }
        s.close(); await logoutAndWipe(); ctx.showLogin(); } }, 'Sign out')),
      ...extra.map((a) => h('div', { class: 'row', dataset: { acct: a.email } }, h('div', { class: 'who' }, h('b', {}, a.email), h('span', { class: 'muted' }, a.ok ? 'Connected' : 'Sign in again to sync')),
        a.ok ? null : h('button', { class: 'btn sm', onclick: async () => { await connectAccount(ctx, a.email); paintAccts(); } }, 'Sign in'),
        h('button', { class: 'btn danger sm', onclick: async () => { if (await disconnectAccount(ctx, a)) paintAccts(); } }, 'Remove'))),
      canAdd() ? h('button', { class: 'btn wide', id: 'set-addacct', onclick: async () => { await connectAccount(ctx); paintAccts(); } }, h('span', { html: ICON.plus }), 'Add Google account') : null,
    ].filter(Boolean));
  }
  paintAccts();
  const body = h('div', { class: 'settings' },
    acctCard,
    h('div', { class: 'card' }, h('button', { type: 'button', class: 'row nav', id: 'set-appearance', onclick: () => openAppearance(ctx, () => { const v = document.getElementById('ap-now'); if (v) v.textContent = appearanceNow(); }) },
      h('span', { class: 'nav-i', html: ICON_LOOK }), h('span', { class: 'nav-t' }, 'Appearance'), h('span', { class: 'muted', id: 'ap-now' }, appearanceNow()), h('span', { class: 'nav-c' }, '›'))),
    h('div', { class: 'card' },
      h('div', { class: 'row' }, h('label', { for: 'set-cal' }, 'Default calendar'), sel('set-cal', writableCals(), S.settings.defaultCal, async (v) => { S.settings.defaultCal = v; await saveSettings(); })),
      h('div', { class: 'row' }, h('label', { for: 'set-rem' }, 'Default reminder'), sel('set-rem', [['cal', 'From calendar'], ['none', 'None'], [5, '5 min'], [10, '10 min'], [15, '15 min'], [30, '30 min'], [60, '1 hour'], [1440, '1 day']], rem, async (v) => { S.settings.defaultReminder = v === 'cal' || v === 'none' ? v : +v; await saveSettings(); })),
      h('div', { class: 'row' }, h('label', { for: 'set-sounds' }, 'Sounds'), h('label', { class: 'switch' }, h('input', { type: 'checkbox', id: 'set-sounds', checked: S.settings.sounds !== false, onchange: async (e) => { S.settings.sounds = e.target.checked; setSoundOn(e.target.checked); if (e.target.checked) sound('add'); await saveSettings(); } }), h('i'))),
      h('div', { class: 'row' }, h('label', { for: 'set-maps' }, 'Open addresses in'), sel('set-maps', MAP_APPS, S.settings.mapApp || 'apple', async (v) => { S.settings.mapApp = v; await saveSettings(); })),
      h('div', { class: 'row' }, h('label', { for: 'set-daystart' }, 'Day starts'), sel('set-daystart', [[0,'00:00'],[1,'01:00'],[2,'02:00'],[3,'03:00'],[4,'04:00'],[5,'05:00'],[6,'06:00'],[7,'07:00'],[8,'08:00'],[9,'09:00'],[10,'10:00'],[11,'11:00'],[12,'12:00']], S.settings.dayStart ?? 0, async (v) => { S.settings.dayStart = +v; await saveSettings(); ctx.rebuild(); })),
      h('div', { class: 'row' }, h('label', { for: 'set-dayend' }, 'Day ends'), sel('set-dayend', [[13,'13:00'],[14,'14:00'],[15,'15:00'],[16,'16:00'],[17,'17:00'],[18,'18:00'],[19,'19:00'],[20,'20:00'],[21,'21:00'],[22,'22:00'],[23,'23:00'],[24,'00:00']], S.settings.dayEnd ?? 24, async (v) => { S.settings.dayEnd = +v; await saveSettings(); ctx.rebuild(); }))),
    h('div', { class: 'card' },
      h('div', { class: 'row' }, h('label', { for: 'set-tasks' }, 'Google Tasks'), h('label', { class: 'switch' }, h('input', { type: 'checkbox', id: 'set-tasks', checked: S.settings.tasksOn !== false, onchange: async (e) => { S.settings.tasksOn = e.target.checked; await saveSettings(); ctx.tasksSettingChanged?.(); } }), h('i'))),
      h('div', { class: 'row' }, h('label', { for: 'set-showtasks' }, 'Tasks in calendar'), h('label', { class: 'switch' }, h('input', { type: 'checkbox', id: 'set-showtasks', checked: S.settings.showTasks !== false, onchange: async (e) => { S.settings.showTasks = e.target.checked; await saveSettings(); ctx.tasksSettingChanged?.(); } }), h('i'))),
      T.lastError ? h('div', { class: 'row sub' }, h('span', { class: 'err-line' }, 'Last error: ' + T.lastError)) : null,
      h('div', { class: 'row sub' }, h('span', { class: 'muted' }, 'Tasks with a due date appear in the all-day section. Google Tasks stores only the date, so time, priority, tags and repeat are saved in the task notes. A reminder for a task with a time shows in the app while it is open.'))),
    h('div', { class: 'card' }, h('div', { class: 'row' }, h('label', { for: 'set-notify' }, 'Notifications'), notifToggle), h('div', { class: 'row sub' }, notifStatus)),
    h('div', { class: 'card' },
      h('div', { class: 'row' }, h('span', {}, 'Last sync'), h('span', { class: 'muted', id: 'last-sync' }, lastSync)),
      h('div', { class: 'row' }, h('span', {}, 'Changes waiting to send'), h('span', { class: 'muted' }, String(S.queue.length + T.queue.length))),
      h('button', { class: 'btn wide', id: 'btn-sync', onclick: async () => { toast('Syncing…'); await syncEverything(); $('#last-sync', body).textContent = 'just now'; toast(S.online ? 'Synced' : 'No connection', { kind: S.online ? 'info' : 'error' }); } }, h('span', { html: ICON.refresh }), 'Sync now'),
      h('button', { class: 'btn wide', id: 'btn-resync', onclick: async () => { toast('Re-downloading everything…'); await syncEverything({ full: true }); toast('Done'); } }, 'Re-download everything')),
    h('p', { class: 'foot' }, 'Time zone: Europe/Warsaw · 24-hour format · week starts on Monday'));
  const s = sheet({ title: 'Settings', body, tall: true, left: { label: 'Done', onClick: (a) => a.close() } });
  void db; void emit;
  return s;
}
