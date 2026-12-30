// Zamiana zadania na wydarzenie i odwrotnie. Google nie ma takiej operacji: otwieramy wypełniony edytor, po „Add” powstaje nowa pozycja, a stara jest usuwana (z Undo).
import * as D from './dates.js?v=20261230140825';
import { S, newDraft, deleteEvent, evColor, getMaster, flush } from './store.js?v=20261230140825';
import { T, childrenOf, deleteTask, flushTasks, isTmp, parseNotes, UNDO_MS } from './tasks.js?v=20261230140825';
import { toast, actionSheet } from './ui.js?v=20261230140825';
import { openEditor, applyDefaultReminder } from './sheets.js?v=20261230140825';
import { openTaskEditor } from './tasksheets.js?v=20261230140825';
import { parseRule, buildRule, countBefore } from './rrule.js?v=20261230140825';

const rgb = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
function nearestColorId(hex) { // wydarzenia mają stałą paletę Google: bierzemy najbliższy kolor
  if (!/^#[0-9a-f]{6}$/i.test(hex || '')) return null;
  const a = rgb(hex); let best = null, bd = Infinity;
  for (const [id, c] of Object.entries(S.colors.event || {})) { const b = rgb(c.background), d = a.reduce((s, v, i) => s + (v - b[i]) ** 2, 0); if (d < bd) { bd = d; best = id; } }
  return best;
}
const plain = (s) => { // opis wydarzenia bywa HTML-em z Kalendarza Google, notatka zadania jest zwykłym tekstem
  if (!/<\/?[a-z][^>]*>/i.test(s || '')) return s || '';
  const doc = new DOMParser().parseFromString(s.replace(/<br\s*\/?>/gi, '\n').replace(/<\/(p|div|li)>/gi, '\n'), 'text/html');
  return doc.body.textContent.trim();
};
const joinNotes = (...a) => a.filter(Boolean).join('\n\n');

// ---- zadanie → wydarzenie (st: stan z otwartego edytora zadania, razem z niezapisanymi zmianami)
export function taskToEvent(ctx, task, st) {
  const kids = childrenOf(task);
  const day = st.due ?? D.today(), timed = st.due != null && st.time != null;
  const dr = applyDefaultReminder(newDraft({ day, allDay: !timed, startMin: timed ? st.time : undefined, endMin: timed ? (st.end ?? Math.min(1440, st.time + 30)) : undefined }));
  dr.title = st.title; dr.rrule = st.due != null ? st.rep || null : null;
  dr.colorId = nearestColorId(st.color);
  dr.grad = st.color && st.grad ? `${st.color.slice(1)}-${st.grad}` : null;
  dr.notes = joinNotes(st.notes, kids.map((k) => `${k.done ? '☑' : '☐'} ${k.title}${k.notes ? '\n   ' + k.notes.replace(/\n/g, '\n   ') : ''}`).join('\n'), (st.tags || []).map((t) => '#' + t).join(' '));
  openEditor(ctx, {
    draft: dr, heading: 'Task → Event',
    hint: 'The task is deleted after you tap Add. ' + (st.p ? 'Events have no priority, so it is not kept. ' : '') + (kids.length ? 'Subtasks are listed in the notes.' : ''),
    onAdded: async (nev) => {
      const sent = () => !S.queue.some((q) => q.type === 'insert' && q.id === nev.id);
      if (navigator.onLine) for (let i = 0; i < 3 && !sent(); i++) { const f = await flush().catch(() => null); if (!f || f.stalled) break; }
      if (!S.events.get(nev.key)) { toast('Could not create the event. The task was kept.', { kind: 'error' }); return; }
      const cur = T.tasks.find((x) => x.listId === task.listId && x.id === task.id) || task;
      const undo = deleteTask(cur, sent() ? {} : { needsEvent: nev.id }); // offline: zadanie zniknie dopiero, gdy Google przyjmie wydarzenie
      toast('Converted to event', { ms: UNDO_MS, action: { label: 'Undo', fn: async () => { undo(); await deleteEvent(S.events.get(nev.key) || nev, 'all'); ctx.refresh?.(); } } });
    },
  });
}

// ---- wydarzenie → zadanie; zwraca false, gdy ktoś się wycofał
export async function eventToTask(ctx, ev, close) {
  if (!T.lists.length) { toast('No projects. Sync tasks or add a project.', { kind: 'error' }); return; }
  let scope = 'this', rep = null;
  if (ev.recurringId) {
    scope = await actionSheet({ title: 'Convert to task', message: 'This event is part of a series.', actions: [{ label: 'This event only', value: 'this' }, { label: 'This and following events', value: 'following' }] });
    if (!scope) return;
    if (scope === 'following') {
      try {
        const m = await getMaster(ev), rule = (m.recurrence || []).find((x) => /^RRULE:/i.test(x));
        if (rule) {
          const r = parseRule(rule); rep = rule;
          if (r.count) { // zostaje tyle powtórzeń, ile jeszcze było przed nami
            const ms = m.start.date ? D.dayFromIso(m.start.date) : D.dayOf(Date.parse(m.start.dateTime));
            rep = buildRule({ ...r, count: Math.max(1, r.count - countBefore(rule, ms, ev.startDay)) });
          }
          if (!/^RRULE:/i.test(rep)) rep = 'RRULE:' + rep;
        }
      } catch (e) { toast(e.message, { kind: 'error' }); return; }
    }
  }
  const lost = [];
  if (!ev.allDay && ev.travel) lost.push('travel time');
  if (ev.allDay && ev.endDay > ev.startDay) lost.push('end date');
  if (ev.raw?.reminders?.overrides?.length) lost.push('custom reminders');
  if (ev.raw?.attendees?.length) lost.push('guests');
  const own = ev.colorId || ev.grad;
  const g = ev.grad ? ev.grad.split('-') : null;
  const time = ev.allDay ? null : D.minOf(ev.s);
  const end = ev.allDay ? null : ev.endDay > ev.startDay ? 1440 : D.minOf(ev.e);
  const notes = joinNotes(parseNotes(plain(ev.notes)).notes, ev.location ? '📍 ' + ev.location : '', ev.meet && !String(ev.notes || '').includes(ev.meet) ? ev.meet : '');
  close();
  setTimeout(() => openTaskEditor(ctx, {
    preset: { title: ev.title || '', notes, due: ev.startDay, time, end: end > time ? end : null, color: own ? evColor(ev) : null, grad: g ? `${g[1]}-${g[2]}` : null, rep },
    heading: 'Event → Task',
    hint: `The event is deleted after you tap Add. ${lost.length ? `Not kept: ${lost.join(', ')}.` : ''}`,
    onAdded: async (nt) => {
      // najpierw zadanie musi dotrzeć do Google (albo czekać w kolejce offline), dopiero potem znika wydarzenie
      if (navigator.onLine) for (let i = 0; i < 2 && isTmp(nt.id) && T.queue.some((q) => q.tmp === nt.id); i++) await flushTasks();
      if (isTmp(nt.id) && !T.queue.some((q) => q.tmp === nt.id)) { toast('Could not create the task. The event was kept.', { kind: 'error', ms: 9000 }); return; }
      try {
        const undo = await deleteEvent(ev, scope);
        ctx.refresh?.();
        toast('Converted to task', undo ? { ms: UNDO_MS, action: { label: 'Undo', fn: async () => { await undo(); deleteTask(T.tasks.find((x) => x.listId === nt.listId && x.id === nt.id) || nt); ctx.refresh?.(); } } } : {});
      } catch (e) { toast(`The task was added, but the event could not be deleted: ${e.message}`, { kind: 'error', ms: 9000 }); }
    },
  }), 240);
}
