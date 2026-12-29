// Wstawia ikony SVG do statycznych przycisków (wykonuje się przed main.js).
import { ICON } from './ui.js?v=20261229195733';
const put = (sel, svg) => { const el = document.querySelector(sel); if (el) el.innerHTML = svg; };
put('#search-btn', ICON.search); put('#settings-btn', ICON.gear); put('#cals-btn', ICON.cals); put('#fab', ICON.plus);
// ikony dolnego paska: jedna siatka 28×28, kreska 1,75, ta sama ramka kalendarza we wszystkich widokach
const TI = (d) => `<svg viewBox="0 0 28 28" width="28" height="28" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const FRAME = '<rect x="4" y="5.5" width="20" height="18" rx="4.5"/><path d="M4 10.5h20"/><path d="M9.5 3.5v3M18.5 3.5v3"/>';
// widok kilku dni: tyle słupków, ile kolumn (2, 3 albo 4)
export function stripIcon(n) {
  const w = { 2: 5.5, 3: 3.5, 4: 2.5, 5: 1.9 }[n], gap = { 2: 1.5, 3: 1, 4: 0.9, 5: 0.85 }[n], x0 = 14 - (n * w + (n - 1) * gap) / 2;
  return TI(FRAME + Array.from({ length: n }, (_, i) => `<rect x="${(x0 + i * (w + gap)).toFixed(2)}" y="13.5" width="${w}" height="6.5" rx="${n === 5 ? 0.8 : 1}" fill="currentColor" stroke="none"/>`).join(''));
}
// kropki przy ikonie: ile kolumn jest wybranych (2 obok siebie, 3 w trójkąt, 4 w kwadrat, 5 jak na kostce); znak, że ikonę można przytrzymać
const DOTS = { 2: [[2, 2], [7.5, 2]], 3: [[4.75, 2], [2, 7], [7.5, 7]], 4: [[2, 2], [7.5, 2], [2, 7.5], [7.5, 7.5]], 5: [[1.6, 1.6], [7.9, 1.6], [4.75, 4.75], [1.6, 7.9], [7.9, 7.9]] };
const stripDots = (n) => `<svg class="dots-n" viewBox="0 0 9.5 9.5" aria-hidden="true">${DOTS[n].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="${n === 5 ? 1.6 : 2}"/>`).join('')}</svg>`;
// miesiąc / rok pod jedną ikoną; jedna kropka: ikonę też można przytrzymać
export const monthIcon = (mode) => (mode === 'year' ? TI(FRAME + [13, 17.25].flatMap((y) => [8, 12.4, 16.8].map((x) => `<rect x="${x}" y="${y}" width="3.2" height="3" rx=".9" fill="currentColor" stroke="none"/>`)).join('')) : TAB.month);
export const setMonthIcon = (mode) => put('#tabs [data-view="month"] .i', monthIcon(mode) + '<svg class="dots-n" viewBox="0 0 9.5 9.5" aria-hidden="true"><circle cx="2" cy="2" r="2"/></svg>');
export const setStripIcon = (n) => put('#tabs [data-view="days3"] .i', stripIcon(n) + stripDots(n));
const TAB = {
  day: TI(FRAME + '<rect x="8" y="13.5" width="12" height="6.5" rx="1.75" fill="currentColor" stroke="none"/>'),
  days3: stripIcon(3),
  week: TI(FRAME + [8, 11, 14, 17, 20].map((x) => `<path d="M${x} 14v5.5"/>`).join('')),
  month: TI(FRAME + [14, 17.25, 20.5].flatMap((y) => [8, 12, 16, 20].map((x) => `<circle cx="${x}" cy="${y}" r="1.15" fill="currentColor" stroke="none"/>`)).join('')),
  agenda: TI([8, 14, 20].map((y) => `<circle cx="6" cy="${y}" r="1.6" fill="currentColor" stroke="none"/><path d="M10.5 ${y}h13"/>`).join('')),
  tasks: TI('<circle cx="14" cy="14" r="10"/><path d="M9.5 14.25l3 3 6-6.5"/>'),
};
for (const v of Object.keys(TAB)) put(`#tabs [data-view="${v}"] .i`, TAB[v]);

// Niektóre przeglądarki wbudowane (WebView w aplikacjach) powiększają tekst bez zmiany układu.
// Mierzymy to (DOM kontra canvas) i wyrównujemy, żeby rozmiary czcionek były takie, jak w CSS.
(function fixTextInflation() {
  try {
    const f = `700 100px ${getComputedStyle(document.body).fontFamily}`;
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
  } catch {}
})();

// Dynamic Type na żywo: gdy użytkownik zmieni rozmiar tekstu (suwak w Control Center), przebuduj siatkę godzin.
(function watchTextSize() {
  try {
    const probe = document.createElement('div');
    probe.style.cssText = 'position:absolute;visibility:hidden;width:1rem;height:0;pointer-events:none';
    document.body.append(probe);
    let last = probe.getBoundingClientRect().width;
    new ResizeObserver(() => {
      const w = probe.getBoundingClientRect().width;
      if (Math.abs(w - last) < 0.5) return;
      last = w; window.dispatchEvent(new Event('kal:textsize'));
    }).observe(probe);
  } catch {}
})();
