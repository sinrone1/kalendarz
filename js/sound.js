// Dźwięki interfejsu syntetyzowane w Web Audio (bez plików): krótkie, ciche, „kalendarzowe” — zastępują wibracje, których przeglądarka na iPhonie nie daje.
let ctx = null, master = null;
let on = (() => { try { return JSON.parse(localStorage.getItem('kal.settings') || '{}').sounds !== false; } catch { return true; } })();
export const setSoundOn = (v) => { on = v !== false; };

function ac() {
  if (!ctx) {
    const C = window.AudioContext || window.webkitAudioContext; if (!C) return null;
    ctx = new C(); master = ctx.createGain(); master.gain.value = 0.6; master.connect(ctx.destination);
  }
  if (ctx.state !== 'running') ctx.resume(); // iOS po powrocie z tła zostawia kontekst w stanie „interrupted”
  return ctx;
}
// iOS odblokowuje dźwięk dopiero po geście: pierwszy dotyk budzi kontekst
const unlock = () => { const a = ac(); if (a) { const b = a.createBuffer(1, 1, 22050), s = a.createBufferSource(); s.buffer = b; s.connect(master); s.start(0); } window.removeEventListener('touchend', unlock, true); window.removeEventListener('click', unlock, true); };
window.addEventListener('touchend', unlock, true); window.addEventListener('click', unlock, true);
window.addEventListener('touchend', () => { if (ctx && ctx.state !== 'running') ctx.resume(); }, { capture: true, passive: true });

// jedno puknięcie: ton szybko opadający (korpus) + ułamek szumu na początku (kontakt palca); całość 25–70 ms, bez melodii
let noiseBuf = null;
function tap(f, { at = 0, vol = 0.8, dur = 0.045, click = 0.35, bright = 2600 } = {}) {
  const a = ctx, t = a.currentTime + 0.005 + at;
  const o = a.createOscillator(), g = a.createGain();
  o.type = 'sine'; o.frequency.setValueAtTime(f * 1.9, t); o.frequency.exponentialRampToValueAtTime(f, t + 0.012);
  g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + 0.0015); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 0.01);
  if (!click) return;
  if (!noiseBuf) { noiseBuf = a.createBuffer(1, Math.ceil(a.sampleRate * 0.012), a.sampleRate); const d = noiseBuf.getChannelData(0); for (let n = 0; n < d.length; n++) d[n] = (Math.random() * 2 - 1) * (1 - n / d.length) ** 3; }
  const b = a.createBufferSource(), fl = a.createBiquadFilter(), ng = a.createGain();
  b.buffer = noiseBuf; fl.type = 'bandpass'; fl.frequency.value = bright; fl.Q.value = 0.8; ng.gain.value = vol * click;
  b.connect(fl); fl.connect(ng); ng.connect(master); b.start(t);
}
// łusz: szum przez filtr, który szybko jedzie w górę i lekko opada; narasta i gaśnie miękko
let windBuf = null;
function whoosh({ dur = 0.28, vol = 1.2, from = 350, to = 2400 } = {}) {
  const a = ctx, t = a.currentTime + 0.005;
  if (!windBuf) { windBuf = a.createBuffer(1, Math.ceil(a.sampleRate * 0.4), a.sampleRate); const d = windBuf.getChannelData(0); for (let n = 0; n < d.length; n++) d[n] = Math.random() * 2 - 1; }
  const b = a.createBufferSource(), fl = a.createBiquadFilter(), g = a.createGain();
  b.buffer = windBuf; fl.type = 'bandpass'; fl.Q.value = 1.1;
  fl.frequency.setValueAtTime(from, t); fl.frequency.exponentialRampToValueAtTime(to, t + dur * 0.6); fl.frequency.exponentialRampToValueAtTime(to * 0.6, t + dur);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + dur * 0.4); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  b.connect(fl); fl.connect(g); g.connect(master); b.start(t); b.stop(t + dur + 0.01);
}
// podniesienie klocka: krótki, miękki ton w górę („pop”), bez szumu
function pop() {
  const a = ctx, t = a.currentTime + 0.005, o = a.createOscillator(), g = a.createGain();
  o.type = 'sine'; o.frequency.setValueAtTime(340, t); o.frequency.exponentialRampToValueAtTime(620, t + 0.05);
  g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.42, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.075);
  o.connect(g); g.connect(master); o.start(t); o.stop(t + 0.09);
}
// Iron: brzęk żelaza (nieharmoniczne składowe, jak talerz o talerz)
function clank(at = 0, vol = 0.5, f = 520, dur = 0.32) {
  const a = ctx, t = a.currentTime + 0.005 + at;
  [[1, 1], [2.32, 0.6], [3.87, 0.42], [5.41, 0.25]].forEach(([k, v]) => { const o = a.createOscillator(), g = a.createGain(); o.type = 'triangle'; o.frequency.value = f * k; g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol * v * 0.5, t + 0.002); g.gain.exponentialRampToValueAtTime(0.0001, t + dur / Math.sqrt(k)); o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 0.02); });
  tap(120, { at, vol: vol * 1.5, dur: 0.09, click: 0.5, bright: 3200 });
}
// Cyber: krótkie prostokątne bipy jak z interfejsu gry
function blip(f, { at = 0, vol = 0.16, dur = 0.05, to = f } = {}) {
  const a = ctx, t = a.currentTime + 0.005 + at, o = a.createOscillator(), g = a.createGain(), fl = a.createBiquadFilter();
  o.type = 'square'; o.frequency.setValueAtTime(f, t); if (to !== f) o.frequency.exponentialRampToValueAtTime(to, t + dur);
  fl.type = 'lowpass'; fl.frequency.value = 4200; g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + 0.003); g.gain.setValueAtTime(vol, t + dur * 0.6); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(fl); fl.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 0.01);
}
const CYBER = { done: () => [523, 784, 1047, 1568].forEach((f, i) => blip(f, { at: i * 0.055, dur: i === 3 ? 0.13 : 0.05 })), drop: () => { dropAt = Date.now(); blip(620, { vol: 0.12, dur: 0.07, to: 210 }); }, lift: () => blip(300, { vol: 0.1, dur: 0.06, to: 720 }), delete: () => blip(420, { vol: 0.15, dur: 0.16, to: 70 }) };
// Pixel: dźwięki starej konsoli (te same prostokątne bipy: gama w górę, skok, zsuwanie w dół)
const PIXEL = {
  done: () => [659, 880, 1109, 1319, 1760].forEach((f, i) => blip(f, { at: i * 0.05, vol: 0.14, dur: i === 4 ? 0.2 : 0.048 })), add: () => { blip(440, { dur: 0.05 }); blip(660, { at: 0.055, dur: 0.09 }); },
  lift: () => blip(260, { vol: 0.12, dur: 0.13, to: 780 }), drop: () => { dropAt = Date.now(); blip(330, { vol: 0.14, dur: 0.09, to: 110 }); }, delete: () => [494, 392, 311, 233].forEach((f, i) => blip(f, { at: i * 0.06, dur: 0.058 })),
};
// Silk: małe szklane dzwoneczki (czysty ton z cichą składową wyżej, długo wybrzmiewa)
function chime(f, { at = 0, vol = 0.16, dur = 0.7 } = {}) {
  const a = ctx, t = a.currentTime + 0.005 + at;
  for (const [k, v, d] of [[1, 1, 1], [2.76, 0.28, 0.45], [5.4, 0.1, 0.22]]) { const o = a.createOscillator(), g = a.createGain(); o.type = 'sine'; o.frequency.value = f * k; g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol * v, t + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, t + dur * d); o.connect(g); g.connect(master); o.start(t); o.stop(t + dur * d + 0.02); }
}
const SILK = { done: () => [1047, 1319, 1568, 2093].forEach((f, i) => chime(f, { at: i * 0.075, vol: 0.15 })), add: () => { chime(1319, { dur: 0.45 }); chime(1760, { at: 0.08, dur: 0.6 }); }, drop: () => { dropAt = Date.now(); chime(880, { vol: 0.1, dur: 0.3 }); }, delete: () => { chime(988, { vol: 0.12, dur: 0.35 }); chime(740, { at: 0.08, vol: 0.12, dur: 0.5 }); } };
// Calm: prawie cisza, zostają tylko ciche potwierdzenia
const CALM = { done: () => tap(520, { vol: 0.3, dur: 0.11, click: 0 }), drop: () => { dropAt = Date.now(); tap(300, { vol: 0.2, dur: 0.06, click: 0 }); }, delete: () => tap(260, { vol: 0.25, dur: 0.09, click: 0 }), error: () => tap(230, { vol: 0.4, dur: 0.12, click: 0 }) };
const IRON = { done: () => { clank(0, 0.5, 470); clank(0.11, 0.55, 610, 0.42); }, drop: () => { dropAt = Date.now(); clank(0, 0.28, 330, 0.18); } }; // własne dźwięki szablonu
let dropAt = 0; // po odłożeniu klocka komunikat „Task moved” nie dokłada drugiego dźwięku
const view = (f) => () => tap(f, { vol: 0.6, dur: 0.035, click: 0.3 });
// fajerwerki: świst rakiety i głuchy huk z trzaskami; tylko gdy dźwięk jest już odblokowany (bez tego iPhone zagrałby wszystko naraz po pierwszym dotknięciu)
const live = () => ctx && ctx.state === 'running';
let boomAt = 0;
function boom() {
  if (!live() || Date.now() - boomAt < 90) return; boomAt = Date.now();
  whoosh({ dur: 0.38, vol: 0.9, from: 700, to: 160 }); tap(62, { vol: 0.9, dur: 0.34, click: 0.5, bright: 500 });
  for (let i = 0; i < 7; i++) tap(900 + Math.random() * 900, { at: 0.18 + Math.random() * 0.5, vol: 0.07, dur: 0.02, click: 2, bright: 4200 });
}
const SOUNDS = {
  rocket: () => { if (live()) whoosh({ dur: 0.36, vol: 0.28, from: 700, to: 2600 }); },
  boom: () => boom(),
  lift: () => pop(),                                                                             // klocek w górę
  drop: () => { dropAt = Date.now(); tap(290, { vol: 0.5, dur: 0.06, click: 0.18, bright: 1100 }); },   // klocek odłożony: ciche, głuche puknięcie
  close: () => whoosh({ dur: 0.24, vol: 0.7, from: 2000, to: 500 }),                              // zamknięcie: ten sam łusz w dół, cichszy
  open: () => whoosh(),                                                                          // otwarcie szczegółów albo edycji
  done: () => { tap(420, { vol: 0.85 }); tap(640, { at: 0.075, vol: 0.95, dur: 0.055 }); },      // puk-puk, drugie wyżej
  add: () => tap(480, { vol: 0.9, dur: 0.05 }),                                                  // jedno pełne puknięcie
  ok: () => tap(560, { vol: 0.65, dur: 0.035 }),                                                 // lekkie tapnięcie
  undo: () => tap(360, { vol: 0.65, dur: 0.04 }),                                                // lekkie, niższe
  delete: () => tap(300, { vol: 1, dur: 0.07, click: 0.2, bright: 1200 }),                       // głuche stuknięcie
  error: () => { tap(280, { vol: 1, dur: 0.06, click: 0.2, bright: 1000 }); tap(280, { at: 0.1, vol: 1, dur: 0.06, click: 0.2, bright: 1000 }); }, // dwa głuche
  pick: () => tap(760, { vol: 0.5, dur: 0.025, click: 0.4 }),                                    // najkrótsze, przy złapaniu
  // przejścia w zadaniach: w głąb projektu dwa miękkie tony w górę z krótkim łuszem, powrót to samo w dół
  into: () => { whoosh({ dur: 0.22, vol: 0.45, from: 500, to: 1900 }); tap(430, { vol: 0.5, dur: 0.05, click: 0.15 }); tap(645, { at: 0.085, vol: 0.45, dur: 0.07, click: 0.1 }); },
  back: () => { whoosh({ dur: 0.2, vol: 0.35, from: 1700, to: 500 }); tap(600, { vol: 0.45, dur: 0.05, click: 0.15 }); tap(400, { at: 0.085, vol: 0.45, dur: 0.07, click: 0.1 }); },
  unfold: () => { tap(520, { vol: 0.4, dur: 0.03, click: 0.2 }); tap(700, { at: 0.045, vol: 0.35, dur: 0.035, click: 0.1 }); },
  fold: () => { tap(640, { vol: 0.4, dur: 0.03, click: 0.2 }); tap(470, { at: 0.045, vol: 0.35, dur: 0.035, click: 0.1 }); },
  sort: () => [0, 1, 2].forEach((i) => tap(460 + i * 90, { at: i * 0.045, vol: 0.35, dur: 0.03, click: 0.25 })),   // szybkie przetasowanie
  chip0: view(420), chip1: view(460), chip2: view(500), chip3: view(545), chip4: view(590), chip5: view(640),
  // widoki: to samo tapnięcie, minimalnie wyższe im dalej w prawo na pasku
  view_day: view(400), view_days3: view(440), view_week: view(480), view_month: view(525), view_year: view(550), view_agenda: view(575), view_tasks: view(630),
};
export function sound(name) { if (!on || !SOUNDS[name] || (document.documentElement.dataset.tpl === 'calm' && !CALM[name])) return; try { if (ac()) ({ iron: IRON, cyber: CYBER, pixel: PIXEL, calm: CALM, silk: SILK }[document.documentElement.dataset.tpl]?.[name] || SOUNDS[name])(); } catch { /* brak dźwięku to nie błąd */ } }

// dobór dźwięku do komunikatu (toast), żeby nie wpinać się w każde miejsce osobno
export function soundForToast(msg, kind) {
  if (kind === 'error') return sound('error');
  const m = String(msg || '');
  if (/^Done$/.test(m) || /^Syncing|^Re-downloading|^Session/.test(m)) return;
  if (/deleted/i.test(m)) return sound('delete');
  if (/archived/i.test(m)) return sound('fold');
  if (/restored/i.test(m)) return sound('undo');
  if (/^(Added|Task added|Converted)/.test(m)) return sound('add');
  if (/saved|moved|scheduled|changed|^Next occurrence/i.test(m)) return Date.now() - dropAt < 1200 ? undefined : sound('ok');
}
