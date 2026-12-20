// Wstawia ikony SVG do statycznych przycisków (wykonuje się przed main.js).
import { ICON } from './ui.js?v=20261220163909';
const put = (sel, svg) => { const el = document.querySelector(sel); if (el) el.innerHTML = svg; };
put('#search-btn', ICON.search); put('#cals-btn', ICON.cals); put('#fab', ICON.plus);
for (const [v, k] of [['day', 'day'], ['days3', 'days3'], ['week', 'week'], ['month', 'month'], ['agenda', 'agenda'], ['tasks', 'tasks']]) put(`#tabs [data-view="${v}"] .i`, ICON[k]);

// Niektóre przeglądarki wbudowane (WebView w aplikacjach) powiększają tekst bez zmiany układu.
// Mierzymy to (DOM kontra canvas) i wyrównujemy, żeby rozmiary czcionek były takie, jak w CSS.
(function fixTextInflation() {
  try {
    const f = '700 100px -apple-system, system-ui, sans-serif';
    const s = document.createElement('span');
    s.style.cssText = `position:absolute;visibility:hidden;white-space:nowrap;font:${f};-webkit-text-size-adjust:100%;text-size-adjust:100%`;
    s.textContent = 'MMMMMMMMMM'; document.body.append(s);
    const ctx = document.createElement('canvas').getContext('2d'); ctx.font = f;
    const ratio = s.getBoundingClientRect().width / ctx.measureText('MMMMMMMMMM').width; s.remove();
    window.__textInflation = ratio;
    if (ratio > 1.08 || ratio < 0.92) {
      document.documentElement.style.setProperty('-webkit-text-size-adjust', `${Math.round(10000 / ratio) / 100}%`);
      document.documentElement.style.setProperty('text-size-adjust', `${Math.round(10000 / ratio) / 100}%`);
      const s2 = document.createElement('span');
      s2.style.cssText = `position:absolute;visibility:hidden;white-space:nowrap;font:${f}`; s2.textContent = 'MMMMMMMMMM'; document.body.append(s2);
      window.__textInflationAfter = s2.getBoundingClientRect().width / ctx.measureText('MMMMMMMMMM').width; s2.remove();
    }
    const note = document.getElementById('demo-note');
    if (note) note.textContent += ` · text ×${ratio.toFixed(2)}${window.__textInflationAfter ? ' → ×' + window.__textInflationAfter.toFixed(2) : ''}`;
  } catch {}
})();
