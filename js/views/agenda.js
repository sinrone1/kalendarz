// Widok agendy: ciągła lista dni z wydarzeniami, doładowywana podczas przewijania.
import * as D from '../dates.js?v=20261222172200';
import { S, agendaForDay, ensureRange } from '../store.js?v=20261222172200';
import { h, createFader } from '../ui.js?v=20261222172200';
import { agendaRow } from './month.js?v=20261222172200';

export function createAgenda(ctx, anchor) {
  const el = h('div', { class: 'page agenda' });
  const scroller = h('div', { class: 'scroller' });
  el.append(scroller);
  let from = anchor, to = anchor + 30;
  ensureRange(from - 1, to);
  const fade = createFader();
  function paint() { paintNow(); fade(scroller.querySelectorAll('.ag-day, .ag-row'), (e) => { const d = e.parentElement.dataset.day; return e.classList.contains('ag-day') ? [`h|${d}`] : [`${d}|${e.dataset.key}`, `${d}|${e.textContent}`]; }); }
  function paintNow() {
    const keepBottom = scroller.scrollHeight - scroller.scrollTop;
    const today = D.today();
    scroller.replaceChildren();
    scroller.append(h('button', { class: 'ag-more', onclick: () => { from -= 14; ensureRange(from, to); const before = scroller.scrollHeight - scroller.scrollTop; paint(); scroller.scrollTop = scroller.scrollHeight - before; } }, 'Earlier events'));
    let any = false;
    for (let d = from; d <= to; d++) {
      const items = agendaForDay(d);
      if (!items.length && d !== today) continue;
      any = any || items.length > 0;
      const rel = D.relDayLabel(d);
      const sec = h('section', { class: `ag-sec ${d === today ? 'today' : ''}`, dataset: { day: d } },
        h('div', { class: 'ag-day sticky' }, h('b', {}, rel ? `${rel}, ` : ''), D.fmtDayShort(d, true)));
      if (!items.length) sec.append(h('div', { class: 'empty' }, 'No events'));
      for (const it of items) sec.append(agendaRow(ctx, it, d));
      scroller.append(sec);
    }
    if (!any) scroller.append(h('div', { class: 'empty big' }, 'No events in this period'));
    void keepBottom;
  }
  scroller.addEventListener('scroll', () => {
    if (scroller.scrollTop + scroller.clientHeight > scroller.scrollHeight - 500) {
      to += 30; ensureRange(from, to); const st = scroller.scrollTop; paint(); scroller.scrollTop = st;
    }
  }, { passive: true });
  paint();
  return { el, paint, kind: 'agenda', anchor, scroller, getScroll: () => scroller.scrollTop, setScroll: (v) => { scroller.scrollTop = v; }, scrollToDefault() { scroller.scrollTop = scroller.querySelector('.ag-more')?.offsetHeight || 0; }, destroy() {} };
}
