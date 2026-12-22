// Układanie wierszy palcem: podniesiony element idzie za palcem, reszta rozsuwa się i robi mu miejsce.
import { sound } from './sound.js?v=20261222211038';
export function createSorter(scroller) {
  let d = null;
  const api = {
    get active() { return !!d; },
    ended: -1e9, // kiedy ostatnio odłożono element
    // els: elementy w kolejności na ekranie; el: podnoszony; done(from, to): wywołane po odłożeniu (także bez zmiany miejsca)
    start({ el, els, y, min = 0, done }) {
      if (d) return false;
      const items = els.map((x) => ({ el: x, top: x.getBoundingClientRect().top + scroller.scrollTop, hh: x.offsetHeight })), from = els.indexOf(el);
      d = { el, items, from, to: from, min, done, top: items[from].top, hh: items[from].hh, y, y0: y, st0: scroller.scrollTop };
      scroller.classList.add('sorting'); el.classList.add('drag'); sound('lift'); d.raf = requestAnimationFrame(loop); return true;
    },
    move(y) { if (d) { d.y = y; place(); } },
    end(ok) {
      if (!d) return; const p = d; d = null; api.ended = performance.now(); cancelAnimationFrame(p.raf);
      scroller.classList.remove('sorting'); p.el.classList.remove('drag'); for (const it of p.items) it.el.style.transform = '';
      if (ok) sound('drop'); p.done(ok ? p.from : -1, ok ? p.to : -1);
    },
  };
  function place() {
    const y = d.y - d.y0 + scroller.scrollTop - d.st0, a = d.top + y, b = a + d.hh; d.el.style.transform = `translateY(${y}px)`;
    // liczy się krawędź w kierunku ruchu, więc wysoki blok (nagłówek z zadaniami) też łatwo przesunąć
    let to = 0; d.items.forEach((it, i) => { const m = it.top + it.hh / 2; if (i < d.from ? m < a : i > d.from && m < b) to++; });
    to = Math.max(d.min, to);
    if (to === d.to) return; d.to = to; sound('pick');
    d.items.forEach((it, i) => { if (i === d.from) return; const k = i > d.from ? i - 1 : i; it.el.style.transform = i > d.from && k < to ? `translateY(${-d.hh}px)` : i < d.from && k >= to ? `translateY(${d.hh}px)` : ''; });
  }
  function loop() {
    if (!d) return; const r = scroller.getBoundingClientRect(); let v = 0; // przy krawędzi lista przewija się sama
    if (d.y < r.top + 50) v = -Math.ceil((r.top + 50 - d.y) / 5); else if (d.y > r.bottom - 60) v = Math.ceil((d.y - r.bottom + 60) / 5);
    if (v) { const b = scroller.scrollTop; scroller.scrollTop += Math.max(-14, Math.min(14, v)); if (scroller.scrollTop !== b) place(); }
    d.raf = requestAnimationFrame(loop);
  }
  // podniesienie po przytrzymaniu (ok. 0,3 s); zwykłe stuknięcie i przewijanie działają bez zmian
  api.hold = (el, begin, { skip = '' } = {}) => {
    let t = null, x = 0, y = 0, on = false, sup = false;
    const stop = () => { clearTimeout(t); t = null; };
    const arm = (px, py) => { sup = false; x = px; y = py; stop(); t = setTimeout(() => { t = null; on = begin(y) !== false && api.active; if (on) sup = true; }, 320); };
    const fin = (ok) => { stop(); if (on) { on = false; api.end(ok); } };
    el.addEventListener('touchstart', (e) => { if (e.touches.length !== 1) { fin(false); return; } if (skip && e.target.closest(skip)) return; arm(e.touches[0].clientX, e.touches[0].clientY); }, { passive: true });
    el.addEventListener('touchmove', (e) => { const p = e.touches[0]; if (on) { if (e.cancelable) e.preventDefault(); api.move(p.clientY); } else if (t && Math.hypot(p.clientX - x, p.clientY - y) > 9) stop(); }, { passive: false });
    el.addEventListener('touchend', (e) => { if (on && e.cancelable) e.preventDefault(); fin(true); }); el.addEventListener('touchcancel', () => fin(false));
    el.addEventListener('pointerdown', (e) => { // mysz
      if (e.pointerType !== 'mouse' || e.button || (skip && e.target.closest(skip))) return; arm(e.clientX, e.clientY);
      const mv = (v) => { if (on) api.move(v.clientY); else if (t && Math.hypot(v.clientX - x, v.clientY - y) > 9) stop(); };
      const up = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); fin(true); };
      addEventListener('pointermove', mv); addEventListener('pointerup', up);
    });
    el.addEventListener('click', (e) => { if (sup) { sup = false; e.stopImmediatePropagation(); e.preventDefault(); } }, { capture: true });
    el.addEventListener('contextmenu', (e) => e.preventDefault());
  };
  return api;
}
