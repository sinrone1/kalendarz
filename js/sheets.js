import { grouped } from './accounts.js?v=20261222143700';
import { eventToTask } from './convert.js?v=20261222143700';
import { tasksEnabled } from './tasks.js?v=20261222143700';
// Arkusze: szczegóły wydarzenia, edytor, szybkie dodawanie (język naturalny + dyktowanie), wybór zakresu serii.
import * as D from './dates.js?v=20261222143700';
import { S, calById, calName, evColor, canEdit, writableCals, defaultCalendar, draftFromEvent, newDraft, createEvent, updateEvent, deleteEvent, effectiveReminders, getMaster, cachedMaster, UNDO_MS } from './store.js?v=20261222143700';
import { parseRule, buildRule, describeRule, untilString, untilDay } from './rrule.js?v=20261222143700';
import { parseQuick } from './parser.js?v=20261222143700';
import { h, sheet, actionSheet, toast, ICON, linkify, rgba, isLight, growTitle, notesField, splitEmoji, withEmoji, emojiButton, gradientPicker } from './ui.js?v=20261222143700';
import { placePhotoUrl, mapSnapshotUrl, shrinkImage, uploadImage, eventImageUrl, imageUrlNow } from './api.js?v=20261222143700';
import { timeBtn } from './timepick.js?v=20261222143700';

export const remText = (m) => m === 0 ? 'At time of event' : m < 60 ? `${m} min before` : m < 1440 ? `${m / 60} h before` : m % 10080 === 0 ? `${m / 10080} ${m / 10080 === 1 ? 'week' : 'weeks'} before` : `${m / 1440} ${m / 1440 === 1 ? 'day' : 'days'} before`;
export const REM_OPTIONS = [0, 5, 10, 15, 30, 60, 120, 1440, 2880, 10080];

export function fmtWhen(ev) {
  const y = (d) => D.ymd(d).y !== D.ymd(D.today()).y;
  if (ev.allDay) {
    return ev.startDay === ev.endDay ? [D.fmtDayLong(ev.startDay, y(ev.startDay)), 'all day'] : [`${D.fmtDayShort(ev.startDay, y(ev.startDay))} – ${D.fmtDayShort(ev.endDay, y(ev.endDay))}`, `all day · ${ev.endDay - ev.startDay + 1} days`];
  }
  if (ev.startDay === ev.endDay) return [D.fmtDayLong(ev.startDay, y(ev.startDay)), `${D.fmtMs(ev.s)}–${D.fmtMs(ev.e)}`];
  return [`${D.fmtDayShort(ev.startDay)} ${D.fmtMs(ev.s)}`, `until ${D.fmtDayShort(ev.endDay)} ${D.fmtMs(ev.e)}`];
}

const GCOLOR_NAMES = { 1: 'Lavender', 2: 'Sage', 3: 'Grape', 4: 'Flamingo', 5: 'Banana', 6: 'Tangerine', 7: 'Peacock', 8: 'Graphite', 9: 'Blueberry', 10: 'Basil', 11: 'Tomato' };
export async function askScope(title, { recChanged = false } = {}) {
  const actions = recChanged ? [] : [{ label: 'This event only', value: 'this' }];
  actions.push({ label: 'This and following events', value: 'following' }, { label: 'All events in the series', value: 'all' });
  return actionSheet({ title, message: 'This event is part of a series.', actions });
}

export async function deleteFlow(ev, ctx) {
  let scope = 'this';
  if (ev.recurringId) {
    scope = await askScope('Delete recurring event?');
    if (!scope) return false;
  }
  try {
    const undo = await deleteEvent(ev, scope);
    if (undo) toast('Event deleted', { action: { label: 'Undo', fn: () => undo() }, ms: UNDO_MS });
    else toast('Following events in the series deleted');
    ctx?.refresh?.();
    return true;
  } catch (e) { toast(e.message, { kind: 'error' }); return false; }
}

// ---- szczegóły --------------------------------------------------------------------------------------
export function openDetails(ctx, ev) {
  const c = evColor(ev), cal = calById(ev.calId), editable = canEdit(ev);
  const [l1, l2] = fmtWhen(ev);
  const recRow = h('div', { class: 'row-i' }, h('span', { class: 'ic', html: ICON.repeat }), h('div', { class: 'txt' }, 'Recurring'));
  const rem = effectiveReminders(ev);
  const photo = h('div', { class: 'dt-photo', hidden: true });
  const mapBox = h('a', { class: 'dt-map', hidden: true, target: '_blank', rel: 'noopener', href: ev.location ? `https://maps.apple.com/?q=${encodeURIComponent(ev.location)}` : '#' });
  const body = h('div', { class: 'details' },
    photo,
    h('div', { class: 'dt-title' }, h('i', { class: 'dot', style: { background: c } }), h('h2', {}, ev.title || '(No title)')),
    h('div', { class: 'dt-when' }, h('div', {}, l1), h('div', { class: 'sub' }, l2)),
    ev.recurringId ? recRow : null,
    ev.location ? h('div', { class: 'row-i' }, h('span', { class: 'ic', html: ICON.pin }), h('div', { class: 'txt' }, ev.location), h('a', { class: 'pill-btn', href: `https://maps.apple.com/?q=${encodeURIComponent(ev.location)}`, target: '_blank', rel: 'noopener' }, 'Maps')) : null,
    mapBox,
    ev.meet ? h('div', { class: 'row-i' }, h('span', { class: 'ic', html: ICON.video }), h('div', { class: 'txt' }, 'Online meeting'), h('a', { class: 'pill-btn', href: ev.meet, target: '_blank', rel: 'noopener' }, 'Join')) : null,
    !ev.allDay && ev.travel ? h('div', { class: 'row-i' }, h('span', { class: 'ic', html: ICON.car }), h('div', { class: 'txt' }, `Leave at ${D.fmtTime(((D.minOf(ev.s) - ev.travel) % 1440 + 1440) % 1440)} · ${ev.travel < 60 ? ev.travel + ' min' : Math.floor(ev.travel / 60) + ' h' + (ev.travel % 60 ? ' ' + (ev.travel % 60) + ' min' : '')} travel`)) : null,
    rem.length ? h('div', { class: 'row-i' }, h('span', { class: 'ic', html: ICON.bell }), h('div', { class: 'txt' }, rem.map((m) => h('div', {}, remText(m))))) : null,
    ev.notes ? h('div', { class: 'row-i' }, h('span', { class: 'ic', html: ICON.note }), h('div', { class: 'txt notes' }, linkify(ev.notes))) : null,
    h('div', { class: 'row-i' }, h('i', { class: 'dot sm', style: { background: calById(ev.calId)?.backgroundColor || c } }), h('div', { class: 'txt' }, calName(cal) || ev.calId)),
    editable ? h('div', { class: 'dt-actions' },
      h('button', { class: 'btn', id: 'btn-dup', onclick: () => { s.close('next'); setTimeout(() => openEditor(ctx, { duplicateOf: ev }), 240); } }, h('span', { html: ICON.copy }), 'Duplicate'),
      tasksEnabled() ? h('button', { class: 'btn full', id: 'btn-totask', onclick: () => eventToTask(ctx, ev, () => s.close('next')) }, h('span', { html: ICON.check }), 'Convert to task') : null,
      h('button', { class: 'btn danger', id: 'btn-del', onclick: async () => { if (await deleteFlow(ev, ctx)) s.close(); } }, h('span', { html: ICON.trash }), 'Delete')) : h('div', { class: 'ro-note' }, 'Read-only calendar'));
  const s = sheet({ whoosh: true,
    title: 'Details', body, tall: false,
    left: { label: 'Close', onClick: (a) => a.close() },
    right: editable ? { label: 'Edit', onClick: (a) => { a.close('next'); setTimeout(() => openEditor(ctx, { ev }), 240); }, attrs: { id: 'btn-edit' } } : null,
  });
  if (ev.bgImage) eventImageUrl(ev.bgImage).then((u) => { if (u) { photo.replaceChildren(h('img', { src: u, alt: '' })); photo.hidden = false; } });
  else if (ev.location && S.placePhotos) {
    placePhotoUrl(ev.location).then((u) => { if (u) { photo.replaceChildren(h('img', { src: u, alt: '', onerror: () => { photo.hidden = true; } })); photo.hidden = false; } });
  }
  if (ev.location && S.mapSnapshots) {
    mapSnapshotUrl(ev.location, isLight() ? 'light' : 'dark').then((u) => { if (u) { mapBox.replaceChildren(h('img', { src: u, alt: 'Map', onerror: () => { mapBox.hidden = true; } })); mapBox.hidden = false; } });
  }
  if (ev.recurringId) {
    const m = cachedMaster(ev);
    const show = (rec) => { const line = (rec || []).find((x) => /^RRULE:/i.test(x)); if (line) recRow.querySelector('.txt').textContent = describeRule(line); };
    if (m) show(m.recurrence); else getMaster(ev).then((mm) => show(mm.recurrence)).catch(() => {});
  }
  return s;
}

// ---- reguła powtarzania <-> stan formularza -------------------------------------------------------------------
const PRESETS = [['none', 'Does not repeat'], ['daily', 'Every day'], ['weekdays', 'Weekdays (Mon–Fri)'], ['weekly', 'Every week'], ['biweekly', 'Every 2 weeks'], ['monthly', 'Every month'], ['yearly', 'Every year'], ['custom', 'Custom…']];
export function ruleToState(rrule, startDay) {
  const rs = { preset: 'none', interval: 1, freq: 'WEEKLY', byday: [], endMode: 'never', endDay: startDay + 90, count: 10, raw: null };
  if (!rrule) return rs;
  const r = parseRule(rrule);
  rs.interval = r.interval; rs.freq = r.freq || 'WEEKLY';
  if (r.count) { rs.endMode = 'count'; rs.count = r.count; } else if (r.until) { rs.endMode = 'until'; const ud = untilDay(r.until); if (isFinite(ud)) rs.endDay = ud; }
  const exotic = r.bysetpos || (r.freq === 'MONTHLY' && (r.byday || (r.bymonthday && (r.bymonthday.length > 1 || r.bymonthday[0] !== D.ymd(startDay).d)))) || (r.freq === 'YEARLY' && (r.bymonth || r.bymonthday)) || !['DAILY', 'WEEKLY', 'MONTHLY', 'YEARLY'].includes(r.freq) || Object.keys(r.raw).some((k) => !['FREQ', 'INTERVAL', 'COUNT', 'UNTIL', 'BYDAY', 'BYMONTHDAY', 'BYMONTH', 'BYSETPOS', 'WKST'].includes(k));
  if (exotic) { rs.preset = 'raw'; rs.raw = rrule; return rs; }
  const wd = r.byday ? r.byday.map((x) => D.RR_DAYS.indexOf(x)).filter((x) => x >= 0) : [];
  rs.byday = wd.length ? wd : [D.dow(startDay)];
  if (r.freq === 'DAILY' && r.interval === 1) rs.preset = 'daily';
  else if (r.freq === 'WEEKLY' && r.interval === 1 && wd.length === 5 && [0, 1, 2, 3, 4].every((x) => wd.includes(x))) rs.preset = 'weekdays';
  else if (r.freq === 'WEEKLY' && r.interval === 1 && wd.length <= 1 && (!wd.length || wd[0] === D.dow(startDay))) rs.preset = 'weekly';
  else if (r.freq === 'WEEKLY' && r.interval === 2 && wd.length <= 1 && (!wd.length || wd[0] === D.dow(startDay))) rs.preset = 'biweekly';
  else if (r.freq === 'MONTHLY' && r.interval === 1) rs.preset = 'monthly';
  else if (r.freq === 'YEARLY' && r.interval === 1) rs.preset = 'yearly';
  else rs.preset = 'custom';
  return rs;
}
export function composeRule(rs, startDay, allDay) {
  if (rs.preset === 'none') return null;
  if (rs.preset === 'raw') return rs.raw;
  let r;
  switch (rs.preset) {
    case 'daily': r = { freq: 'DAILY', interval: 1 }; break;
    case 'weekdays': r = { freq: 'WEEKLY', interval: 1, byday: ['MO', 'TU', 'WE', 'TH', 'FR'] }; break;
    case 'weekly': r = { freq: 'WEEKLY', interval: 1 }; break;
    case 'biweekly': r = { freq: 'WEEKLY', interval: 2 }; break;
    case 'monthly': r = { freq: 'MONTHLY', interval: 1 }; break;
    case 'yearly': r = { freq: 'YEARLY', interval: 1 }; break;
    default: r = { freq: rs.freq, interval: Math.max(1, rs.interval | 0 || 1) };
      if (rs.freq === 'WEEKLY') { const days = (rs.byday.length ? rs.byday : [D.dow(startDay)]).slice().sort((a, b) => a - b); r.byday = days.map((i) => D.RR_DAYS[i]); }
  }
  if (rs.endMode === 'count') r.count = Math.max(1, rs.count | 0 || 1);
  else if (rs.endMode === 'until') r.until = untilString(rs.endDay, allDay);
  return buildRule(r);
}

// ---- edytor ---------------------------------------------------------------------------------------------------------
const sw = (checked, onChange, id) => h('label', { class: 'switch' }, h('input', { type: 'checkbox', checked, id, onchange: (e) => onChange(e.target.checked) }), h('i'));

export function openEditor(ctx, { ev = null, draft = null, duplicateOf = null, heading = null, hint = null, onAdded = null } = {}) {
  let dr, isNew = !ev;
  if (draft) dr = { ...draft, reminders: { ...draft.reminders, list: [...draft.reminders.list] } };
  else if (duplicateOf) { dr = draftFromEvent(duplicateOf); dr.id = null; dr.rrule = null; }
  else if (ev) dr = draftFromEvent(ev);
  else dr = applyDefaultReminder(newDraft({ day: ctx.cursor() }));
  if (!dr.calId) dr.calId = defaultCalendar()?.id;
  let rs = ruleToState(dr.rrule, dr.startDay);
  let recTouched = false, recLoading = false, recLocked = false;
  const inst = !!(ev && ev.recurringId);
  const err = h('div', { class: 'form-err', role: 'alert' });

  { const sp = splitEmoji(dr.title); dr.title = sp.rest; var emo = emojiButton(sp.emoji); }
  const title = growTitle({ class: 'f-title', placeholder: 'Title', id: 'f-title', autocomplete: 'off', enterkeyhint: 'done', oninput: (e) => { dr.title = e.target.value; } }, dr.title);
  const timeCard = h('div', { class: 'card' });
  const repCard = h('div', { class: 'card' });
  const remCard = h('div', { class: 'card' });
  const colorRow = h('div', { class: 'swatches' });

  let multiDay = null;
  const syncTravelLater = () => queueMicrotask(() => { try { syncTravel(); } catch { /* jeszcze nie utworzone */ } });
  function renderTime() {
    syncTravelLater();
    timeCard.replaceChildren();
    timeCard.append(h('div', { class: 'row' }, h('label', { for: 'f-allday' }, 'All day'), sw(dr.allDay, (v) => {
      if (v) { dr.startDay = D.dayOf(dr.startMs); dr.endDay = Math.max(dr.startDay, D.dayOf(dr.endMs - 1)); }
      else { dr.startMs = D.msAt(dr.startDay, 9 * 60); dr.endMs = dr.startDay === dr.endDay ? D.msAt(dr.startDay, 10 * 60) : D.msAt(dr.endDay, 10 * 60); }
      dr.allDay = v; multiDay = null; renderTime(); renderRep();
    }, 'f-allday')));
    if (dr.allDay) {
      // jeden dzień: samo pole Date; kilka dni: Start i End (przycisk Multiple days / One day przełącza)
      if (multiDay == null) multiDay = dr.endDay > dr.startDay;
      const s = h('input', { type: 'date', id: 'f-start', value: D.isoDate(dr.startDay), onchange: (e) => { if (!e.target.value) return; const nd = D.dayFromIso(e.target.value); const len = multiDay ? dr.endDay - dr.startDay : 0; dr.startDay = nd; dr.endDay = nd + len; if (en) en.value = D.isoDate(dr.endDay); renderRep(); } });
      let en = null;
      if (multiDay) {
        en = h('input', { type: 'date', id: 'f-end', value: D.isoDate(dr.endDay), onchange: (e) => { if (!e.target.value) return; dr.endDay = D.dayFromIso(e.target.value); } });
        timeCard.append(h('div', { class: 'row' }, h('label', { for: 'f-start' }, 'Start'), s), h('div', { class: 'row' }, h('label', { for: 'f-end' }, 'End'), en),
          h('div', { class: 'row md' }, h('button', { type: 'button', class: 'link-btn', id: 'f-oneday', onclick: () => { multiDay = false; dr.endDay = dr.startDay; renderTime(); } }, 'One day')));
      } else {
        dr.endDay = dr.startDay;
        timeCard.append(h('div', { class: 'row' }, h('label', { for: 'f-start' }, 'Date'), s),
          h('div', { class: 'row md' }, h('button', { type: 'button', class: 'link-btn', id: 'f-multiday', onclick: () => { multiDay = true; dr.endDay = dr.startDay + 1; renderTime(); } }, 'Multiple days')));
      }
    } else {
      const dayIn = (id, ms, on) => h('input', { type: 'date', id, value: D.isoDate(D.dayOf(ms)), onchange: (e) => { if (e.target.value) on(D.dayFromIso(e.target.value)); } });
      const setS = (day, min) => { const dur = dr.endMs - dr.startMs; dr.startMs = D.msAt(day, min); dr.endMs = dr.startMs + dur; dr.startDay = D.dayOf(dr.startMs); sd.value = D.isoDate(D.dayOf(dr.startMs)); ed.value = D.isoDate(D.dayOf(dr.endMs)); st.set(D.minOf(dr.startMs)); et.set(D.minOf(dr.endMs)); renderRep(); };
      const setE = (day, min) => { dr.endMs = D.msAt(day, min); ed.value = D.isoDate(D.dayOf(dr.endMs)); et.set(D.minOf(dr.endMs)); };
      const sd = dayIn('f-start', dr.startMs, (d) => setS(d, D.minOf(dr.startMs)));
      const ed = dayIn('f-end', dr.endMs, (d) => setE(d, D.minOf(dr.endMs)));
      const st = timeBtn({ id: 'f-start-t', minutes: D.minOf(dr.startMs), title: 'Start', onPick: (m) => setS(D.dayOf(dr.startMs), m) });
      const et = timeBtn({ id: 'f-end-t', minutes: D.minOf(dr.endMs), title: 'End', onPick: (m) => setE(D.dayOf(dr.endMs), m) });
      timeCard.append(h('div', { class: 'row' }, h('label', { for: 'f-start' }, 'Start'), h('div', { class: 'inl dt' }, sd, st)), h('div', { class: 'row' }, h('label', { for: 'f-end' }, 'End'), h('div', { class: 'inl dt' }, ed, et)));
    }
  }
  function renderRep() {
    repCard.replaceChildren();
    if (recLoading) { repCard.append(h('div', { class: 'row' }, h('label', {}, 'Repeat'), h('span', { class: 'muted' }, 'Loading…'))); return; }
    if (recLocked) { repCard.append(h('div', { class: 'row' }, h('label', {}, 'Repeat'), h('span', { class: 'muted' }, 'Unavailable offline'))); return; }
    const sel = h('select', { id: 'f-rep', onchange: (e) => { rs.preset = e.target.value; recTouched = true; if (rs.preset === 'custom' && !rs.byday.length) rs.byday = [D.dow(dr.startDay)]; renderRep(); } },
      PRESETS.map(([v, l]) => h('option', { value: v, selected: rs.preset === v }, l)),
      rs.preset === 'raw' ? h('option', { value: 'raw', selected: true }, describeRule(rs.raw)) : null);
    repCard.append(h('div', { class: 'row' }, h('label', { for: 'f-rep' }, 'Repeat'), sel));
    if (rs.preset === 'custom') {
      repCard.append(h('div', { class: 'row' }, h('label', { for: 'f-int' }, 'Every'), h('div', { class: 'inl' },
        h('input', { type: 'number', id: 'f-int', min: 1, max: 99, value: rs.interval, class: 'num', oninput: (e) => { rs.interval = Math.max(1, +e.target.value || 1); recTouched = true; } }),
        h('select', { id: 'f-freq', onchange: (e) => { rs.freq = e.target.value; recTouched = true; renderRep(); } }, [['DAILY', 'days'], ['WEEKLY', 'weeks'], ['MONTHLY', 'months'], ['YEARLY', 'years']].map(([v, l]) => h('option', { value: v, selected: rs.freq === v }, l))))));
      if (rs.freq === 'WEEKLY') repCard.append(h('div', { class: 'row wd' }, D.WD_LETTER.map((l, i) => h('button', { type: 'button', class: `wdb ${rs.byday.includes(i) ? 'on' : ''}`, 'aria-pressed': rs.byday.includes(i), 'aria-label': D.WD[i], onclick: (e) => { rs.byday = rs.byday.includes(i) ? rs.byday.filter((x) => x !== i) : [...rs.byday, i]; recTouched = true; e.currentTarget.classList.toggle('on'); e.currentTarget.setAttribute('aria-pressed', rs.byday.includes(i)); } }, l))));
    }
    if (rs.preset !== 'none') {
      repCard.append(h('div', { class: 'row' }, h('label', { for: 'f-end-mode' }, 'End'), h('select', { id: 'f-end-mode', onchange: (e) => { rs.endMode = e.target.value; recTouched = true; renderRep(); } }, [['never', 'Never'], ['until', 'On date'], ['count', 'After a number of times']].map(([v, l]) => h('option', { value: v, selected: rs.endMode === v }, l)))));
      if (rs.endMode === 'until') repCard.append(h('div', { class: 'row' }, h('label', { for: 'f-until' }, 'Last day'), h('input', { type: 'date', id: 'f-until', value: D.isoDate(rs.endDay), onchange: (e) => { if (e.target.value) { rs.endDay = D.dayFromIso(e.target.value); recTouched = true; } } })));
      if (rs.endMode === 'count') repCard.append(h('div', { class: 'row' }, h('label', { for: 'f-count' }, 'Number of times'), h('input', { type: 'number', id: 'f-count', class: 'num', min: 1, max: 999, value: rs.count, oninput: (e) => { rs.count = Math.max(1, +e.target.value || 1); recTouched = true; } })));
    }
  }
  function renderRem() {
    remCard.replaceChildren();
    const seg = h('div', { class: 'seg' }, [['default', 'Default'], ['custom', 'Custom'], ['none', 'None']].map(([v, l]) => h('button', { type: 'button', class: dr.reminders.mode === v ? 'on' : '', 'data-mode': v, onclick: () => { dr.reminders.mode = v; if (v === 'custom' && !dr.reminders.list.length) dr.reminders.list = [10]; renderRem(); } }, l)));
    remCard.append(h('div', { class: 'row' }, h('label', {}, 'Reminders'), seg));
    if (dr.reminders.mode === 'default') {
      const dflt = (calById(dr.calId)?.defaultReminders || []).map((x) => x.minutes);
      remCard.append(h('div', { class: 'row sub' }, h('span', { class: 'muted' }, dflt.length ? 'From calendar: ' + dflt.map(remText).join(', ') : 'This calendar has no default reminders')));
    }
    if (dr.reminders.mode === 'custom') {
      for (const m of dr.reminders.list) remCard.append(h('div', { class: 'row rem' }, h('span', {}, remText(m)), h('button', { type: 'button', class: 'x', 'aria-label': 'Remove reminder', onclick: () => { dr.reminders.list = dr.reminders.list.filter((x) => x !== m); if (!dr.reminders.list.length) dr.reminders.mode = 'none'; renderRem(); } }, h('span', { html: ICON.close }))));
      if (dr.reminders.list.length < 5) remCard.append(h('div', { class: 'row' }, h('label', { for: 'f-addrem' }, 'Add'), h('select', { id: 'f-addrem', onchange: (e) => { const v = +e.target.value; if (!dr.reminders.list.includes(v)) dr.reminders.list = [...dr.reminders.list, v].sort((a, b) => a - b); renderRem(); } },
        h('option', { value: '' }, 'Choose…'), REM_OPTIONS.filter((m) => !dr.reminders.list.includes(m)).map((m) => h('option', { value: m }, remText(m))))));
    }
  }
  function renderColors() {
    colorRow.replaceChildren();
    const calc = calById(dr.calId)?.backgroundColor || '#4f8cff';
    // kolory wydarzeń to stała paleta Google Kalendarza (11 kolorów); pierwszy = kolor kalendarza
    const name = (id) => GCOLOR_NAMES[id] || `Color ${id}`;
    const mark = (on) => (on ? { html: ICON.check } : {});
    colorRow.append(h('button', { type: 'button', class: `sw ${!dr.colorId ? 'on' : ''}`, 'aria-label': 'Calendar color', 'aria-pressed': String(!dr.colorId), style: { background: calc }, onclick: () => { dr.colorId = null; renderColors(); }, ...mark(!dr.colorId) }));
    for (const [id, c] of Object.entries(S.colors.event || {})) colorRow.append(h('button', { type: 'button', class: `sw ${dr.colorId === id ? 'on' : ''}`, 'aria-label': name(id), 'aria-pressed': String(dr.colorId === id), style: { background: c.background }, onclick: () => { dr.colorId = id; renderColors(); }, ...mark(dr.colorId === id) }));
    colorRow.append(h('div', { class: 'sw-name' }, dr.colorId ? name(dr.colorId) : `Calendar color (${calName(calById(dr.calId)) || 'default'})`));
  }
  const calOpts = isNew || !inst ? writableCals() : writableCals().filter((c) => c.id === dr.calId);
  const calSel = h('select', { id: 'f-cal', disabled: inst, onchange: (e) => { dr.calId = e.target.value; renderColors(); renderRem(); dot.style.background = calById(dr.calId)?.backgroundColor; } }, grouped(h, calOpts, (c) => c.id, (c) => h('option', { value: c.id, selected: c.id === dr.calId }, calName(c))));
  const dot = h('i', { class: 'dot sm', style: { background: calById(dr.calId)?.backgroundColor || '#888' } });
  // czas dojazdu: blok przed wydarzeniem na siatce (tylko wydarzenia z godziną)
  const TRAVEL = [0, 5, 10, 15, 20, 30, 45, 60, 90, 120];
  const tLabel = (m) => (m ? (m < 60 ? `${m} min` : m % 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m / 60} h`) : 'None');
  // własny czas: godziny 0–12 i minuty co 5
  const ch = h('select', { id: 'f-travel-h', 'aria-label': 'Hours' }, Array.from({ length: 13 }, (_, i) => h('option', { value: i }, `${i} h`)));
  const cm = h('select', { id: 'f-travel-m', 'aria-label': 'Minutes' }, Array.from({ length: 12 }, (_, i) => h('option', { value: i * 5 }, `${i * 5} min`)));
  const customRow = h('div', { class: 'row travel-custom' }, h('label', {}, 'Custom'), h('div', { class: 'inl' }, ch, cm));
  const onCustom = () => { dr.travel = (+ch.value) * 60 + (+cm.value); };
  ch.addEventListener('change', onCustom); cm.addEventListener('change', onCustom);
  const travelSel = h('select', { id: 'f-travel' });
  const fillTravel = () => {
    const cur = dr.travel || 0, isPreset = TRAVEL.includes(cur);
    travelSel.replaceChildren(...TRAVEL.map((m) => h('option', { value: m, selected: isPreset && cur === m }, tLabel(m))),
      h('option', { value: 'custom', selected: !isPreset }, isPreset ? 'Custom…' : `Custom: ${tLabel(cur)}`));
    customRow.hidden = isPreset;
    ch.value = String(Math.min(12, Math.floor(cur / 60))); cm.value = String(Math.round((cur % 60) / 5) * 5 % 60);
  };
  travelSel.addEventListener('change', () => {
    if (travelSel.value === 'custom') { customRow.hidden = false; if (TRAVEL.includes(dr.travel || 0) && !dr.travel) { ch.value = '3'; cm.value = '0'; } onCustom(); }
    else { dr.travel = +travelSel.value; customRow.hidden = true; }
  });
  fillTravel();
  const travelRow = h('div', { class: 'row travel-row' }, h('label', { for: 'f-travel' }, 'Travel time'), travelSel);
  const syncTravel = () => { travelRow.hidden = !!dr.allDay; customRow.hidden = !!dr.allDay || TRAVEL.includes(dr.travel || 0) && travelSel.value !== 'custom'; };
  const loc = h('input', { type: 'text', id: 'f-loc', placeholder: 'Location', value: dr.location, autocomplete: 'off', oninput: (e) => { dr.location = e.target.value; } });
  // obraz tła: wybór z telefonu, zmniejszenie i kompresja w locie, zapis w ukrytym folderze aplikacji na Dysku Google
  const imgInput = h('input', { type: 'file', accept: 'image/*', id: 'f-img-file', hidden: true });
  const imgPrev = h('div', { class: 'img-prev' });
  const imgBtn = h('button', { type: 'button', class: 'pill-btn', id: 'f-img' });
  const imgDel = h('button', { type: 'button', class: 'pill-btn danger', id: 'f-img-del', onclick: () => { dr.bgImage = null; paintImg(); } }, 'Remove');
  const imgCard = h('div', { class: 'card img-card' }, h('div', { class: 'row col' }, h('label', {}, 'Background image'), imgPrev, h('div', { class: 'img-btns' }, imgBtn, imgDel)), imgInput);
  let imgBusy = false;
  function paintImg() {
    imgBtn.textContent = imgBusy ? 'Uploading…' : dr.bgImage ? 'Change image' : 'Choose image';
    imgBtn.disabled = imgBusy; imgDel.hidden = !dr.bgImage || imgBusy;
    imgPrev.hidden = !dr.bgImage; imgPrev.style.backgroundImage = '';
    if (dr.bgImage) { const set = (u) => { if (u) imgPrev.style.backgroundImage = `url("${u}")`; }; const n = imageUrlNow(dr.bgImage); if (n) set(n); else eventImageUrl(dr.bgImage).then(set); }
  }
  imgBtn.addEventListener('click', () => {
    imgInput.click();
  });
  imgInput.addEventListener('change', async () => {
    const f = imgInput.files?.[0]; imgInput.value = ''; if (!f) return;
    imgBusy = true; paintImg();
    try { const small = await shrinkImage(f); dr.bgImage = await uploadImage(small); toast(`Image added (${Math.round(small.size / 1024)} KB, on this phone)`); }
    catch (e) { toast(e?.message || 'Could not add the image', { kind: 'error' }); }
    imgBusy = false; paintImg();
  });
  paintImg();
  const notes = notesField({ id: 'f-notes', placeholder: 'Notes', rows: 4 }, dr.notes, (v) => { dr.notes = v; });

  const body = h('div', { class: 'editor' },
    hint ? h('div', { class: 'conv-hint' }, hint) : null,
    h('div', { class: 'card' }, h('div', { class: 'row tl ev-tl' }, emo.el, title)),
    timeCard, repCard,
    h('div', { class: 'card' }, h('div', { class: 'row' }, h('label', { for: 'f-cal' }, 'Calendar'), h('div', { class: 'inl' }, dot, calSel)), h('div', { class: 'row' }, h('span', { class: 'ic', html: ICON.pin }), loc), travelRow, customRow),
    remCard,
    gradientPicker(dr.grad, (g) => { dr.grad = g; }, 'f-grad'),
    h('div', { class: 'card' }, h('div', { class: 'row col' }, h('label', {}, 'Color'), colorRow)),
    h('div', { class: 'card' }, notes),
    err,
    ev && canEdit(ev) ? h('button', { class: 'btn danger wide', id: 'btn-del', onclick: async () => { if (await deleteFlow(ev, ctx)) s.close(); } }, h('span', { html: ICON.trash }), 'Delete event') : null);

  let saving = false;
  async function save() {
    if (saving) return; // drugie tapnięcie w trakcie zapisu nie może zapisać ani utworzyć wydarzenia drugi raz
    saving = true;
    try { await saveInner(); } finally { saving = false; }
  }
  async function saveInner() {
    err.textContent = '';
    if (!dr.calId) { err.textContent = 'No calendar with write access.'; return; }
    if (dr.allDay ? dr.endDay < dr.startDay : dr.endMs < dr.startMs) { err.textContent = 'End cannot be before start.'; return; }
    if (!dr.allDay && dr.endMs === dr.startMs) dr.endMs = dr.startMs + 15 * 60000;
    dr.title = withEmoji(emo.get(), title.value.trim());
    dr.rrule = recLoading || recLocked ? null : composeRule(rs, dr.startDay, dr.allDay);
    dr.rruleChanged = recTouched || isNew;
    if (isNew) {
      const nev = await createEvent(dr);
      s.close(); if (onAdded) onAdded(nev); else toast(`Added: ${dr.title || '(No title)'}`);
      ctx.afterSave?.(dr);
      return;
    }
    let scope = 'this';
    if (inst) { scope = await askScope('Save changes to the series?', { recChanged: dr.rruleChanged }); if (!scope) return; }
    try { await updateEvent(ev, dr, scope); } catch (e) { err.textContent = e.message; return; }
    s.close(); toast('Changes saved'); ctx.afterSave?.(dr);
  }
  const s = sheet({ whoosh: true,
    title: heading || (isNew ? 'New event' : 'Edit'), body, tall: true, modal: true, cls: 'editor-sheet',
    left: { label: 'Cancel', onClick: (a) => a.close(), attrs: { id: 'btn-cancel' } },
    right: { label: isNew ? 'Add' : 'Save', onClick: save, attrs: { id: 'btn-save' } },
  });
  renderTime(); renderRep(); renderRem(); renderColors();
  if (inst) {
    const m = cachedMaster(ev);
    const apply = (rec) => { const line = (rec || []).find((x) => /^RRULE:/i.test(x)); dr.rruleExtra = (rec || []).filter((x) => x !== line); rs = ruleToState(line || null, ev.startDay); recLoading = false; renderRep(); };
    if (m) apply(m.recurrence);
    else { recLoading = true; renderRep(); getMaster(ev).then((mm) => apply(mm.recurrence)).catch(() => { recLoading = false; recLocked = true; renderRep(); }); }
  }
  if (isNew && !draft) setTimeout(() => title.focus(), 320);
  return s;
}

// ---- szybkie dodawanie ------------------------------------------------------------------------------------------------
export function applyDefaultReminder(dr) {
  const r = S.settings.defaultReminder;
  if (typeof r === 'number') dr.reminders = { mode: 'custom', list: [r] };
  else if (r === 'none') dr.reminders = { mode: 'none', list: [] };
  return dr;
}
export function draftFromParse(p, calId) {
  const dr = newDraft({ day: p.startDay, calId });
  dr.title = p.title; dr.location = p.location; dr.allDay = p.allDay;
  if (p.allDay) { dr.startDay = p.startDay; dr.endDay = p.endDay; dr.startMs = D.msAt(p.startDay, 9 * 60); dr.endMs = D.msAt(p.startDay, 10 * 60); }
  else { dr.startDay = p.startDay; dr.startMs = D.msAt(p.startDay, p.startMin); dr.endMs = D.msAt(p.endDay, p.endMin); dr.endDay = p.startDay; }
  if (p.reminders.length) dr.reminders = { mode: 'custom', list: p.reminders.slice(0, 5) }; else applyDefaultReminder(dr);
  dr.rrule = p.rrule; dr.rruleChanged = true;
  return dr;
}
const SR = typeof window !== 'undefined' && (window.SpeechRecognition || window.webkitSpeechRecognition);
export function describeParse(p) {
  const y = D.ymd(p.startDay).y !== D.ymd(D.today()).y;
  const rel = D.relDayLabel(p.startDay);
  const dayTxt = rel ? `${rel}, ${D.ymd(p.startDay).d} ${D.MONTHS_GEN[D.ymd(p.startDay).mo - 1]}` : D.fmtDayLong(p.startDay, y);
  if (p.allDay) return p.endDay > p.startDay ? `${D.fmtDayShort(p.startDay)} – ${D.fmtDayShort(p.endDay, y)} · all day` : `${dayTxt} · all day`;
  return `${dayTxt} · ${D.fmtTime(p.startMin)}–${D.fmtTime(p.endMin)}${p.endDay !== p.startDay ? ' (+1 d)' : ''}`;
}

export function openQuickAdd(ctx, { day = null, text = '' } = {}) {
  const now = () => ({ day: D.today(), min: D.nowMin() });
  const cursorDay = day ?? ctx.cursor();
  let calChoice = null; // ręczny wybór kalendarza
  let listening = null;
  const input = h('input', { type: 'text', id: 'qa-input', class: 'qa-input', placeholder: 'e.g. Lunch with Anna tomorrow at 2pm', value: text, autocomplete: 'off', autocapitalize: 'sentences', enterkeyhint: 'done', 'aria-label': 'New event' });
  const preview = h('div', { class: 'qa-preview', id: 'qa-preview' });
  const calSel = h('select', { id: 'qa-cal', 'aria-label': 'Calendar', onchange: (e) => { calChoice = e.target.value; update(); } }, grouped(h, writableCals(), (c) => c.id, (c) => h('option', { value: c.id }, calName(c))));
  let parsed = null;
  function update() {
    parsed = parseQuick(input.value, now(), { defaultDay: cursorDay, calendars: S.calendars.filter((c) => c.accessRole === 'owner' || c.accessRole === 'writer') });
    const calId = calChoice || parsed.calId || defaultCalendar()?.id;
    calSel.value = calId;
    const c = calById(calId);
    preview.replaceChildren(...[
      h('div', { class: 'qp-title' }, h('i', { class: 'dot', style: { background: c?.backgroundColor || '#888' } }), parsed.title || h('span', { class: 'muted' }, 'Title')),
      h('div', { class: 'qp-line', id: 'qp-when' }, h('span', { html: ICON.day }), describeParse(parsed)),
      parsed.rrule ? h('div', { class: 'qp-line' }, h('span', { html: ICON.repeat }), describeRule(parsed.rrule)) : null,
      parsed.location ? h('div', { class: 'qp-line' }, h('span', { html: ICON.pin }), parsed.location) : null,
      parsed.reminders.length ? h('div', { class: 'qp-line' }, h('span', { html: ICON.bell }), parsed.reminders.map(remText).join(', ')) : null].filter(Boolean));
    return calId;
  }
  let adding = false;
  async function add(more) {
    if (adding) return;
    adding = true;
    try { await addInner(more); } finally { adding = false; }
  }
  async function addInner(more) {
    if (more && (!input.value.trim() || !parsed.title)) { s.close(); setTimeout(() => openEditor(ctx, { draft: { ...applyDefaultReminder(newDraft({ day: cursorDay })), calId: calChoice || undefined } }), 240); return; }
    if (!input.value.trim() || !parsed.title) { toast('Enter an event title', { kind: 'error' }); input.focus(); return; }
    const calId = update();
    const dr = draftFromParse(parsed, calId);
    if (more) { s.close(); setTimeout(() => openEditor(ctx, { draft: dr }), 240); return; }
    await createEvent(dr);
    s.close(); toast(`Added: ${dr.title}`, { action: { label: 'Show', fn: () => ctx.goDay(dr.startDay) } });
    ctx.afterSave?.(dr);
  }
  input.addEventListener('input', update);
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); add(false); } });
  const mic = SR ? h('button', { type: 'button', class: 'mic', id: 'qa-mic', 'aria-label': 'Dictate', onclick: () => toggleMic() }, h('span', { html: ICON.mic })) : null;
  function toggleMic() {
    if (listening) { listening.stop(); return; }
    const r = new SR(); r.lang = 'en-GB'; r.interimResults = true; r.continuous = false; r.maxAlternatives = 1;
    r.onresult = (e) => { input.value = Array.from(e.results).map((x) => x[0].transcript).join(' ').trim(); update(); };
    r.onend = () => { listening = null; mic.classList.remove('on'); };
    r.onerror = (e) => { listening = null; mic.classList.remove('on'); toast(e.error === 'not-allowed' ? 'Microphone permission denied. You can dictate with the microphone on the iOS keyboard.' : 'Could not recognise speech. Try dictating with the keyboard microphone.', { kind: 'error' }); };
    try { r.start(); listening = r; mic.classList.add('on'); } catch { /* już trwa */ }
  }
  const body = h('div', { class: 'qa' },
    h('div', { class: 'qa-field' }, input, mic),
    preview,
    h('div', { class: 'qa-row' }, h('label', { for: 'qa-cal' }, 'Calendar'), calSel),
    h('p', { class: 'qa-hint' }, 'Type or dictate, e.g. “Dentist on Friday at 9”, “Gym every Tuesday and Thursday at 6pm”, “Holiday from 22 to 28 December”. Extras: “remind me 30 minutes before”, “@ place”, “#calendar”.'),
    h('div', { class: 'qa-actions' },
      h('button', { class: 'btn', id: 'qa-more', onclick: () => add(true) }, 'More options…'),
      h('button', { class: 'btn primary', id: 'qa-add', onclick: () => add(false) }, 'Add')));
  const s = sheet({ title: 'New event', body, cls: 'quick', left: { label: 'Cancel', onClick: (a) => a.close() }, onClose: () => { try { listening?.abort(); } catch { /* */ } } });
  update();
  setTimeout(() => input.focus(), 320);
  return s;
}
