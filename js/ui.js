import { sound, soundForToast } from './sound.js?v=20261226170335';
// Drobne narzędzia UI: tworzenie DOM, ikony, arkusze (bottom sheets), toasty, gesty wspólne.
export function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'style') { if (typeof v === 'string') el.style.cssText = v; else for (const [sk, sv] of Object.entries(v)) { if (sk.startsWith('--')) el.style.setProperty(sk, sv); else el.style[sk] = sv; } }
    else if (k === 'html') el.innerHTML = v;
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'dataset') Object.assign(el.dataset, v);
    else if (k === 'value') el.value = v;
    else if (k === 'checked' || k === 'disabled' || k === 'selected') el[k] = !!v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat(Infinity)) { if (c == null || c === false) continue; el.append(c.nodeType ? c : document.createTextNode(String(c))); }
  return el;
}
export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

const P = (d, extra = '') => `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" ${extra}>${d}</svg>`;
export const ICON = {
  search: P('<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>'),
  plus: P('<path d="M12 5v14M5 12h14"/>', 'stroke-width="2.4"'),
  gear: P('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>'),
  cals: P('<rect x="3" y="4" width="18" height="17" rx="3"/><path d="M3 9h18M8 2v4M16 2v4"/>'),
  mic: P('<rect x="9" y="2" width="6" height="12" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v4"/>'),
  trash: P('<path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6M10 11v6M14 11v6"/>'),
  copy: P('<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h8"/>'),
  edit: P('<path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>'),
  pin: P('<path d="M12 22s7-6.3 7-12a7 7 0 1 0-14 0c0 5.7 7 12 7 12z"/><circle cx="12" cy="10" r="2.5"/>'),
  clock: P('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'),
  bell: P('<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10 21a2 2 0 0 0 4 0"/>'),
  repeat: P('<path d="m17 2 4 4-4 4M3 11V9a3 3 0 0 1 3-3h15M7 22l-4-4 4-4M21 13v2a3 3 0 0 1-3 3H3"/>'),
  close: P('<path d="M18 6 6 18M6 6l12 12"/>'),
  left: P('<path d="m15 18-6-6 6-6"/>'),
  right: P('<path d="m9 18 6-6-6-6"/>'),
  day: P('<rect x="3" y="4" width="18" height="17" rx="3"/><path d="M3 9h18"/><rect x="7" y="13" width="4" height="4" rx="1" fill="currentColor" stroke="none"/>'),
  days3: P('<rect x="3" y="4" width="18" height="17" rx="3"/><path d="M3 9h18M9 9v12M15 9v12"/>'),
  week: P('<rect x="3" y="4" width="18" height="17" rx="3"/><path d="M3 9h18M7.5 9v12M12 9v12M16.5 9v12"/>'),
  month: P('<rect x="3" y="4" width="18" height="17" rx="3"/><path d="M3 9h18M3 14h18M3 18h18M9 9v12M15 9v12"/>'),
  tasks: P('<circle cx="12" cy="12" r="9"/><path d="m8 12.5 3 3 5-6"/>'),
  box: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="5" rx="1.5"/><path d="M5 9v9.5A1.5 1.5 0 0 0 6.5 20h11a1.5 1.5 0 0 0 1.5-1.5V9M10 13h4"/></svg>',
  folder: P('<path d="M3 6.5A1.5 1.5 0 0 1 4.5 5h4.6l2 2.2h8.4A1.5 1.5 0 0 1 21 8.7v9.8a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 18.5z"/>'),
  smile: P('<circle cx="12" cy="12" r="9"/><path d="M8.5 14.5a4.5 4.5 0 0 0 7 0M9 9.5h.01M15 9.5h.01"/>'),
  car: P('<path d="M5 16V11l2-5h10l2 5v5M5 16h14M5 16v2M19 16v2M3 11h18"/><circle cx="8" cy="14" r=".8"/><circle cx="16" cy="14" r=".8"/>'),
  flag: P('<path d="M5 21V4M5 4h11l-2 4 2 4H5"/>'),
  agenda: P('<path d="M8 6h13M8 12h13M8 18h13"/><circle cx="3.5" cy="6" r="1" fill="currentColor"/><circle cx="3.5" cy="12" r="1" fill="currentColor"/><circle cx="3.5" cy="18" r="1" fill="currentColor"/>'),
  note: P('<path d="M4 4h16v16H4zM8 9h8M8 13h8M8 17h5"/>'),
  video: P('<rect x="2" y="6" width="14" height="12" rx="2"/><path d="m22 8-6 4 6 4z"/>'),
  check: P('<path d="m5 12 5 5L20 7"/>', 'stroke-width="2.6"'),
  refresh: P('<path d="M21 12a9 9 0 1 1-3-6.7L21 8M21 3v5h-5"/>'),
  offline: P('<path d="M2 2l20 20M8.5 16.4a5 5 0 0 1 7 0M5 12.9a10 10 0 0 1 5-2.7M2 8.8a15 15 0 0 1 4.2-2.6M19 12.9a10 10 0 0 0-2-1.6M22 8.8A15 15 0 0 0 12 5"/><circle cx="12" cy="20" r="1" fill="currentColor"/>'),
};

// Klawiatura iPhone'a przesuwa widoczny fragment strony w górę, razem z nagłówkiem okna (Cancel / Save).
// Okna dopasowują się więc do tego, co naprawdę widać: nagłówek zostaje na górze, a przewija się tylko treść.
(function followKeyboard() {
  const vv = typeof window !== 'undefined' && window.visualViewport; if (!vv) return;
  const de = document.documentElement; let last = '', raf = 0;
  const apply = () => {
    raf = 0; const kb = vv.scale < 1.05 && de.clientHeight - vv.height > 100;
    de.classList.toggle('kb', kb);
    if (!kb) { last = ''; de.style.removeProperty('--vvt'); de.style.removeProperty('--vvh'); return; }
    de.style.setProperty('--vvt', `${Math.max(0, vv.offsetTop)}px`); de.style.setProperty('--vvh', `${vv.height}px`);
    const size = String(Math.round(vv.height));
    if (size !== last) { last = size; setTimeout(() => { const a = document.activeElement; if (a?.closest?.('.sheet-body')) a.scrollIntoView({ block: 'nearest' }); }, 60); }
  };
  const later = () => { if (!raf) raf = requestAnimationFrame(apply); };
  vv.addEventListener('resize', later); vv.addEventListener('scroll', later);
  document.addEventListener('focusin', () => setTimeout(later, 350)); document.addEventListener('focusout', () => setTimeout(later, 350));
})();

// Łagodne pojawianie się: to, co doszło po czasie (z Google, z innego urządzenia), wchodzi przez krótkie rozjaśnienie.
// Wywoływane po każdym odrysowaniu; pierwsze odrysowanie i rzeczy już widoczne pokazują się od razu.
const FADE = 550;
export function createFader() {
  let seen = null, scope0; const t = new Map();
  return (els, idOf, scope = '') => { // idOf(el) -> [klucz, opis]; opis chroni przed mignięciem, gdy pozycja dostaje z Google nowy identyfikator
    const now = performance.now(), next = new Set(), first = !seen || scope !== scope0; scope0 = scope;
    for (const el of els) {
      const [k, sig] = idOf(el); next.add(k); if (sig) next.add('s:' + sig);
      if (!first && !seen.has(k) && !(sig && seen.has('s:' + sig))) t.set(k, now);
      const at = t.get(k); if (at == null) continue;
      if (now - at > FADE) { t.delete(k); continue; }
      try { const o = getComputedStyle(el).opacity, a = el.animate([{ opacity: 0 }, { opacity: o }], { duration: FADE, easing: 'ease-out' }); a.currentTime = now - at; } catch { /* bez animacji */ } // kolejne odrysowanie w trakcie nie przerywa rozjaśniania
    }
    seen = next;
  };
}
// Wiersze, które po odrysowaniu wypadły w innym miejscu, dojeżdżają tam płynnie (sortowanie, zwijanie, odhaczenie, archiwum).
export function glideFrom(els, idOf) {
  const was = new Map(); for (const el of els) { const y = el.getBoundingClientRect().top; if (y > -200 && y < innerHeight + 200) was.set(idOf(el)[0], y); }
  return (now) => {
    const mv = []; for (const el of now) { const y0 = was.get(idOf(el)[0]); if (y0 == null) continue; const dy = y0 - el.getBoundingClientRect().top; if (Math.abs(dy) > 1) mv.push([el, dy]); }
    for (const [el, dy] of mv) try { el.animate([{ transform: `translateY(${dy}px)` }, { transform: 'none' }], { duration: 400, easing: 'cubic-bezier(.3, .6, .2, 1)' }); } catch { /* */ }
  };
}
// płynna zmiana wysokości, żeby dochodzące wiersze nie przestawiały reszty ekranu skokiem
export function easeHeight(el, h0) {
  el._ease?.cancel(); el._ease = null; const h1 = el.offsetHeight; if (!h0 || !h1 || Math.abs(h1 - h0) < 3) return;
  try { el._ease = el.animate([{ height: `${h0}px`, maxHeight: `${h0}px`, overflow: 'hidden' }, { height: `${h1}px`, maxHeight: `${h1}px`, overflow: 'hidden' }], { duration: 320, easing: 'cubic-bezier(.3, .6, .25, 1)' }); } catch { /* */ }
}

let zTop = 100;
const overlays = () => document.getElementById('overlays');
export function sheet({ title = '', body, left, right, onClose, tall = false, cls = '', modal = false, whoosh = false }) {
  if (whoosh) sound('open');
  // modal: pełny ekran, zamyka się tylko przyciskami w nagłówku (bez tapnięcia obok i bez przeciągania w dół)
  const root = h('div', { class: 'sheet-root', style: `z-index:${++zTop}` });
  const backdrop = h('div', { class: 'backdrop' });
  const leftEl = left ? h('button', { class: 'sheet-btn', onclick: () => left.onClick(api), ...(left.attrs || {}) }, left.label) : h('span', { class: 'sheet-btn ghost' });
  const rightEl = right ? h('button', { class: 'sheet-btn strong', onclick: () => right.onClick(api), ...(right.attrs || {}) }, right.label) : h('span', { class: 'sheet-btn ghost' });
  const head = h('div', { class: 'sheet-head' }, h('div', { class: 'grab' }), leftEl, h('h3', {}, title), rightEl);
  const bodyEl = h('div', { class: 'sheet-body' }, body);
  const el = h('div', { class: `sheet ${tall ? 'tall' : ''} ${modal ? 'full' : ''} ${cls}`, role: 'dialog', 'aria-modal': 'true', 'aria-label': title }, head, bodyEl);
  root.append(backdrop, el);
  let closed = false;
  const api = {
    el, root, body: bodyEl, head, setTitle: (t) => { head.querySelector('h3').textContent = t; },
    close(reason) {
      if (closed) return; closed = true;
      if (whoosh && reason !== 'next') sound('close'); // 'next': zaraz otwiera się następne okno, które ma swój dźwięk
      el.style.transform = ''; root.classList.add('closing');
      setTimeout(() => { root.remove(); onClose?.(reason); }, 450); // czas animacji zamykania z app.css
    },
  };
  const openedAt = Date.now(); // ignoruje „ducha kliknięcia”: click po touchend, który otworzył arkusz
  backdrop.addEventListener('click', () => { if (!modal && Date.now() - openedAt > 450) api.close('backdrop'); });
  // przeciągnięcie w dół zamyka arkusz
  let sy = null, dy = 0, st = 0;
  head.addEventListener('touchstart', (e) => { if (modal) return; sy = e.touches[0].clientY; dy = 0; st = Date.now(); el.style.transition = 'none'; }, { passive: true });
  head.addEventListener('touchmove', (e) => { if (sy == null) return; dy = Math.max(0, e.touches[0].clientY - sy); el.style.transform = `translateY(${dy}px)`; }, { passive: true });
  head.addEventListener('touchend', () => {
    if (sy == null) return; el.style.transition = '';
    const v = dy / Math.max(1, Date.now() - st);
    if (dy > 110 || v > 0.6) api.close('swipe'); else el.style.transform = '';
    sy = null;
  });
  overlays().append(root);
  requestAnimationFrame(() => root.classList.add('open'));
  return api;
}

export function actionSheet({ title = '', message = '', actions }) {
  return new Promise((resolve) => {
    let done = false;
    const finish = (v) => { if (done) return; done = true; s.close(); resolve(v); };
    const list = h('div', { class: 'actions' },
      message && h('p', { class: 'action-msg' }, message),
      actions.map((a) => h('button', { class: `action ${a.style || ''}`, onclick: () => finish(a.value), 'data-v': String(a.value) }, a.label)),
      h('button', { class: 'action cancel', onclick: () => finish(null) }, 'Cancel'));
    const s = sheet({ title, body: list, cls: 'compact', onClose: () => { if (!done) { done = true; resolve(null); } } });
  });
}

// Toasty
export function toast(msg, { kind = 'info', action, ms = 3200 } = {}) {
  soundForToast(msg, kind);
  const root = document.getElementById('toasts');
  const el = h('div', { class: `toast ${kind}`, role: 'status' }, h('span', {}, msg), action && h('button', { onclick: () => { action.fn(); remove(); } }, action.label));
  const remove = () => { el.classList.add('out'); setTimeout(() => el.remove(), 200); };
  root.append(el);
  requestAnimationFrame(() => el.classList.add('in'));
  const t = setTimeout(remove, ms);
  el.addEventListener('click', (e) => { if (e.target === el) { clearTimeout(t); remove(); } });
  return remove;
}

// Rozpoznawanie dotyku/myszy w jednym API. h: { down(pt,e)->true|false, move(pt,e), up(pt,e), cancel(e) }
export function bindPointer(el, hd) {
  let active = null, touched = 0; // po dotyku przeglądarka dosyła udawane zdarzenia myszy: pomijamy je
  const pt = (e, t) => ({ x: t.clientX, y: t.clientY, t: Date.now() });
  for (const n of ['touchstart', 'touchend', 'touchcancel']) el.addEventListener(n, () => { touched = Date.now(); }, { passive: true });
  el.addEventListener('touchstart', (e) => {
    if (e.touches.length !== 1) { if (active) { hd.cancel?.(e); active = null; } return; }
    // poprzedni dotyk nie dostał touchend (np. element zniknął z ekranu): zamknij go, zamiast zawiesić gesty
    if (active === 'touch') { hd.cancel?.(e); active = null; }
    active = 'touch'; if (hd.down(pt(e, e.touches[0]), e) === false) active = null;
  }, { passive: true });
  el.addEventListener('touchmove', (e) => { if (active === 'touch') hd.move(pt(e, e.touches[0]), e); }, { passive: false });
  el.addEventListener('touchend', (e) => { if (active === 'touch') { active = null; hd.up(pt(e, e.changedTouches[0]), e); } });
  el.addEventListener('touchcancel', (e) => { if (active === 'touch') { active = null; hd.cancel?.(e); } });
  el.addEventListener('mousedown', (e) => {
    if (e.button !== 0 || active || Date.now() - touched < 800) return;
    active = 'mouse';
    if (hd.down(pt(e, e), e) === false) { active = null; return; }
    const mm = (ev) => hd.move(pt(ev, ev), ev);
    const mu = (ev) => { window.removeEventListener('mousemove', mm); window.removeEventListener('mouseup', mu); if (active === 'mouse') { active = null; hd.up(pt(ev, ev), ev); } };
    window.addEventListener('mousemove', mm); window.addEventListener('mouseup', mu);
  });
}
export const lock = { drag: false }; // true gdy trwa przeciąganie/zmiana rozmiaru zdarzenia

export function hexToRgb(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || ''); if (!m) return [79, 140, 255];
  const n = parseInt(m[1], 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
export const rgba = (hex, a) => { const [r, g, b] = hexToRgb(hex); return `rgba(${r},${g},${b},${a})`; };
export const isLight = () => document.documentElement.dataset.theme === 'light';
// motywy-szablony: własne tło (CSS [data-skin]) i własny akcent
export const SKINS = { pink: { accent: '#d4618f', bar: '#fff4f8' }, blue: { accent: '#4a82c3', bar: '#f3f8ff' } };
// Szablony: cały wygląd naraz (kolory, krój tytułów, ozdoby, kształty). Jasny, ciemny i Auto działają w każdym z nich.
export const TEMPLATES = [['classic', 'Classic'], ['bloom', 'Bloom'], ['iron', 'Iron'], ['cyber', 'Cyber'], ['pixel', 'Pixel'], ['calm', 'Calm'], ['paper', 'Paper'], ['ruby', 'Ruby'], ['cloud', 'Cloud'], ['silk', 'Silk']];
const TPL = { bloom: { light: { accent: '#b8527a', bar: '#fff9f7' }, dark: { accent: '#dd6f96', bar: '#1d1118' } }, iron: { light: { accent: '#d63d12', bar: '#15181a' }, dark: { accent: '#ff5a1f', bar: '#15181a' }, p1: '#7d8791' }, cyber: { light: { accent: '#d4146f', bar: '#07081a' }, dark: { accent: '#ff3d90', bar: '#07081a' }, p1: '#12b5d6' }, pixel: { light: { accent: '#1f8f3a', bar: '#2f7fe0' }, dark: { accent: '#4fcf66', bar: '#0b0b2b' }, p1: '#3b8fe8' }, calm: { light: { accent: '#4a4f4d', bar: '#fcfcfb' }, dark: { accent: '#8b9490', bar: '#121313' }, p1: '#8fa39b' }, paper: { light: { accent: '#3f5fc4', bar: '#ffffff' }, dark: { accent: '#6388ea', bar: '#131519' } }, ruby: { light: { accent: '#cf2f3d', bar: '#ffffff' }, dark: { accent: '#e5525a', bar: '#1b1918' }, p1: '#4b7fb8' }, cloud: { light: { accent: '#3a76d6', bar: '#ffffff' }, dark: { accent: '#5f97ee', bar: '#1c1f24' } }, silk: { light: { accent: '#a25bb5', bar: '#f6e6fb' }, dark: { accent: '#bf7bd0', bar: '#2a1733' }, p1: '#7f8fd0' } };
let fontNow, tplNow = null, themeNow = 'light';
export function applyTemplate(k) { const was = tplNow; tplNow = TPL[k] ? k : null; if (was !== tplNow) applyFont(fontNow); if (tplNow) document.documentElement.dataset.tpl = tplNow; else delete document.documentElement.dataset.tpl; applyTheme(themeNow); }
export function applyTheme(t) {
  themeNow = t;
  // auto: jak ustawienie systemu (Light/Dark w iOS); pink: jasny motyw w pastelowym różu
  const th = t === 'auto' ? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light') : t === 'dark' ? 'dark' : 'light';
  const root = document.documentElement;
  root.dataset.theme = th;
  if (SKINS[t] && !tplNow) root.dataset.skin = t; else delete root.dataset.skin;
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', tplNow ? TPL[tplNow][th].bar : SKINS[t] ? SKINS[t].bar : th === 'light' ? '#ffffff' : '#000000');
  document.querySelector('meta[name=color-scheme]')?.setAttribute('content', th);
  applyAccent(accentNow);
}
// kolor akcentu aplikacji (domyślnie niebieski iOS)
export const ACCENTS = [['#007aff', 'Blue'], ['#5856d6', 'Indigo'], ['#af52de', 'Purple'], ['#ff2d55', 'Pink'], ['#ff3b30', 'Red'], ['#ff9500', 'Orange'], ['#34c759', 'Green'], ['#00c7be', 'Teal'], ['#8e8e93', 'Graphite']];
let accentNow = null;
export function applyAccent(c) {
  accentNow = c;
  // bez własnego wyboru: niebieski, a w motywie różowym różowy akcent
  // motyw-szablon (np. Pastel Pink) ma własny akcent i ignoruje wybór użytkownika
  const sk = SKINS[document.documentElement.dataset.skin];
  const v = tplNow ? TPL[tplNow][document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light'].accent : sk ? sk.accent : /^#[0-9a-f]{6}$/i.test(c || '') ? c : '#007aff';
  document.documentElement.style.setProperty('--blue', v);
  document.documentElement.style.setProperty('--accent', v);
  // priorytet Low ma kolor akcentu; przy pomarańczowym i czerwonym byłby nie do odróżnienia od Medium i High, więc wtedy stalowy
  document.documentElement.style.setProperty('--p1', TPL[tplNow]?.p1 || (v === '#ff9500' || v === '#ff3b30' ? '#7d8791' : v));
}
// tło i tekst wydarzenia: w jasnym motywie pastelowe tło i przyciemniony kolor, w ciemnym odwrotnie
const dk = (hex, k) => { const [r, g, b] = hexToRgb(hex); const f = (x) => Math.round(x * (1 - k)); return `rgb(${f(r)},${f(g)},${f(b)})`; };
export const bgTint = (hex, a) => rgba(hex, isLight() ? Math.min(.9, a * 0.62) : a);
// tekst na pełnym kolorze (szablon Paper): biały, a na jasnych kolorach ciemny
export function onColor(hex) { const [r, g, b] = hexToRgb(hex).map((v) => { v /= 255; return v <= 0.04 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.34 ? '#1f232b' : '#ffffff'; }
export const fgTint = (hex, k) => (tplNow === 'paper' ? onColor(hex) : isLight() ? dk(hex, 0.42) : lighten(hex, k));
// jasny odcień koloru do tekstu na ciemnym tle
export function lighten(hex, k = 0.55) { const [r, g, b] = hexToRgb(hex); const f = (x) => Math.round(x + (255 - x) * k); return `rgb(${f(r)},${f(g)},${f(b)})`; }
// linki w notatkach: http(s)://… i www.… na niebiesko, otwierane w domyślnej przeglądarce (nowa karta / Safari)
const LINK_RE = /(\bhttps?:\/\/[^\s<>"]+|\bwww\.[^\s<>"]+)/gi;
export function linkify(text) {
  const frag = document.createDocumentFragment();
  text = String(text || ''); LINK_RE.lastIndex = 0; let last = 0, m;
  while ((m = LINK_RE.exec(text))) {
    let url = m[1]; const trail = (url.match(/[.,;:!?)\]]+$/) || [''])[0]; if (trail) url = url.slice(0, -trail.length);
    if (m.index > last) frag.append(text.slice(last, m.index));
    frag.append(h('a', { class: 'lnk', href: /^https?:/i.test(url) ? url : 'https://' + url, target: '_blank', rel: 'noopener noreferrer' }, url));
    last = m.index + url.length; LINK_RE.lastIndex = last;
  }
  if (last < text.length) frag.append(text.slice(last));
  return frag;
}
export const hasLink = (t) => { LINK_RE.lastIndex = 0; const r = LINK_RE.test(String(t || '')); LINK_RE.lastIndex = 0; return r; };
// pole notatek w edytorach: gdy są linki, pokazuje tekst z klikalnymi linkami; tapnięcie obok linku przełącza na edycję
export function notesField(props, value, onInput) {
  const ta = h('textarea', { ...props, oninput: (e) => { onInput(e.target.value); } }, value || '');
  const view = h('div', { class: 'notes-view', role: 'button', tabindex: '0' });
  const box = h('div', { class: 'notes-box' }, view, ta);
  const show = (edit) => {
    const links = !edit && hasLink(ta.value);
    view.hidden = !links; ta.hidden = links;
    if (links) view.replaceChildren(linkify(ta.value));
  };
  view.addEventListener('click', (e) => { if (e.target.closest('a')) return; show(true); ta.focus(); });
  ta.addEventListener('blur', () => show(false));
  show(false);
  return box;
}

// Dynamic Type: ile razy tekst systemowy jest większy od domyślnego (1rem = 17 px przy standardowym rozmiarze)
// powiększenie tekstu z ustawień aplikacji: mnożnik nałożony na rozmiar z iOS (Dynamic Type), więc suwak systemowy dalej działa
// Fonty wbudowane w iPhone'a: nic się nie pobiera, działają offline i mają polskie znaki
const SF = '-apple-system, BlinkMacSystemFont, "SF Pro Text", "SF Pro Display", system-ui, "Segoe UI", Roboto, sans-serif';
export const FONTS = [
  ['sf', 'SF Pro', SF],
  ['rounded', 'SF Rounded', `ui-rounded, "SF Pro Rounded", ${SF}`],
  ['newyork', 'New York', 'ui-serif, "New York", Georgia, serif'],
  ['mono', 'SF Mono', 'ui-monospace, "SF Mono", Menlo, monospace'],
  ['avenir', 'Avenir Next', `"Avenir Next", Avenir, ${SF}`],
  ['helvetica', 'Helvetica', `"Helvetica Neue", Helvetica, Arial, sans-serif`],
  ['georgia', 'Georgia', 'Georgia, serif'],
  ['trebuchet', 'Trebuchet', `"Trebuchet MS", ${SF}`],
  ['pixel', 'Pixel', `"Jersey 15", ${SF}`],
];
// bez własnego wyboru: SF, a w szablonie Pixel litery z pikseli; wybór użytkownika zawsze wygrywa
export const fontOf = (k, tpl) => k || (tpl === 'pixel' ? 'pixel' : 'sf');
export function applyFont(k) {
  fontNow = k; k = fontOf(k, tplNow);
  const f = FONTS.find((x) => x[0] === k) || FONTS[0]; document.documentElement.style.setProperty('--font', f[2]); document.documentElement.dataset.font = f[0];
  window.dispatchEvent(new Event('kal:textsize')); // szerokości liter są inne: widoki liczą się od nowa
}
export const TEXT_SIZES = [0.85, 0.92, 1, 1.1, 1.2, 1.35, 1.5];
let tsProbe = null, tsMul = 1;
export function applyTextScale(k) {
  tsMul = TEXT_SIZES.includes(+k) ? +k : 1;
  if (!tsProbe) {
    tsProbe = document.createElement('div'); tsProbe.setAttribute('aria-hidden', 'true');
    tsProbe.style.cssText = 'font-size:17px;font:-apple-system-body;position:absolute;visibility:hidden;width:1em;height:0;pointer-events:none';
    document.body.append(tsProbe);
    try { new ResizeObserver(setRootSize).observe(tsProbe); } catch { /* bez śledzenia zmian na żywo */ }
  }
  setRootSize();
}
function setRootSize() {
  const base = tsProbe.getBoundingClientRect().width || 17;
  document.documentElement.style.fontSize = tsMul === 1 ? '' : `${(base * tsMul).toFixed(2)}px`;
}
// przytrzymanie przycisku (ok. pół sekundy); kliknięcie po puszczeniu palca rozpoznaje się po wasHeld()
export function onHold(el, fn, ms = 450) {
  let t = null, x = 0, y = 0;
  const stop = () => { clearTimeout(t); t = null; };
  el.addEventListener('pointerdown', (e) => { delete el.dataset.held; x = e.clientX; y = e.clientY; stop(); t = setTimeout(() => { t = null; el.dataset.held = '1'; fn(el); }, ms); });
  el.addEventListener('pointermove', (e) => { if (t && Math.hypot(e.clientX - x, e.clientY - y) > 10) stop(); });
  for (const n of ['pointerup', 'pointercancel', 'pointerleave']) el.addEventListener(n, stop);
  el.addEventListener('contextmenu', (e) => e.preventDefault());
  return el;
}
export const wasHeld = (el) => { const v = !!el.dataset.held; delete el.dataset.held; return v; };
export const textScale = () => (parseFloat(getComputedStyle(document.documentElement).fontSize) || 17) / 17;

// Pole tytułu, które rośnie w dół, gdy tekst nie mieści się w jednej linii. Enter zamyka klawiaturę zamiast łamać linię.
export function growTitle(props, value, onEnter) {
  const ta = h('textarea', { ...props, rows: 1 }, value || '');
  const fit = () => { ta.style.height = 'auto'; ta.style.height = ta.scrollHeight + 'px'; };
  ta.addEventListener('input', () => { if (ta.value.includes('\n')) ta.value = ta.value.replace(/\n+/g, ' '); fit(); });
  ta.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); if (onEnter) onEnter(); else ta.blur(); } });
  new ResizeObserver(fit).observe(ta);
  requestAnimationFrame(fit);
  return ta;
}

// ---- emoji przed tytułem (jak w Fantastical): emoji jest pierwszym znakiem tytułu, więc synchronizuje się z Google ----
const EMOJI_RE = /^((?:\p{Extended_Pictographic}|\p{Regional_Indicator}{2})(?:\uFE0F|\u20E3|\p{Emoji_Modifier}|\u200D\p{Extended_Pictographic}\uFE0F?)*)\s*/u;
export function splitEmoji(title) { const t = String(title || ''); const m = EMOJI_RE.exec(t); return m ? { emoji: m[1], rest: t.slice(m[0].length) } : { emoji: '', rest: t }; }
export const withEmoji = (emoji, rest) => (emoji ? `${emoji} ${rest}`.trim() : rest);
const RECENT_KEY = 'kal.emojiRecent';
const recentEmoji = () => { try { return JSON.parse(localStorage.getItem(RECENT_KEY) || '[]'); } catch { return []; } };
const pushRecent = (e) => { try { localStorage.setItem(RECENT_KEY, JSON.stringify([e, ...recentEmoji().filter((x) => x !== e)].slice(0, 24))); } catch { /* */ } };
const foldTxt = (t) => String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
// przycisk emoji w edytorach: otwiera wybór ze wszystkimi emoji w kategoriach i wyszukiwaniem po nazwie (angielskiej)
export function emojiButton(initial, onChange) {
  let cur = initial || '';
  const btn = h('button', { type: 'button', class: 'emo-btn', 'aria-label': 'Emoji' });
  const paint = () => { btn.classList.toggle('empty', !cur); if (cur) btn.textContent = cur; else btn.innerHTML = ICON.smile; };
  const set = (e) => { cur = e; paint(); onChange?.(e); };
  btn.addEventListener('click', async () => {
    const pick = (e) => { pushRecent(e); set(e); s.close(); };
    const search = h('input', { type: 'search', class: 'emo-search', id: 'emo-search', placeholder: 'Search emoji', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', enterkeyhint: 'search' });
    const cats = h('div', { class: 'emo-cats' });
    const list = h('div', { class: 'emo-list' }, h('div', { class: 'emo-loading muted' }, 'Loading…'));
    const grid = (items) => h('div', { class: 'emo-grid' }, items.map(([e, n]) => h('button', { type: 'button', class: `emo ${e === cur ? 'on' : ''}`, 'data-e': e, 'aria-label': n || e, title: n || '' }, e)));
    list.addEventListener('click', (ev) => { const b = ev.target.closest('.emo'); if (b) pick(b.dataset.e); });
    const s = sheet({ title: 'Emoji', tall: true, cls: 'emoji-sheet', body: h('div', {}, h('div', { class: 'emo-top' }, search, cats), list),
      left: { label: 'Cancel', onClick: (a) => a.close() }, right: cur ? { label: 'Remove', onClick: (a) => { set(''); a.close(); }, attrs: { id: 'emo-remove' } } : null });
    let groups;
    try { groups = (await import('./emoji-data.js?v=20261226170335')).EMOJI_GROUPS.map(([name, icon, rows]) => ({ name, icon, items: rows.split('\n').map((r) => r.split('\t')) })); }
    catch { list.replaceChildren(h('div', { class: 'muted emo-loading' }, 'Could not load emoji. Check the connection.')); return; }
    const sections = [];
    const renderAll = () => {
      const rec = recentEmoji();
      const secs = [...(rec.length ? [{ name: 'Recent', icon: '🕘', items: rec.map((e) => [e, '']) }] : []), ...groups];
      sections.length = 0;
      list.replaceChildren(...secs.map((g) => { const sec = h('section', { class: 'emo-sec' }, h('h4', {}, g.name), grid(g.items)); sections.push([g, sec]); return sec; }));
      cats.replaceChildren(...sections.map(([g, sec]) => h('button', { type: 'button', class: 'emo-cat', 'aria-label': g.name, title: g.name, onclick: () => { s.body.scrollTo({ top: sec.offsetTop - list.offsetTop, behavior: 'smooth' }); } }, g.icon)));
      cats.hidden = false;
    };
    const doSearch = () => {
      const q = foldTxt(search.value.trim());
      if (!q) { renderAll(); return; }
      const words = q.split(/\s+/);
      const typed = splitEmoji(search.value.trim()).emoji;
      const hits = [];
      if (typed) hits.push([typed, '']);
      for (const g of groups) for (const it of g.items) { const hay = foldTxt(it[1]); if (words.every((w) => hay.includes(w))) hits.push(it); }
      cats.hidden = true;
      list.replaceChildren(hits.length ? h('section', { class: 'emo-sec' }, h('h4', {}, `${hits.length} found`), grid(hits.slice(0, 400))) : h('div', { class: 'muted emo-loading' }, 'No emoji found'));
    };
    search.addEventListener('input', doSearch);
    renderAll();
  });
  paint();
  return { el: btn, get: () => cur };
}

// ---- gradient dwukolorowy: przełącznik, kolor początkowy i końcowy, kierunek, podgląd ----
export const GRAD_COLORS = ['#ff3b30', '#ff9500', '#ffcc00', '#34c759', '#00c7be', '#30b0c7', '#007aff', '#5856d6', '#af52de', '#ff2d55', '#a2845e', '#1c1c1e', '#8e8e93', '#ffffff'];
export function gradientPicker(initial, onChange, idp = 'grad') {
  const [ia, ib, id] = initial ? initial.split('-') : ['007aff', 'af52de', '135'];
  let on = !!initial, A = '#' + ia, B = '#' + ib, deg = +id || 135;
  const emit = () => onChange(on ? `${A.slice(1)}-${B.slice(1)}-${deg}` : null);
  const prev = h('div', { class: 'grad-prev' });
  const rowOf = (label, get, set, key) => {
    const box = h('div', { class: 'grad-sw', id: `${idp}-${key}` });
    const own = h('input', { type: 'color', class: 'grad-own', 'aria-label': `${label}: custom color`, oninput: (e) => { set(e.target.value.toLowerCase()); paint(); emit(); } });
    const draw = () => { own.value = get(); box.replaceChildren(...GRAD_COLORS.map((c) => h('button', { type: 'button', class: `swatch ${get() === c ? 'on' : ''}`, 'data-color': c, 'aria-label': c, style: { background: c }, onclick: () => { set(c); paint(); emit(); }, ...(get() === c ? { html: ICON.check } : {}) })),
      h('label', { class: `swatch own ${GRAD_COLORS.includes(get()) ? '' : 'on'}`, style: GRAD_COLORS.includes(get()) ? {} : { background: get() }, 'aria-label': 'Custom color' }, own, GRAD_COLORS.includes(get()) ? '+' : '')); };
    return { el: h('div', { class: 'row col grad-row' }, h('label', {}, label), box), draw };
  };
  const ra = rowOf('From', () => A, (c) => { A = c; }, 'a'), rb = rowOf('To', () => B, (c) => { B = c; }, 'b');
  const DIRS = [[180, '↓'], [135, '↘'], [90, '→'], [45, '↗']];
  const dirs = h('div', { class: 'seg grad-dir' });
  const toggle = h('label', { class: 'switch' }, h('input', { type: 'checkbox', id: `${idp}-on`, checked: on, onchange: (e) => { on = e.target.checked; paint(); emit(); } }), h('i'));
  const body = h('div', { class: 'grad-body' }, prev, ra.el, rb.el, h('div', { class: 'row' }, h('label', {}, 'Direction'), dirs));
  function paint() {
    body.hidden = !on;
    prev.style.background = `linear-gradient(${deg}deg, ${A}, ${B})`;
    ra.draw(); rb.draw();
    dirs.replaceChildren(...DIRS.map(([d, l]) => h('button', { type: 'button', class: deg === d ? 'on' : '', 'aria-label': `Direction ${d}`, onclick: () => { deg = d; paint(); emit(); } }, l)));
  }
  paint();
  return h('div', { class: 'card grad-card' }, h('div', { class: 'row' }, h('label', { for: `${idp}-on` }, 'Gradient'), toggle), body);
}

// kółko zadania w kalendarzu: puste = bez priorytetu, wypełnione = Low (niebieskie), Medium (pomarańczowe), High (czerwone); ukończone = ✓
export function taskDot(ev) {
  if (ev.done) return ev.task?.skip ? '✕ ' : '✓ ';
  const p = ev.task?.p || 0;
  return h('i', { class: `tdot p${p}`, role: 'img', 'aria-label': p ? `${['', 'Low', 'Medium', 'High'][p]} priority task` : 'Task' });
}

// ---- konfetti przy odznaczeniu: kreski i zygzaki wystrzelone w górę, z grawitacją i powolnym zanikaniem ----
export function confetti(from) {
  sound('done');
  try {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const r = from.getBoundingClientRect(), x0 = r.left + r.width / 2, y0 = r.top + r.height / 2;
    if (tplNow === 'calm') { // jedno cienkie kółko, które się rozchodzi i znika
      const ring = h('i', { class: 'calm-ring', style: { left: `${x0}px`, top: `${y0}px` } }); document.body.append(ring);
      ring.animate([{ transform: 'scale(1)', opacity: .5 }, { transform: 'scale(2.6)', opacity: 0 }], { duration: 900, easing: 'cubic-bezier(.2,.6,.3,1)', fill: 'forwards' }).onfinish = () => ring.remove(); return;
    }
    const bloom = tplNow === 'bloom', iron = tplNow === 'iron', cyber = tplNow === 'cyber', pixel = tplNow === 'pixel', silk = tplNow === 'silk'; // Silk: iskierki, perły i serduszka; Pixel: monety, serca i gwiazdki; Cyber: piksele, zera i jedynki; Bloom: płatki i serduszka; Iron: iskry, nakrętki i błyskawice
    const cols = bloom ? ['#f3aebf', '#e58aa6', '#c2587f', '#f7c9c2', '#fbe0dc', '#b4c6aa', '#e0b070'] : iron ? ['#ff5a1f', '#ffc21a', '#aab2bb', '#ff8a3c', '#6d757e', '#ffe08a'] : cyber ? ['#ff2e88', '#19c8e6', '#8a5cff', '#ffd84a', '#19e3ff', '#ff6ab0'] : pixel ? ['#ff3b4e', '#ffc928', '#2fae46', '#3b8fe8', '#ffffff', '#b45cff'] : silk ? ['#c8945a', '#d98fb8', '#b57cc8', '#f2b9a6', '#e6bd8d', '#cdb0e8'] : ['#ff3b30', '#ff9500', '#ffcc00', '#34c759', '#00c7be', '#007aff', '#af52de', '#ff2d55'];
    const shape = (i, c) => {
      if (bloom) return i % 3 === 0 ? `<svg width="15" height="14" viewBox="0 0 24 22"><path d="M12 21C5 15.500 1 11.500 1 7a6 6 0 0 1 11-3.300A6 6 0 0 1 23 7c0 4.500-4 8.500-11 14z" fill="${c}"/></svg>` : `<svg width="12" height="17" viewBox="0 0 12 18"><path d="M6 18C1 13 0 7 2.500 2.500 4 0 5.200 1 6 2.200 6.800 1 8 0 9.500 2.500 12 7 11 13 6 18z" fill="${c}"/></svg>`;
      if (silk) return i % 3 === 0 ? `<svg width="17" height="17" viewBox="0 0 20 20"><path d="M10 0Q11.600 8.400 20 10 11.600 11.600 10 20 8.400 11.600 0 10 8.400 8.400 10 0z" fill="${c}"/></svg>` : i % 3 === 1 ? `<svg width="10" height="10" viewBox="0 0 10 10"><circle cx="5" cy="5" r="4.700" fill="#ecd3e8" stroke="#cfa9d2" stroke-width=".6"/><circle cx="3.600" cy="3.300" r="1.500" fill="#fff"/></svg>` : `<svg width="13" height="12" viewBox="0 0 24 22"><path d="M12 21C5 15.500 1 11.500 1 7a6 6 0 0 1 11-3.300A6 6 0 0 1 23 7c0 4.500-4 8.500-11 14z" fill="${c}"/></svg>`;
      if (pixel) { const art = [['.yyy.', 'yhyyo', 'yhyyo', 'yhyyo', '.ooo.'], ['cc.cc', 'chccc', 'ccccc', '.ccc.', '..c..'], ['..c..', '..c..', 'ccccc', '.ccc.', '.c.c.'], ['cc', 'cc']][i % 4], col = { y: '#ffc928', o: '#e08a00', h: '#fff3a8', c }; return `<svg width="${art[0].length * 3}" height="${art.length * 3}" viewBox="0 0 ${art[0].length} ${art.length}" shape-rendering="crispEdges">${art.map((r, y) => [...r].map((ch, x) => (col[ch] ? `<path d="M${x} ${y}h1v1h-1z" fill="${col[ch]}"/>` : '')).join('')).join('')}</svg>`; }
      if (cyber) return i % 3 === 0 ? `<svg width="9" height="9" viewBox="0 0 9 9"><path d="M0 0h9v6L6 9H0z" fill="${c}"/></svg>` : i % 3 === 1 ? `<svg width="18" height="4" viewBox="0 0 18 4"><path d="M0 0h11v4H0zM13 0h5v4h-5z" fill="${c}"/></svg>` : i % 2 ? `<svg width="9" height="13" viewBox="0 0 9 13"><path fill-rule="evenodd" d="M0 0h9v13H0zM2.500 2.500v8h4v-8z" fill="${c}"/></svg>` : `<svg width="6" height="13" viewBox="0 0 6 13"><path d="M0 0h4.500v13H2V2.500H0z" fill="${c}"/></svg>`;
      if (iron) return i % 3 === 0 ? `<svg width="14" height="14" viewBox="0 0 24 24"><path fill-rule="evenodd" d="M12 1l9.500 5.500v11L12 23l-9.500-5.500v-11zM12 7.500a4.500 4.500 0 1 0 0 9 4.500 4.500 0 0 0 0-9z" fill="${i % 2 ? '#aab2bb' : '#7d858e'}"/></svg>` : i % 3 === 1 ? `<svg width="3" height="18" viewBox="0 0 3 18"><path d="M1.500 0L3 14 1.500 18 0 14z" fill="${c}"/></svg>` : `<svg width="11" height="17" viewBox="0 0 12 18"><path d="M7.500 0L0 10h5L3.500 18 12 7H6.500z" fill="${c}"/></svg>`;
      const k = i % 3;
      if (k === 0) return `<svg width="4" height="14" viewBox="0 0 4 14"><rect width="3" height="14" rx="1.5" fill="${c}"/></svg>`; // kreska
      if (k === 1) return `<svg width="16" height="8" viewBox="0 0 16 8"><polyline points="1,6 4,2 7,6 10,2 13,6 15,3" fill="none" stroke="${c}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`; // zygzak
      return `<svg width="14" height="8" viewBox="0 0 14 8"><path d="M1 5 Q4 0 7 4 T13 3" fill="none" stroke="${c}" stroke-width="2" stroke-linecap="round"/></svg>`; // falka
    };
    const box = h('div', { class: 'confetti' }); document.body.append(box);
    const parts = Array.from({ length: 22 }, (_, i) => {
      const ang = -Math.PI / 2 + (Math.random() - 0.5) * 1.1, sp = 300 + Math.random() * 260;
      const el = h('i', { html: shape(i, cols[i % cols.length]) }); box.append(el);
      return { el, x: x0, y: y0, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp, rot: Math.random() * 360, vr: (Math.random() - 0.5) * 720, sway: Math.random() * Math.PI * 2 };
    });
    const T = 1.9, G = 720, t0 = performance.now(); let last = t0;
    const step = (now) => {
      const dt = Math.min(0.05, (now - last) / 1000), t = (now - t0) / 1000; last = now;
      for (const p of parts) {
        p.vy += G * dt; p.vx *= 1 - 1.6 * dt; p.vy *= 1 - 0.9 * dt;
        p.x += (p.vx + Math.sin(t * 6 + p.sway) * 18) * dt; p.y += p.vy * dt; p.rot += p.vr * dt;
        const op = t < T * 0.45 ? 1 : Math.max(0, 1 - (t - T * 0.45) / (T * 0.55)); // łagodne zanikanie
        p.el.style.transform = `translate(${p.x}px, ${p.y}px) rotate(${p.rot}deg)`; p.el.style.opacity = op.toFixed(3);
      }
      if (t < T) requestAnimationFrame(step); else box.remove();
    };
    requestAnimationFrame(step);
    if (navigator.vibrate) navigator.vibrate(12);
  } catch { /* */ }
}
