import { sound } from '../sound.js?v=20270101121953';
// Widok dnia i tygodnia: sekcja całodniowych na górze + oś czasu z gestami przesuwania i zmiany czasu trwania.
import * as D from '../dates.js?v=20270101121953';
import { eventImageUrl, imageUrlNow } from '../api.js?v=20270101121953';
import { setAllDayOrder } from '../tasks.js?v=20270101121953';
import { S, adSorter, adHash, adOrder, dayData, evColor, gradOf, canEdit, calById, calName, saveSettings } from '../store.js?v=20270101121953';
import { h, createFader, easeHeight, taskDot, bindPointer, lock, rgba, lighten, bgTint, fgTint, textScale } from '../ui.js?v=20270101121953';

const SNAP = 15;
const SLOP = 14; // px: o tyle trzeba ruszyć palcem po podniesieniu, żeby cokolwiek się przesunęło (drgnięcie palca nic nie zmienia)
const HOLD = 500; // ms przytrzymania, zanim wydarzenie da się przenieść lub rozciągnąć
// Układ jak w Fantastical/Kalendarzu Apple: wydarzenia nachodzą na siebie (późniejsze leży wyżej, z lekkim wcięciem),
// a obok siebie stają tylko te, które zaczynają się tak blisko, że ich teksty by się zakryły (różnica startu < textMin).
export const travelLbl = (m) => (m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`);
export function layoutCluster(items, textMin = 30) {
  const groups = [];
  for (const it of items) { // items posortowane po starcie
    let g = groups.find((gr) => gr.items.some((m) => m.b > it.a && it.a - m.a < textMin));
    if (!g) { g = { items: [], a: it.a, b: it.b, depth: 0 }; groups.push(g); }
    g.items.push(it); g.b = Math.max(g.b, it.b);
  }
  for (let i = 0; i < groups.length; i++) { // głębokość = ile grup pod spodem w tym miejscu
    const g = groups[i];
    for (let j = 0; j < i; j++) { const u = groups[j]; if (u.items.some((m) => m.b > g.a)) g.depth = Math.max(g.depth, u.depth + 1); }
    const ends = [];
    for (const it of g.items) { let c = ends.findIndex((e) => e <= it.a); if (c < 0) { c = ends.length; ends.push(it.b); } else ends[c] = it.b; it.col = c; }
    for (const it of g.items) { it.n = ends.length; it.depth = g.depth; it.z = i + 1; }
  }
  return items;
}
// zadanie bez czasu trwania: blok ma tylko wysokość tekstu (1–2 linie), niezależnie od wysokości godziny
let mctx = null;
function pinH(ev, colW, fz, TS, max = 2) { // fz: wielkość tekstu bloku (tydzień 11, 5 dni 13, reszta 16)
  const fs = fz * TS, lh = Math.ceil(fs * 1.18), pad = 4;
  if (max === 1) return lh + pad;
  mctx = mctx || document.createElement('canvas').getContext('2d'); mctx.font = `500 ${fs}px ${getComputedStyle(document.body).fontFamily}`;
  const room = Math.max(16, colW - 3 - (fz < 16 ? 9 : 16) - fs * 1.1); // bez marginesów i kółka
  let lines = 1, x = 0;
  for (const w of `${ev.title || '(No title)'}`.split(/\s+/)) { const t = mctx.measureText(w).width; if (x > 0 && x + t > room) { lines++; x = 0; } if (t > room) return lh + pad; x += t + fs * 0.27; } // słowo dłuższe niż kolumna: jedna linia z wielokropkiem
  return Math.min(2, lines) * lh + pad;
}
const snap = (m) => Math.round(m / SNAP) * SNAP;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export const stripN = () => ([2, 3, 4, 5].includes(S.settings.stripDays) ? S.settings.stripDays : 3); // ile dni pokazuje widok kilku dni

// wysokość godziny: wspólna z Appearance (hourH), a po zmianie palcami osobna dla każdego widoku (hourBy)
const hourKey = (mode) => (mode === 'days3' ? 'days' + stripN() : mode);
const hourOf = (key) => S.settings.hourBy?.[key] || S.settings.hourH || 96;
export function createGrid(ctx, mode, anchor) {
  const HK = hourKey(mode), FZ = mode === 'week' ? 11 : mode === 'days3' && stripN() === 5 ? 13 : 16;
  const TS = Math.min(2.4, Math.max(0.8, textScale())); // większy tekst systemowy = wyższe godziny, żeby tytuły się mieściły
  let HH = Math.round(hourOf(HK) * TS);
  let ppm = HH / 60;
  // widoczny zakres godzin (Settings > Day starts / Day ends); wydarzenia poza nim dalej istnieją, siatka ich po prostu nie pokazuje
  let H0 = Math.max(0, Math.min(23, S.settings.dayStart ?? 0)), H1 = Math.max(H0 + 1, Math.min(24, S.settings.dayEnd ?? 24));
  const strip = mode === 'days3', SN = stripN(), SP = 100 / (SN + 2); // 2–5 dni: pas kolumn (po jednej zapasowej z każdej strony), przesuwany o jeden dzień
  const days = mode === 'day' ? [anchor] : strip ? Array.from({ length: SN + 2 }, (_, i) => anchor - 1 + i) : Array.from({ length: 7 }, (_, i) => D.weekStart(anchor) + i);
  const nd = days.length, LO = strip ? 1 : 0, HI = strip ? nd - 2 : nd - 1;
  const vis = strip ? days.slice(1, SN + 1) : days;
  const stripEls = [];
  // tytuł paska wielodniowego: zawsze widoczny od lewej krawędzi obszaru dni, także w trakcie przesuwania (płynnie, bez skoku)
  function pinTitles() {
    for (const c of allday.querySelectorAll('.chip.span')) {
      const clip = c.closest('.clip') || allday; const L = clip.getBoundingClientRect().left;
      const r = c.getBoundingClientRect(); const off = Math.max(0, Math.min(L - r.left, r.width - 48));
      c.style.paddingLeft = off > 0 ? `${off + 7}px` : '';
    }
  }
  const clipOf = (inner) => { if (!strip) return inner; const s = h('div', { class: 'strip-in', style: { width: `${(SN + 2) / SN * 100}%`, transform: `translateX(${-SP}%)` } }, inner); stripEls.push(s); return h('div', { class: 'clip' }, s); };
  const el = h('div', { class: `page grid ${mode} ${strip ? 'n' + SN : ''}` });
  const head = mode !== 'day' ? h('div', { class: 'wk-head' }, h('div', { class: 'gutter' }, h('span', { class: 'wk-num' }, 'wk ' + D.isoWeek(vis[0]))), clipOf(days.map((d) => h('button', { class: `wk-day ${d === D.today() ? 'today' : ''} ${mode === 'week' && d === ctx.cursor() ? 'sel' : ''}`, onclick: () => ctx.goDay(d), 'aria-label': D.fmtDayLong(d) }, h('span', { class: 'l' }, D.WD_SHORT[D.dow(d)].replace('.', '')), h('span', { class: 'n' }, D.ymd(d).d))))) : null;
  const allday = h('div', { class: 'allday' });
  const scroller = h('div', { class: 'scroller' });
  const tl = h('div', { class: 'timeline', style: { height: `${24 * HH}px` } });
  const gutter = h('div', { class: 'gutter-col' }, Array.from({ length: 23 }, (_, i) => h('span', { class: 'hl', style: { top: `${(i + 1) * HH}px` } }, String(i + 1))));
  const cols = h('div', { class: 'cols' });
  const colEls = days.map((d) => h('div', { class: `col ${d === D.today() ? 'today' : ''}`, dataset: { day: d } }));
  for (let i = 1; i < 24; i++) cols.append(h('div', { class: 'hline', style: { top: `${i * HH}px` } }));
  cols.append(...colEls);
  const colsBox = clipOf(cols); tl.append(gutter, colsBox); scroller.append(tl);
  function fitRange() { tl.style.height = `${(H1 - H0) * HH}px`; tl.style.overflow = 'hidden'; for (const x of [gutter, colsBox]) { x.style.position = 'relative'; x.style.top = `${-H0 * HH}px`; x.style.height = `${24 * HH}px`; } if (colsBox !== cols) cols.style.height = `${24 * HH}px`; placeHandles(); }
  // uchwyty w kolumnie godzin: górny przeciągasz w dół = mniej godzin rano, w górę = więcej; dolny tak samo dla wieczoru
  const hTop = h('div', { class: 'range-h top', role: 'slider', 'aria-label': 'Day starts' }, h('i'));
  const hBot = h('div', { class: 'range-h bot', role: 'slider', 'aria-label': 'Day ends' }, h('i'));
  gutter.append(hTop, hBot);
  function placeHandles() { hTop.style.top = `${H0 * HH}px`; hBot.style.top = `${H1 * HH}px`; hTop.title = `${H0}:00`; hBot.title = `${H1}:00`; }
  // przeciąganie uchwytu: siatka stoi w miejscu, przyciemnienie pokazuje godziny do ukrycia, a dymek nową godzinę;
  // zmiana zapisuje się dopiero po puszczeniu palca
  function bindHandle(el, which) {
    let st = null;
    const fmtH = (x) => `${String(x).padStart(2, '0')}:00`;
    el.addEventListener('touchstart', (e) => {
      if (e.touches.length !== 1) return;
      e.stopPropagation(); e.preventDefault(); // preventDefault: iOS nie pokazuje „Select” ani lupy
      st = { y: e.touches[0].clientY, n: which === 'top' ? H0 : H1 };
      st.shade = h('div', { class: 'range-shade' }); cols.append(st.shade);
      st.tip = h('div', { class: 'range-tip' }); document.body.append(st.tip);
      el.classList.add('on'); lock.drag = true; update(e.touches[0].clientY);
    }, { passive: false });
    function update(y) {
      const d = Math.round((y - st.y) / HH);
      const n = which === 'top' ? clamp(H0 + d, 0, H1 - 1) : clamp(H1 + d, H0 + 1, 24);
      if (n !== st.n && navigator.vibrate) navigator.vibrate(4);
      st.n = n;
      const a = which === 'top' ? H0 : n, b = which === 'top' ? n : H1; // przyciemniany pas (godziny, które znikną)
      Object.assign(st.shade.style, { top: `${a * HH}px`, height: `${Math.max(0, b - a) * HH}px` });
      const more = which === 'top' ? n < H0 : n > H1;
      st.tip.textContent = `${which === 'top' ? 'Day starts' : 'Day ends'} ${fmtH(n)}${more ? '  ↕ more hours' : ''}`;
      const gr = gutter.getBoundingClientRect();
      Object.assign(st.tip.style, { left: `${gr.right + 8}px`, top: `${y}px` });
    }
    el.addEventListener('touchmove', (e) => { if (!st) return; e.preventDefault(); e.stopPropagation(); update(e.touches[0].clientY); }, { passive: false });
    const done = (commit) => {
      if (!st) return;
      const n = st.n; st.shade.remove(); st.tip.remove(); st = null;
      el.classList.remove('on'); lock.drag = false;
      if (!commit) return;
      if (which === 'top' && n !== H0) { const keep = scroller.scrollTop + H0 * HH; H0 = n; fitRange(); scroller.scrollTop = Math.max(0, keep - H0 * HH); paint(); }
      else if (which === 'bot' && n !== H1) { H1 = n; fitRange(); paint(); }
      if (S.settings.dayStart !== H0 || S.settings.dayEnd !== H1) { S.settings.dayStart = H0; S.settings.dayEnd = H1; saveSettings(); }
    };
    el.addEventListener('touchend', () => done(true)); el.addEventListener('touchcancel', () => done(false));
  }
  // uchwyty wyłączone: zakres godzin ustawia się w Settings > Day starts / Day ends
  hTop.remove(); hBot.remove();
  fitRange();
  el.append(...[head, allday, scroller].filter(Boolean));

  let dragging = false, dirty = false, nowTimer = null;

  function evBox(seg, day) {
    const { ev, a, b } = seg;
    const c = evColor(ev);
    // skrócona doba (Day starts / Day ends): blok wydarzenia przez północ zaczyna się i kończy na widocznej krawędzi, więc tytuł nie chowa się w ukrytych godzinach
    const va = !seg.pin && seg.cont && b > H0 * 60 ? Math.max(a, H0 * 60) : a, vb = !seg.pin && seg.contEnd && a < H1 * 60 ? Math.min(b, H1 * 60) : b;
    const top = (seg.pin ? seg.top : va) * ppm, height = seg.pin || Math.max(14, (vb - va) * ppm - 1);
    const cross = !ev.task && (seg.cont || seg.contEnd), wd = cross ? D.WD_SHORT[D.dow(ev.endDay)] : '';
    const tLbl = !cross ? D.fmtTime(a) : seg.cont ? (mode === 'week' || (strip && SN > 3) ? `→${D.fmtMs(ev.e)}` : seg.contEnd && !strip ? `until ${wd} ${D.fmtMs(ev.e)}` : `until ${D.fmtMs(ev.e)}`) : mode === 'week' || (strip && SN > 3) ? D.fmtTime(a) : `${D.fmtTime(a)} → ${strip ? '' : wd + ' '}${D.fmtMs(ev.e)}`;
    const editable = canEdit(ev); // przenosić można także wydarzenia przechodzące przez północ; długość zmienia się tylko przy wydarzeniu w obrębie jednego dnia
    const resizable = editable && !seg.cont && !seg.contEnd;
    const time = `${D.fmtTime(a)}–${D.fmtTime(b === 1440 ? 1440 : b)}`;
    const short = !!seg.pin || height < 34 * TS;
    const node = h('div', {
      class: `ev ${seg.pin ? (seg.two ? 'pin' : 'pin one') : height < 30 * TS ? 's' : ''} ${seg.cont ? 'cont' : ''} ${editable ? 'editable' : ''} ${ev.task ? 'task' : ''} ${ev.done ? 'done' : ''}`, dataset: { key: ev.key },
      style: { top: `${top}px`, height: `${height}px`, '--c': c, '--bg': bgTint(c, 0.3), '--fg': fgTint(c, 0.62) },
    },
    !short && h('div', { class: 'm tmr' }, ev.allDay ? '' : tLbl),
    h('div', { class: 't' }, ev.task ? taskDot(ev) : null, seg.pin ? h('span', { class: 'tx' }, ev.title || '(No title)') : ev.title || '(No title)', short && !seg.pin ? h('span', { class: 'tm' }, ' ' + tLbl) : null),
    height >= 84 * TS && ev.location ? h('div', { class: 'm loc' }, ev.location) : null,
    null); // bez uchwytu do rozciągania: długość zmienia się w edytorze
    void time;
    if (!seg.pin && height >= 30 * TS) { // tytuł kończy się wielokropkiem na pełnej linii, zamiast być przeciętym w połowie liter
      const wk = mode === 'week', lh = (wk ? 13 : FZ === 13 ? 15.5 : 19) * TS, n = Math.max(1, Math.floor((height - (wk ? 4 : 6) - (short ? 0 : lh) - (height >= 84 * TS && ev.location ? lh : 0)) / lh));
      const t = node.querySelector('.t'); if (n === 1) t.classList.add('one'); else if (n < 8) { t.classList.add('cl'); t.style.webkitLineClamp = String(n); }
    }
    const gr = gradOf(ev);
    if (gr && ev.task) { node.classList.add('task-grad'); node.style.setProperty('--tg', `linear-gradient(180deg, ${gr.a}, ${gr.b})`); } // zadanie: gradient tylko na belce
    else if (gr) { node.classList.add('has-grad', gr.light ? 'g-light' : 'g-dark'); node.style.background = gr.css; node.style.setProperty('--gbar', gr.bar); }
    if (ev.bgImage) { // obraz tła: od razu z pamięci, inaczej dociągany w tle
      node.classList.add('has-img');
      const put = (u) => { if (u) node.style.backgroundImage = `linear-gradient(rgba(0,0,0,.28), rgba(0,0,0,.5)), url("${u}")`; };
      const now = imageUrlNow(ev.bgImage); if (now) put(now); else eventImageUrl(ev.bgImage).then((u) => { put(u); if (u) try { node.animate([{ opacity: .25 }, {}], { duration: 500, easing: 'ease-out' }); } catch { /* */ } });
    }
    return node;
  }

  function chip(ev, day) {
    const c = evColor(ev);
    const span = ev.e - ev.s;
    const idx = day - ev.s + 1;
    void span; void idx; // licznik „n/N” zbędny: wielodniowe wydarzenia są jednym paskiem przez kolumny
    const gr = gradOf(ev);
    return h('button', { class: `chip ${ev.task ? 'task' : ''} ${ev.done ? 'done' : ''} ${gr ? (ev.task ? 'task-grad' : 'has-grad ' + (gr.light ? 'g-light' : 'g-dark')) : ''}`, style: { '--c': c, '--bg': bgTint(c, 0.34), '--fg': fgTint(c, 0.7), ...(gr ? (ev.task ? { '--tg': `linear-gradient(180deg, ${gr.a}, ${gr.b})` } : { '--gbar': gr.bar, background: gr.css }) : {}) }, dataset: { key: ev.key }, onclick: () => ctx.openEvent(ev) },
      h('span', { class: 'ct' }, ev.task ? taskDot(ev) : null, ev.title || '(No title)'));
  }

  const fade = createFader(); const born = performance.now();
  function paint() {
    const h0 = performance.now() - born > 400 ? allday.getBoundingClientRect().height : 0;
    paintNow(); if (h0) easeHeight(allday, h0);
    fade([...colEls.flatMap((c) => [...c.querySelectorAll('.ev')]), ...allday.querySelectorAll('.chip')], (e) => { const day = e.parentElement.dataset.day || ''; return [`${day}|${e.dataset.key}`, `${day}|${e.textContent}`]; });
  }
  function paintNow() {
    if (dragging || ad || (g && g.node && g.mode === 'pending')) { dirty = true; return; }
    dirty = false;
    // całodniowe
    const adTop = allday.scrollTop; allday.replaceChildren(); allday.style.maxHeight = '';
    // wydarzenia całodniowe: wielodniowe to jeden pasek rozciągnięty przez kolumny dni (jak w Fantastical)
    const items = new Map();
    days.forEach((d, i) => { for (const ev of dayData(d).allDay) { const it = items.get(ev.key); if (it) it.to = i + 1; else items.set(ev.key, { ev, from: i, to: i + 1 }); } });
    // kolejność ręczna: pozycja leży zawsze pod wszystkimi wcześniejszymi w swoich dniach
    const cmp = adSorter(), list = [...items.values()].sort((p, q) => cmp(p.ev, q.ev)), depth = Array(nd).fill(0);
    for (const it of list) { it.lane = Math.max(...depth.slice(it.from, it.to)); for (let i = it.from; i < it.to; i++) depth[i] = it.lane + 1; }
    allday.classList.toggle('empty', list.length === 0);
    if (list.length) {
      // zwijanie jak w Google: zwinięte pokazuje 5 wierszy, nadmiar jako „+N” w szóstym pod każdym dniem; wysokość tylko tyle, ile trzeba w widocznych dniach (jak w Fantastical)
      const LIMIT = 5;
      let open = false; try { open = localStorage.getItem('kal.adOpen') === '1'; } catch { /* brak pamięci */ }
      const inVis = (it) => it.to > LO && it.from <= HI;
      const rows = Math.max(1, ...list.filter(inVis).map((it) => it.lane + 1));
      const over = rows > LIMIT;
      const shown = rows; // zwinięte: wszystkie są w pasku, widać 5 wierszy, resztę przewija się palcem
      allday.classList.toggle('ad-open', over && open);
      const tog = over ? h('button', { class: 'ad-tog' + (open ? ' up' : ''), type: 'button', 'aria-label': open ? 'Show fewer' : 'Show all', onclick: (e) => { e.stopPropagation(); try { localStorage.setItem('kal.adOpen', open ? '0' : '1'); } catch { /* brak pamięci */ } paint(); } },
        h('span', { html: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9.5l6 6 6-6"/></svg>' })) : null;
      allday.append(h('div', { class: 'gutter ad-label' }, 'all day', tog));
      const wrap = h('div', { class: 'ad-grid', style: { gridTemplateColumns: `repeat(${nd}, minmax(0, 1fr))` } });
      if (shown < rows) {
        for (let i = 0; i < nd; i++) {
          const hid = list.filter((it) => it.lane >= shown && it.from <= i && it.to > i).length;
          if (hid) wrap.append(h('button', { class: 'ad-more', type: 'button', style: { gridColumn: `${i + 1} / ${i + 2}`, gridRow: String(shown + 1) }, onclick: (e) => { e.stopPropagation(); try { localStorage.setItem('kal.adOpen', '1'); } catch { /* brak pamięci */ } paint(); } }, `+${hid}`));
        }
      }
      for (const it of list) {
        if (it.lane >= shown) continue;
        const c = chip(it.ev, days[it.from]);
        c.style.gridColumn = `${it.from + 1} / ${it.to + 1}`; c.style.gridRow = String(it.lane + 1);
        if (!it.ev.task && days[it.from] > it.ev.s) c.classList.add('cl');
        if (!it.ev.task && days[it.to - 1] < it.ev.e - 1) c.classList.add('cr');
        // tytuł zawsze w pierwszym widocznym dniu: pasek zaczynający się w ukrytej kolumnie (poza ekranem) ma wcięty tekst
        if (it.to - it.from > 1) c.classList.add('span'); // tytuł paska wielodniowego trzyma się lewej krawędzi ekranu (pinTitles)
        wrap.append(c);
      }
      allday.append(clipOf(wrap));
      requestAnimationFrame(pinTitles);
      if (over && !open) { // wysokość dokładnie na 5 wierszy; dalsze wiersze pod palcem
        const r = [...wrap.children].filter((c) => c.style.gridRow === String(LIMIT + 1)).map((c) => c.offsetTop)[0];
        const top = wrap.getBoundingClientRect().top - allday.getBoundingClientRect().top;
        if (r) allday.style.maxHeight = `${Math.round(top + r - 2 + 6)}px`;
      }
      allday.scrollTop = adTop;
    }
    // oś czasu
    days.forEach((d, i) => {
      const col = colEls[i]; col.replaceChildren();
      const textMin = (mode === 'week' ? 30 : 44) * TS / ppm; // wysokość linii godziny + tytułu w minutach
      const indent = mode === 'week' ? 4 : 8;
      const colW = col.clientWidth || innerWidth / nd, wk = mode === 'week';
      const src = dayData(d).timed.map((t) => {
        if (!t.ev.noEnd) return { ...t };
        const px = pinH(t.ev, colW, FZ, TS, 1), a = Math.min(t.a, 1440 - px / ppm); return { ...t, b: a + px / ppm, pin: px, top: a };
      });
      // druga linia tytułu tylko wtedy, gdy blok niczego przez to nie zasłoni
      for (const t of src) if (t.pin) { const px = pinH(t.ev, colW, FZ, TS), b2 = t.top + px / ppm; if (px > t.pin && b2 <= 1440 && !src.some((o) => o !== t && o.a < b2 && o.b > t.top)) { t.pin = px; t.b = b2; t.two = true; } }
      const segs = layoutCluster(src, textMin);
      for (const seg of segs) {
        const node = evBox(seg, d);
        const off = seg.depth * indent, w = `(100% - ${off}px) / ${seg.n}`;
        node.style.left = `calc(${off}px + ${w} * ${seg.col} + 1px)`;
        node.style.width = `calc(${w} - 3px)`;
        if (seg.depth) node.classList.add('stacked');
        node._seg = seg; node._day = d;
        // czas dojazdu: kreskowany blok nad wydarzeniem, w tej samej kolumnie
        if (seg.ev.travel && !seg.cont && !seg.ev.allDay) {
          const t0 = Math.max(0, seg.a - seg.ev.travel), th = (seg.a - t0) * ppm;
          if (th > 2) col.append(h('div', { class: 'travel-blk', style: { top: `${t0 * ppm}px`, height: `${th}px`, left: node.style.left, width: node.style.width, '--c': evColor(seg.ev) } },
            th >= 16 ? h('span', {}, `🚗 ${travelLbl(seg.ev.travel)} · Leave ${D.fmtTime(((seg.a - seg.ev.travel) % 1440 + 1440) % 1440)}`) : null));
        }
        col.append(node);
      }
    });
    updateNow();
  }
  function updateNow() {
    $now?.remove(); $now = null; $nowLbl?.remove(); $nowLbl = null;
    for (const hl of gutter.querySelectorAll('.hl.dim')) hl.classList.remove('dim');
    const i = days.indexOf(D.today());
    if (i < 0) return;
    const min = D.nowMin();
    $now = h('div', { class: 'now', style: { top: `${min * ppm}px` } }, h('i'));
    colEls[i].append($now);
    // czerwona godzina w kolumnie godzin, zamiast najbliższej pełnej godziny
    $nowLbl?.remove(); $nowLbl = h('div', { class: 'now-lbl', style: { top: `${min * ppm}px` } }, D.fmtTime(min)); gutter.append($nowLbl);
    for (const hl of gutter.querySelectorAll('.hl')) hl.classList.toggle('dim', Math.abs(parseFloat(hl.style.top) - min * ppm) < 18);
  }
  let $now = null, $nowLbl = null;

  // --- powiększanie dwoma palcami (w pionie): rozsunięcie = wyższe godziny, ściśnięcie = niższe --------------------
  const HH_MIN = Math.round(36 * TS), HH_MAX = Math.round(260 * TS);
  function setHH(v) {
    HH = v; ppm = v / 60;
    fitRange();
    gutter.querySelectorAll('.hl').forEach((x, i) => { x.style.top = `${(i + 1) * HH}px`; });
    cols.querySelectorAll('.hline').forEach((x, i) => { x.style.top = `${(i + 1) * HH}px`; });
    paint();
  }
  let pinch = null;
  const pDist = (t) => Math.max(24, Math.abs(t[0].clientY - t[1].clientY));
  scroller.addEventListener('touchstart', (e) => {
    if (e.touches.length !== 2) return;
    end(false); g = null; // dwa palce: anuluj ewentualne przenoszenie wydarzenia
    const r = scroller.getBoundingClientRect(), midY = (e.touches[0].clientY + e.touches[1].clientY) / 2 - r.top;
    pinch = { d0: pDist(e.touches), hh0: HH, min: (scroller.scrollTop + midY) / ppm + H0 * 60, midY, raf: 0 };
  }, { passive: true });
  scroller.addEventListener('touchmove', (e) => {
    if (!pinch || e.touches.length !== 2) return;
    e.preventDefault();
    const r = scroller.getBoundingClientRect();
    pinch.midY = (e.touches[0].clientY + e.touches[1].clientY) / 2 - r.top;
    pinch.next = clamp(Math.round(pinch.hh0 * pDist(e.touches) / pinch.d0), HH_MIN, HH_MAX);
    if (pinch.raf) return;
    pinch.raf = requestAnimationFrame(() => {
      if (!pinch) return; pinch.raf = 0;
      if (pinch.next !== HH) setHH(pinch.next);
      scroller.scrollTop = (pinch.min - H0 * 60) * ppm - pinch.midY; // godzina pod palcami zostaje w miejscu
    });
  }, { passive: false });
  const pinchEnd = (e) => {
    if (!pinch || (e.touches && e.touches.length >= 2)) return;
    cancelAnimationFrame(pinch.raf); pinch = null;
    const base = Math.round(HH / TS); if (hourOf(HK) !== base) { S.settings.hourBy = { ...S.settings.hourBy, [HK]: base }; saveSettings(); }
  };
  scroller.addEventListener('touchend', pinchEnd); scroller.addEventListener('touchcancel', pinchEnd);
  el.addEventListener('gesturestart', (e) => e.preventDefault()); // Safari: bez powiększania całej strony
  nowTimer = setInterval(updateNow, 30000);

  // --- gesty -------------------------------------------------------------------------------------------
  const geo = () => { const r = cols.getBoundingClientRect(); return { left: r.left, top: r.top, w: r.width / nd }; };
  let g = null; // stan gestu
  const findSeg = (node) => ({ ev: node._seg.ev, seg: node._seg, day: node._day });
  let raf = 0, lastPt = null;

  // przenoszony klocek jest półprzezroczysty: samo tło na osobnej warstwie, a tekst, belka i ramka zostają w pełni czytelne
  function seeThrough(gh, node) {
    const cs = getComputedStyle(node), l = h('div', { class: 'gbg' });
    for (const k of ['backgroundColor', 'backgroundImage', 'backgroundSize', 'backgroundPosition', 'backgroundRepeat']) l.style[k] = cs[k];
    gh.prepend(l); gh.classList.add('see');
  }
  function mkGhost(node, label) {
    const gh = node.cloneNode(true); gh.classList.add('ghost');
    // pozycja w pikselach względem całej siatki: procenty z kolumny dnia liczone od siatki rozciągały ducha na wszystkie dni
    { const nr = node.getBoundingClientRect(), cr = cols.getBoundingClientRect(); gh.style.left = `${nr.left - cr.left}px`; gh.style.width = `${nr.width}px`; }
    gh.querySelector('.grip')?.remove();
    gh.append(h('div', { class: 'drag-time' }, label || ''));
    seeThrough(gh, node); cols.append(gh); node.classList.add('lifted');
    return gh;
  }
  // blok z siatki przeciągnięty nad pasek całodniowy: pod palcem płynie jako pasek, a po puszczeniu traci godzinę
  function overAllDay(pt, ge) {
    const on = g.mode === 'drag' && pt.y < scroller.getBoundingClientRect().top;
    if (!on) { if (g.fly) { g.fly.remove(); g.fly = null; g.ghost.style.visibility = ''; allday.classList.remove('ad-over'); } g.toAll = null; return false; }
    if (!g.fly) {
      const cs = g.node.style; g.lbl = h('div', { class: 'drag-time' });
      g.fly = h('div', { class: 'chip chip-ghost fly', style: { '--c': cs.getPropertyValue('--c'), '--bg': cs.getPropertyValue('--bg'), '--fg': cs.getPropertyValue('--fg'), position: 'fixed', width: `${g.fw = Math.max(64, g.node.offsetWidth)}px`, margin: 0, zIndex: 60 } }, h('span', { class: 'ct' }, g.ev.title || '(No title)'), g.lbl);
      document.body.append(g.fly); g.ghost.style.visibility = 'hidden'; allday.classList.add('ad-over'); sound('pick');
    }
    const day = days[nd === 1 ? 0 : clamp(Math.floor((pt.x - ge.left) / ge.w), LO, HI)]; g.toAll = day;
    Object.assign(g.fly.style, { left: `${clamp(pt.x - g.fw / 2, 12, innerWidth - 12 - g.fw)}px`, top: `${pt.y - 14}px` });
    g.lbl.textContent = `${D.WD_SHORT[D.dow(day)]} ${D.ymd(day).d} · all day`; return true;
  }
  function place(pt) {
    const ge = geo();
    if (overAllDay(pt, ge)) return;
    const min = (pt.y - ge.top) / ppm;
    if (g.mode === 'drag') {
      const idx = nd === 1 ? 0 : clamp(Math.floor((pt.x - ge.left) / ge.w), LO, HI);
      const pin = g.seg.pin, dur = pin ? SNAP : g.seg.b - g.seg.a;
      let start = snap(min - g.grab); start = clamp(start, 0, 1440 - dur);
      g.idx = idx; g.start = start; g.end = start + dur;
      Object.assign(g.ghost.style, { top: `${start * ppm}px`, left: `${idx * ge.w + 2}px`, width: `${ge.w - 5}px`, height: `${pin || dur * ppm - 1}px` });
      g.ghost.querySelector('.drag-time').textContent = `${D.fmtTime(start)}${pin ? '' : '–' + D.fmtTime(g.end)}${nd > 1 ? ' · ' + D.WD_SHORT[D.dow(days[idx])] : ''}`;
    } else if (g.mode === 'resize') {
      let end = snap(min); end = clamp(end, g.seg.a + SNAP, 1440);
      g.end = end;
      g.ghost.style.height = `${(end - g.seg.a) * ppm - 1}px`;
      g.ghost.querySelector('.drag-time').textContent = `${D.fmtTime(g.seg.a)}–${D.fmtTime(end)}`;
    }
  }
  function autoscroll() {
    if (!g || !(g.mode === 'drag' || g.mode === 'resize') || !lastPt) { raf = 0; return; }
    if (!g.armed) { raf = requestAnimationFrame(autoscroll); return; }
    const r = scroller.getBoundingClientRect(); let dy = 0;
    if (lastPt.y < r.top) { /* nad paskiem całodniowym siatka stoi */ } else if (lastPt.y < r.top + 56) dy = -Math.ceil((r.top + 56 - lastPt.y) / 5);
    else if (lastPt.y > r.bottom - 56) dy = Math.ceil((lastPt.y - (r.bottom - 56)) / 5);
    if (dy) { scroller.scrollTop += clamp(dy, -18, 18); place(lastPt); }
    raf = requestAnimationFrame(autoscroll);
  }
  function begin(mode, node, pt) {
    if (!node.isConnected) { g = null; return; }
    const { ev, seg, day } = findSeg(node);
    const ge = geo();
    g = { ...g, mode, ev, seg, day, node, grab: (pt.y - ge.top) / ppm - seg.a };
    g.ghost = mkGhost(node, '');
    dragging = true; lock.drag = true;
    sound('lift'); if (navigator.vibrate) navigator.vibrate(8);
    document.body.classList.add('no-select');
    g.ghost.querySelector('.drag-time').textContent = seg.pin ? D.fmtTime(seg.a) : `${D.fmtTime(seg.a)}–${D.fmtTime(seg.b)}`; lastPt = pt; raf = requestAnimationFrame(autoscroll);
  }
  function end(commit) {
    if (!g) return;
    clearTimeout(g.timer); cancelAnimationFrame(raf);
    const wasDrag = g.mode === 'drag' || g.mode === 'resize';
    const gg = g; g = null;
    if (wasDrag) {
      if (commit) sound('drop');
      gg.ghost.remove(); gg.fly?.remove(); allday.classList.remove('ad-over'); gg.node.classList.remove('lifted');
      dragging = false; lock.drag = false; document.body.classList.remove('no-select');
      if (commit && gg.armed) {
        const { ev, seg } = gg;
        if (gg.toAll != null) ctx.toAllDay(ev, gg.toAll);
        else if (gg.mode === 'drag') {
          const day = days[gg.idx];
          if (!(day === gg.day && gg.start === seg.a)) {
            // odcinek wydarzenia wielodniowego: przesuwamy cały czas trwania o różnicę położenia odcinka
            const offMs = D.msAt(gg.day, seg.a) - ev.s;
            const startMs = D.msAt(day, gg.start) - offMs; ctx.reschedule(ev, { startMs, endMs: startMs + (ev.e - ev.s) }, 'move');
          }
        } else if (gg.end !== seg.b) {
          ctx.reschedule(ev, { startMs: ev.s, endMs: D.msAt(gg.day, gg.end) }, 'resize');
        }
      }
      if (dirty) paint();
    }
  }
  bindPointer(scroller, {
    down(pt, e) {
      if (lock.drag || pinch) return false;
      const node = e.target.closest?.('.ev:not(.ghost)');
      g = { start: pt, mode: 'pending', moved: false, isTouch: e.type === 'touchstart' };
      if (node) {
        const { ev } = findSeg(node);
        g.node = node; g.target = 'ev';
        // przeniesienie i zmiana długości dopiero po przytrzymaniu (HOLD ms) bez ruchu; zwykłe przesunięcie palcem to przewijanie albo zmiana dnia
        if (node.classList.contains('editable')) {
          const mode = 'drag'; // przytrzymanie zawsze przenosi
          g.timer = setTimeout(() => { if (g && g.mode === 'pending' && !g.moved) begin(mode, node, g.start); }, HOLD);
        }
        else g.timer = setTimeout(() => { if (g && g.mode === 'pending' && !g.moved) { g.mode = 'locked'; ctx.readOnly(ev); } }, 480);
      } else {
        g.target = 'empty';
        g.timer = setTimeout(() => {
          if (g && g.mode === 'pending' && !g.moved) {
            const ge = geo(); const day = days[nd === 1 ? 0 : clamp(Math.floor((g.start.x - ge.left) / ge.w), LO, HI)];
            const min = clamp(snap((g.start.y - ge.top) / ppm - 30), 0, 1380);
            g.mode = 'created'; sound('pick'); if (navigator.vibrate) navigator.vibrate(8);
            ctx.createAt(day, min);
          }
        }, 480);
      }
    },
    move(pt, e) {
      if (!g) return;
      lastPt = pt;
      const dist = Math.hypot(pt.x - g.start.x, pt.y - g.start.y);
      if (g.mode === 'pending') {
        if (dist > 8) {
          g.moved = true;
          clearTimeout(g.timer);
        }
        return;
      }
      if (g.mode === 'drag' || g.mode === 'resize') { if (e.cancelable) e.preventDefault(); if (!g.armed && dist > SLOP) g.armed = true; if (g.armed) place(pt); }
    },
    up(pt) {
      if (!g) return;
      if (g.mode === 'pending' && !g.moved && g.target === 'ev') { const { ev } = findSeg(g.node); clearTimeout(g.timer); g = null; if (dirty) paint(); ctx.openEvent(ev); return; }
      const wasPending = g.mode === 'pending';
      end(true);
      g = null;
      if (wasPending && dirty) paint();
    },
    cancel() { const wasPending = g && g.mode === 'pending'; end(false); g = null; if (wasPending && dirty) paint(); },
  });

  // --- przeciąganie wydarzeń i zadań całodniowych (przytrzymanie HOLD ms) --------------------------------------------
  // upuszczenie w pasku całodniowym = inny dzień; upuszczenie na siatce godzin = zaplanowane na tę godzinę (60 min), już nie całodniowe
  let ad = null, adSkipClick = false;
  const adPt = (e) => { const t = e.touches ? (e.touches[0] || e.changedTouches[0]) : e; return { x: t.clientX, y: t.clientY }; };
  function adTarget(pt) {
    const ge = geo();
    const idx = nd === 1 ? 0 : clamp(Math.floor((pt.x - ge.left) / ge.w), LO, HI);
    const sr = scroller.getBoundingClientRect();
    if (pt.y < sr.top || !ad.free) { // w belce: dzień (tylko edytowalne) i miejsce między innymi pozycjami
      const col = ad.free ? idx : ad.idx0; // pasek wielodniowy przesuwa się o tyle dni, o ile przesunął się palec
      const rows = [...allday.querySelectorAll('.ad-grid .chip')].filter((c) => c !== ad.node && +c.style.gridColumnStart <= col + 1 && +c.style.gridColumnEnd > col + 1).map((c) => ({ c, r: c.getBoundingClientRect() })).sort((a, b) => a.r.top - b.r.top);
      const k = rows.filter((x) => (x.r.top + x.r.bottom) / 2 < pt.y).length;
      return { idx: col, day: ad.ev.task ? days[col] : ad.ev.s + col - ad.idx0, min: null, before: rows[k]?.c.dataset.key || null, after: rows[k - 1]?.c.dataset.key || null, y: rows[k] ? rows[k].r.top - 1 : rows[k - 1] ? rows[k - 1].r.bottom + 1 : null };
    }
    return { idx, day: days[idx], min: clamp(snap((pt.y - ge.top) / ppm - (ad.ev.task ? 12 / ppm : 30)), 0, ad.ev.task ? 1425 : 1380) };
  }
  function adPlace(pt) {
    ad.pt = pt;
    const t = adTarget(pt); ad.t = t;
    Object.assign(ad.ghost.style, { left: `${Math.max(12, Math.min(pt.x - ad.dx, innerWidth - 16 - ad.gw))}px`, top: `${pt.y - ad.dy}px` });
    const ge = geo();
    if (t.min == null) {
      ad.box.hidden = true;
      const ar = allday.getBoundingClientRect(), show = t.y != null && t.y > ar.top - 4 && t.y < ar.bottom + 4; ad.line.hidden = !show; // linia: tu trafi po puszczeniu
      if (show) Object.assign(ad.line.style, { top: `${t.y}px`, left: `${ge.left + t.idx * ge.w + 2}px`, width: `${ge.w - 4}px` });
      const spot = `${t.idx}|${t.before}`; if (ad.spot != null && ad.spot !== spot) sound('pick'); ad.spot = spot;
      ad.label.textContent = `${D.WD_SHORT[D.dow(t.day)]} ${D.ymd(t.day).d} · all day`;
      ad.label.style.display = t.idx === ad.idx0 ? 'none' : ''; // ten sam dzień: zmienia się tylko kolejność, etykieta zasłaniałaby wiersze
    } else {
      ad.box.hidden = false; ad.line.hidden = true; ad.spot = null; ad.label.style.display = '';
      Object.assign(ad.box.style, { top: `${t.min * ppm}px`, left: `${t.idx * ge.w + 2}px`, width: `${ge.w - 5}px`, height: `${ad.ev.task ? pinH(ad.ev, ge.w, FZ, TS) : 60 * ppm - 1}px` });
      ad.label.textContent = `${nd > 1 ? D.WD_SHORT[D.dow(t.day)] + ' ' : ''}${D.fmtTime(t.min)}${ad.ev.task ? '' : '–' + D.fmtTime(Math.min(1440, t.min + 60))}`;
    }
  }
  function adScroll() {
    if (!ad || !ad.lifted) return;
    if (!ad.armed) { ad.raf = requestAnimationFrame(adScroll); return; }
    const r = scroller.getBoundingClientRect(), y = ad.pt.y; let dy = 0;
    { const ar = allday.getBoundingClientRect(); // długa belka przewija się sama przy krawędzi
      if (allday.scrollHeight > allday.clientHeight + 2 && y < ar.bottom) { const v = y < ar.top + 16 ? -3 : y > ar.bottom - 18 ? 3 : 0; if (v) { const b0 = allday.scrollTop; allday.scrollTop += v; if (allday.scrollTop !== b0) adPlace(ad.pt); } } }
    if (ad.free && y > r.top && y < r.top + 48) dy = -Math.ceil((r.top + 48 - y) / 4);
    else if (y > r.bottom - 56) dy = Math.ceil((y - (r.bottom - 56)) / 4);
    if (dy) { scroller.scrollTop += clamp(dy, -16, 16); adPlace(ad.pt); }
    ad.raf = requestAnimationFrame(adScroll);
  }
  function adLift() {
    const node = ad.node, r = node.getBoundingClientRect();
    ad.lifted = true; dragging = true; lock.drag = true; document.body.classList.add('no-select');
    sound('lift'); if (navigator.vibrate) navigator.vibrate(8);
    ad.dx = ad.start.x - r.left; ad.dy = ad.start.y - r.top;
    ad.ghost = node.cloneNode(true); ad.ghost.classList.add('chip-ghost');
    Object.assign(ad.ghost.style, { position: 'fixed', width: `${r.width}px`, height: `${r.height}px`, margin: 0, zIndex: 60, gridColumn: '', gridRow: '' });
    ad.label = h('div', { class: 'drag-time' }); ad.ghost.append(ad.label); seeThrough(ad.ghost, node);
    document.body.append(ad.ghost);
    ad.gw = r.width; // przenoszony pasek wygląda tak samo jak przed podniesieniem
    ad.box = h('div', { class: 'ev ghost ad-drop', hidden: true, style: { '--c': ad.node.style.getPropertyValue('--c'), '--bg': ad.node.style.getPropertyValue('--bg'), '--fg': ad.node.style.getPropertyValue('--fg') } }, h('div', { class: 't' }, ad.ev.title || '(No title)'));
    cols.append(ad.box);
    ad.line = h('div', { class: 'ad-line', hidden: true }); document.body.append(ad.line);
    node.classList.add('lifted');
    adPlace(ad.start); ad.raf = requestAnimationFrame(adScroll);
  }
  function adEnd(commit) {
    if (!ad) return;
    const a = ad; ad = null;
    clearTimeout(a.timer); cancelAnimationFrame(a.raf);
    window.removeEventListener('touchmove', adMove, { passive: false }); window.removeEventListener('touchend', adUp); window.removeEventListener('touchcancel', adCancel);
    window.removeEventListener('mousemove', adMove); window.removeEventListener('mouseup', adUp);
    if (!a.lifted) return;
    adSkipClick = true; setTimeout(() => { adSkipClick = false; }, 400);
    if (commit) sound('drop');
    a.ghost.remove(); a.box.remove(); a.line.remove(); a.node.classList.remove('lifted');
    dragging = false; lock.drag = false; document.body.classList.remove('no-select');
    if (commit && a.armed && a.t) {
      if (a.t.min == null && (a.t.before || a.t.after)) { // nowe miejsce w kolejności
        const all = new Map(); for (const d of days) for (const ev of dayData(d).allDay) all.set(ev.key, ev);
        const me = adHash(a.ev), ord = [...new Set([...adOrder(), ...[...all.values()].sort(adSorter()).map(adHash)])].filter((x) => x !== me);
        const at = a.t.before ? ord.indexOf(adHash(all.get(a.t.before))) : ord.indexOf(adHash(all.get(a.t.after))) + 1;
        ord.splice(at < 0 ? ord.length : at, 0, me); setAllDayOrder(ord);
      }
      if (a.free) ctx.dropAllDay(a.ev, a.t.day, a.t.min);
    }
    if (dirty) paint();
  }
  function adMove(e) {
    if (!ad) return;
    const pt = adPt(e);
    if (!ad.lifted) { if (Math.hypot(pt.x - ad.start.x, pt.y - ad.start.y) > 8) adEnd(false); return; }
    if (e.cancelable) e.preventDefault();
    if (!ad.armed && Math.hypot(pt.x - ad.start.x, pt.y - ad.start.y) > SLOP) ad.armed = true;
    if (ad.armed) adPlace(pt);
  }
  const adUp = () => adEnd(true), adCancel = () => adEnd(false);
  function adDown(e) {
    if (lock.drag || pinch || ad || (e.touches && e.touches.length > 1)) return;
    const node = e.target.closest?.('.chip'); if (!node) return;
    const ev = findChipEv(node); if (!ev) return;
    ad = { node, ev, start: adPt(e), lifted: false, free: !!(ev.task || canEdit(ev)) }; // cudzych wydarzeń nie da się przełożyć na inny dzień, ale można zmienić ich kolejność
    { const ge = geo(); ad.idx0 = nd === 1 ? 0 : clamp(Math.floor((ad.start.x - ge.left) / ge.w), LO, HI); }
    ad.timer = setTimeout(() => { if (ad && !ad.lifted) adLift(); }, HOLD);
    if (e.touches) { window.addEventListener('touchmove', adMove, { passive: false }); window.addEventListener('touchend', adUp); window.addEventListener('touchcancel', adCancel); }
    else { window.addEventListener('mousemove', adMove); window.addEventListener('mouseup', adUp); }
  }
  function findChipEv(node) { const k = node.dataset.key; for (const d of days) for (const ev of dayData(d).allDay) if (ev.key === k) return ev; return null; }
  allday.addEventListener('touchstart', adDown, { passive: true });
  allday.addEventListener('touchmove', (e) => { if (ad?.lifted && e.cancelable) e.preventDefault(); }, { passive: false }); // stały nasłuch: iOS nie zawsze uwzględnia ten dodany w trakcie dotyku
  allday.addEventListener('mousedown', (e) => { if (!('ontouchstart' in window)) adDown(e); });
  allday.addEventListener('click', (e) => { if (adSkipClick) { e.stopPropagation(); e.preventDefault(); } }, true);
  allday.addEventListener('contextmenu', (e) => { if (ad) e.preventDefault(); });

  // zabezpieczenie: nowy pojedynczy dotyk w dowolnym miejscu, gdy poprzednie przeciąganie nie dostało końca, zamyka je
  const staleGuard = (e) => { if (e.touches.length === 1 && g && (g.mode === 'drag' || g.mode === 'resize') && !scroller.contains(e.target)) { end(false); g = null; } };
  window.addEventListener('touchstart', staleGuard, { capture: true, passive: true });

  function scrollToDefault() {
    let target;
    if (vis.includes(D.today())) target = Math.max(0, D.nowMin() - 90) * ppm;
    else {
      const first = Math.min(...vis.map((d) => dayData(d).timed[0]?.a ?? 1440));
      target = (first < 1440 ? Math.max(0, first - 60) : 7 * 60) * ppm;
    }
    scroller.scrollTop = Math.max(0, target - H0 * HH);
  }
  paint();
  return {
    el, paint, scroller, kind: mode, anchor,
    adHeight: () => allday.getBoundingClientRect().height, adFrom: (h0) => easeHeight(allday, h0),
    getScroll: () => scroller.scrollTop, setScroll: (v) => { scroller.scrollTop = v; },
    strip, slideBy(dx) { for (const e of stripEls) { e.style.transition = 'none'; e.style.transform = `translateX(calc(${-SP}% + ${dx}px))`; } pinTitles(); },
    colW: () => (stripEls[0] ? stripEls[0].parentElement.clientWidth / SN : 0),
    settle(dir) { // dir: 1 = następny dzień, -1 = poprzedni, 0 = wróć
      const w = stripEls[0] ? stripEls[0].parentElement.clientWidth / SN : 0;
      for (const e of stripEls) { e.style.transition = 'transform .5s cubic-bezier(.2,.8,.2,1)'; e.style.transform = `translateX(calc(${-SP}% - ${dir * w}px))`; }
      const t0 = performance.now(); const loop = () => { pinTitles(); if (performance.now() - t0 < 540) requestAnimationFrame(loop); }; requestAnimationFrame(loop);
      return new Promise((res) => setTimeout(res, 515));
    },
    scrollToDefault, scrollToNow: () => scroller.scrollTo({ top: Math.max(0, (D.nowMin() - 90) * ppm - H0 * HH), behavior: 'smooth' }),
    destroy() { clearInterval(nowTimer); end(false); adEnd(false); window.removeEventListener('touchstart', staleGuard, { capture: true }); },
  };
}
