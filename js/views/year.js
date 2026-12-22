// Widok roku: 12 miesięcy na jednym ekranie. Im więcej zaplanowane, tym mocniejsze tło dnia. Stuknięcie w miesiąc go otwiera.
import * as D from '../dates.js?v=20261222204750';
import { dayData } from '../store.js?v=20261222204750';
import { h, bindPointer } from '../ui.js?v=20261222204750';

export function createYear(ctx, anchor) {
  const y = D.ymd(anchor).y, el = h('div', { class: 'page year' }), grid = h('div', { class: 'y-grid' }), cells = new Map(), names = [];
  for (let mo = 1; mo <= 12; mo++) {
    const first = D.dayFromYmd(y, mo, 1), len = D.addMonths(first, 1) - first, days = h('div', { class: 'y-days' });
    for (let i = 0; i < len; i++) {
      const d = first + i, c = h('i', { style: i ? {} : { gridColumnStart: D.dow(d) + 1 } }, i + 1);
      cells.set(d, c); days.append(c);
    }
    const name = h('b', {}, D.MONTHS[mo - 1].slice(0, 3)); names.push(name);
    grid.append(h('button', { type: 'button', class: 'y-mo', 'data-mo': mo, 'aria-label': `${D.MONTHS[mo - 1]} ${y}`, onkeydown: (e) => { if (e.key === 'Enter') ctx.openMonth(first, e.currentTarget); } }, name, days));
  }
  el.append(grid);
  function paint() { // zmieniają się tylko klasy, więc dochodzące wydarzenia pojawiają się łagodnie (przejście w CSS)
    const t = D.today(), now = D.ymd(t);
    for (const [d, c] of cells) {
      const x = dayData(d), n = x.allDay.length + x.timed.length;
      const k = `${n ? (n < 3 ? 'n1' : n < 6 ? 'n2' : 'n3') : ''} ${D.dow(d) >= 5 ? 'we' : ''} ${d === t ? 'today' : ''}`;
      if (c.className !== k) c.className = k;
    }
    names.forEach((n, i) => { n.className = y === now.y && i + 1 === now.mo ? 'cur' : ''; });
  }
  let p = null;
  bindPointer(grid, {
    down(pt, e) { const b = e.target.closest?.('.y-mo'); if (!b) return false; p = { b, x: pt.x, y: pt.y }; },
    move(pt) { if (p && Math.hypot(pt.x - p.x, pt.y - p.y) > 8) p = null; },
    up() { if (p) ctx.openMonth(D.dayFromYmd(y, +p.b.dataset.mo, 1), p.b); p = null; },
    cancel() { p = null; },
  });
  paint();
  return { el, paint, kind: 'year', anchor, getScroll: () => 0, setScroll() {}, scrollToDefault() {}, destroy() {},
    spot: (day) => grid.children[D.ymd(day).mo - 1] };
}
