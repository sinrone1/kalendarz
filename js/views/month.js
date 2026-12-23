import { sound } from '../sound.js?v=20261223121543';
// Widok miesiąca: siatka 6×7 (poniedziałek pierwszy) + lista wydarzeń zaznaczonego dnia pod spodem.
import * as D from '../dates.js?v=20261223121543';
import { S, dayData, agendaForDay, evColor, calById, calName } from '../store.js?v=20261223121543';
import { listById } from '../tasks.js?v=20261223121543';
import { h, createFader, taskDot, bindPointer, rgba, lighten, onColor } from '../ui.js?v=20261223121543';

export function agendaRow(ctx, item, day) {
  const { ev } = item;
  const c = evColor(ev);
  const cal = calById(ev.calId);
  let when;
  if (ev.task) when = [h('b', {}, ev.task.time != null ? D.fmtTime(ev.task.time) : 'task'), h('span', {}, ev.task.skip ? "won't do" : ev.done ? 'done' : '')];
  else if (item.allDay) { const span = ev.e - ev.s; when = [h('b', {}, 'all day'), span > 1 ? h('span', {}, `day ${day - ev.s + 1}/${span}`) : null]; }
  else {
    const a = item.cont ? '00:00' : D.fmtTime(item.a), b = ev.endDay > day ? '' : D.fmtTime(item.b === 1440 ? 0 : item.b);
    when = [h('b', {}, a), h('span', {}, b)];
  }
  return h('button', { class: `ag-row ${ev.task ? 'task' : ''} ${ev.done ? 'done' : ''}`, dataset: { key: ev.key }, onclick: () => ctx.openEvent(ev) },
    h('div', { class: 'when' }, when), h('i', { class: 'bar', style: { background: c } }),
    h('div', { class: 'what' }, h('div', { class: 'tt' }, ev.task?.p && !ev.done ? taskDot(ev) : null, ev.title || '(No title)'),
      h('div', { class: 'sub' }, ev.task ? [ev.late && ev.task.due < day ? h('span', { class: 'late-t' }, `Due today · from ${D.fmtDayShort(ev.task.due).replace(/^\S+ /, '')}`) : ev.late ? h('span', { class: 'late-t' }, 'Due today') : null, ev.late ? ' · ' : null, listById(ev.task.listId)?.title || ''] : [ev.location, calName(cal)].filter(Boolean).join(' · '))),
    ev.recurringId ? h('span', { class: 'rep', title: 'Recurring' }, '↻') : null);
}

export function createMonth(ctx, anchor) {
  const days = D.monthGrid(anchor);
  const month = D.ymd(anchor).mo;
  const el = h('div', { class: 'page month' });
  const head = h('div', { class: 'm-head' }, D.WD_SHORT.map((s) => h('span', {}, s.replace('.', ''))));
  const grid = h('div', { class: 'm-grid' });
  const list = h('div', { class: 'm-list' });
  el.append(head, grid); // bez listy dnia pod siatką: miesiąc zajmuje cały ekran, lista jest w zakładce Agenda
  let lpTimer = null;

  const fade = createFader(); let fit = 0; // ile wierszy mieści się w dniu; zmiana układu to nie nowe dane
  function paint() { paintNow(); fade(grid.querySelectorAll('.pill:not(.more)'), (e) => [`${e.closest('.cell').dataset.day}|${e.textContent}`], fit); }
  function paintNow() {
    const sel = ctx.cursor(), today = D.today();
    const cellH = grid.clientHeight ? grid.clientHeight / 6 : 62;
    const max = Math.max(1, Math.floor((cellH - 22) / 13)); fit = max;
    grid.replaceChildren();
    for (const d of days) {
      const dd = dayData(d);
      const items = [...dd.allDay.map((ev) => ({ ev, all: true })), ...dd.timed.map((t) => ({ ev: t.ev }))];
      const cell = h('button', { class: `cell ${D.ymd(d).mo !== month ? 'out' : ''} ${d === today ? 'today' : ''} ${d === sel ? 'sel' : ''} ${D.dow(d) >= 5 ? 'we' : ''}`, dataset: { day: d }, 'aria-label': D.fmtDayLong(d) + (items.length ? `, ${items.length} events` : '') },
        h('span', { class: 'dn' }, D.ymd(d).d === 1 ? `${D.ymd(d).d} ${D.MONTHS_GEN[D.ymd(d).mo - 1].slice(0, 3)}` : D.ymd(d).d));
      const pills = h('div', { class: 'pills' });
      const shown = items.length > max ? max - 1 : items.length;
      for (const it of items.slice(0, Math.max(0, shown))) {
        const c = evColor(it.ev);
        pills.append(it.ev.task ? h('span', { class: `pill all task ${it.ev.done ? 'done' : ''}`, style: { '--c': c } }, taskDot(it.ev), (it.ev.task.time != null ? D.fmtTime(it.ev.task.time) + ' ' : '') + it.ev.title) : it.all ? h('span', { class: 'pill all', style: { '--c': c, '--fg': onColor(c), background: rgba(c, 0.85) } }, it.ev.title)
          : h('span', { class: 'pill' }, h('i', { style: { background: c } }), h('em', {}, it.ev.title)));
      }
      if (items.length > shown) pills.append(h('span', { class: 'pill more' }, `+${items.length - shown}`));
      cell.append(pills);
      grid.append(cell);
    }
    // lista dnia
    list.replaceChildren();
    const rel = D.relDayLabel(sel);
    list.append(h('div', { class: 'ag-day sticky' }, h('b', {}, rel ? `${rel}, ` : ''), D.fmtDayShort(sel, true)));
    const items = agendaForDay(sel);
    if (!items.length) list.append(h('div', { class: 'empty' }, 'No events'));
    for (const it of items) list.append(agendaRow(ctx, it, sel));
  }
  let pending = null;
  bindPointer(grid, {
    down(pt, e) {
      const cell = e.target.closest?.('.cell'); if (!cell) return false;
      pending = { day: +cell.dataset.day, pt, done: false };
      lpTimer = setTimeout(() => { if (pending && !pending.done) { pending.done = true; sound('pick'); if (navigator.vibrate) navigator.vibrate(8); ctx.createAt(pending.day, null); } }, 480);
    },
    move(pt) { if (pending && Math.hypot(pt.x - pending.pt.x, pt.y - pending.pt.y) > 8) { clearTimeout(lpTimer); pending.done = true; } },
    up() {
      clearTimeout(lpTimer);
      if (pending && !pending.done) { const d = pending.day; if (d === ctx.cursor()) ctx.goDay(d); else ctx.selectDay(d); }
      pending = null;
    },
    cancel() { clearTimeout(lpTimer); pending = null; },
  });
  paint();
  const onResize = () => paint();
  window.addEventListener('resize', onResize);
  return { el, paint, kind: 'month', anchor, getScroll: () => list.scrollTop, setScroll: (v) => { list.scrollTop = v; }, scrollToDefault() {}, destroy() { window.removeEventListener('resize', onResize); clearTimeout(lpTimer); } };
}
