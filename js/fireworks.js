// Fajerwerki noworoczne: 1 stycznia przy pierwszym otwarciu aplikacji, raz w roku na danym urządzeniu.
import { h } from './ui.js?v=20270101121953';
import { sound } from './sound.js?v=20270101121953';

const KEY = 'kal.newYearSeen', SHOW = 9000, OUT = 700, SEEN = 2500; // SEEN: po tylu ms na ekranie pokaz uznajemy za obejrzany
const COLORS = ['#ff5a5f', '#ffb52e', '#ffe66d', '#4ade80', '#38bdf8', '#818cf8', '#e879f9', '#ff8ad1', '#ffffff'];
const rnd = (a, b) => a + Math.random() * (b - a), pick = (a) => a[Math.floor(Math.random() * a.length)];
let live = null;

export function fireworks(year = new Date().getFullYear(), onSeen = null) {
  if (live) return;
  const seen = () => { onSeen?.(); onSeen = null; };
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches; // system prosi o mniej ruchu: same życzenia
  const cv = h('canvas'), skip = h('button', { type: 'button', class: 'fw-skip', onclick: (e) => { e.stopPropagation(); seen(); end(); } }, 'Skip');
  const box = h('div', { class: 'fw', role: 'dialog', 'aria-label': 'Happy New Year' }, cv, h('div', { class: 'fw-t' }, h('span', {}, 'Happy New Year'), h('b', {}, String(year))), skip);
  document.body.append(box); live = box;
  const g = cv.getContext('2d'), k = Math.min(2, devicePixelRatio || 1);
  let W = 0, H = 0, raf = 0, last = 0, t = 0, next = 0, fade = 0, over = false;
  const size = () => { W = innerWidth; H = innerHeight; cv.width = W * k; cv.height = H * k; g.setTransform(k, 0, 0, k, 0, 0); };
  size(); addEventListener('resize', size);
  const rockets = [], sparks = [];
  const launch = (x = rnd(W * 0.15, W * 0.85), y = rnd(H * 0.12, H * 0.5)) => { const T = rnd(0.65, 0.95); rockets.push({ x: x + rnd(-30, 30), y: H + 10, x1: x, y1: y, x0: 0, t: 0, T, c: pick(COLORS) }); const r = rockets[rockets.length - 1]; r.x0 = r.x; sound('rocket'); };
  const burst = (x, y, c) => {
    const ring = Math.random() < 0.3, willow = !ring && Math.random() < 0.3, c2 = Math.random() < 0.5 ? pick(COLORS) : c, n = ring ? 44 : 76, v = rnd(0.75, 1.1) * Math.min(W, 520) * 0.62;
    for (let i = 0; i < n && sparks.length < 900; i++) {
      const a = (i / n) * Math.PI * 2 + rnd(-0.05, 0.05), s = v * (ring ? 1 : Math.sqrt(Math.random()) * 1.1 + 0.05);
      sparks.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, t: 0, T: willow ? rnd(1.5, 2.3) : rnd(0.9, 1.6), c: willow ? '#ffcf6b' : i % 2 ? c : c2, r: rnd(1.2, 2.2), g: willow ? 150 : 95, tw: Math.random() < 0.3 });
    }
    sound('boom');
  };
  const frame = (now) => {
    const d = Math.min(0.04, (now - (last || now)) / 1000); last = now; t += d * 1000; if (t > SEEN) seen();
    fade += d; if (fade > 0.045) { g.globalCompositeOperation = 'destination-out'; g.globalAlpha = 1 - Math.pow(0.0025, fade); g.fillStyle = '#000'; g.fillRect(0, 0, W, H); fade = 0; } // smugi gasną; rzadziej, a mocniej, bo słabe gaszenie zostawia szary osad
    g.globalCompositeOperation = 'lighter'; g.lineCap = 'round';
    if (!over && t > next && t < SHOW - 1400) { launch(); if (Math.random() < 0.35) launch(); next = t + (t > SHOW - 3200 ? rnd(160, 300) : rnd(380, 720)); } // finał gęstszy
    for (let i = rockets.length - 1; i >= 0; i--) {
      const r = rockets[i], px = r.x, py = r.y; r.t += d; const q = Math.min(1, r.t / r.T), e = 1 - (1 - q) ** 2;
      r.x = r.x0 + (r.x1 - r.x0) * e; r.y = H + 10 + (r.y1 - H - 10) * e;
      g.globalAlpha = 0.9; g.strokeStyle = '#ffe9b8'; g.lineWidth = 2; g.beginPath(); g.moveTo(px, py); g.lineTo(r.x, r.y); g.stroke();
      if (q >= 1) { rockets.splice(i, 1); burst(r.x, r.y, r.c); }
    }
    for (let i = sparks.length - 1; i >= 0; i--) {
      const s = sparks[i], px = s.x, py = s.y; s.t += d; if (s.t >= s.T) { sparks.splice(i, 1); continue; }
      const drag = Math.pow(0.16, d); s.vx *= drag; s.vy = s.vy * drag + s.g * d; s.x += s.vx * d; s.y += s.vy * d;
      const q = s.t / s.T; g.globalAlpha = (1 - q * q) * (s.tw && q > 0.5 ? Math.random() : 1); g.strokeStyle = s.c; g.lineWidth = s.r * (1 - q * 0.5); g.beginPath(); g.moveTo(px, py); g.lineTo(s.x, s.y); g.stroke();
    }
    if (!over && t > SHOW && !rockets.length) end();
    raf = requestAnimationFrame(frame);
  };
  function end() {
    if (over) return; over = true; box.classList.add('out');
    setTimeout(() => { cancelAnimationFrame(raf); removeEventListener('resize', size); box.remove(); live = null; }, OUT);
  }
  for (const n of ['touchstart', 'touchmove', 'touchend', 'pointerup', 'pointermove', 'click']) box.addEventListener(n, (e) => e.stopPropagation(), { passive: true }); // nic nie trafia do kalendarza pod spodem
  box.addEventListener('pointerdown', (e) => { e.stopPropagation(); if (over || calm || e.target === skip) return; launch(e.clientX, e.clientY); }); // stuknięcie odpala rakietę w to miejsce
  if (calm) setTimeout(() => { if (!document.hidden) seen(); end(); }, 4000); else raf = requestAnimationFrame(frame);
}

// Rok zapisujemy dopiero po obejrzeniu, nie przed pokazem: przeładowanie do nowej wersji albo szybkie wyjście z aplikacji zjadało życzenia.
let wait = false, done = '';
function check() {
  const d = new Date(); if (wait || live || d.getMonth() !== 0 || d.getDate() !== 1 || document.hidden) return;
  const y = String(d.getFullYear()); if (done === y) return;
  try { if (localStorage.getItem(KEY) === y) { done = y; return; } } catch { /* tryb prywatny: raz na otwarcie */ }
  wait = true;
  setTimeout(() => { wait = false; if (document.hidden) return; fireworks(d.getFullYear(), () => { done = y; try { localStorage.setItem(KEY, y); } catch { /* */ } }); }, 500);
}
let armed = false;
export function newYear() {
  check(); if (armed) return; armed = true;
  document.addEventListener('visibilitychange', check); addEventListener('pageshow', check); addEventListener('focus', check); // powrót do aplikacji, która czekała w tle
  setInterval(check, 2000); // otwarta o północy, także gdy działa od kilku dni
}
