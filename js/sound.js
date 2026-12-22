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
// Iron: brzęk żelaza (nieharmoniczne składowe, jak talerz o talerz) i silnik (piła przez filtr, obroty rosną i opadają)
function clank(at = 0, vol = 0.5, f = 520, dur = 0.32) {
  const a = ctx, t = a.currentTime + 0.005 + at;
  [[1, 1], [2.32, 0.6], [3.87, 0.42], [5.41, 0.25]].forEach(([k, v]) => { const o = a.createOscillator(), g = a.createGain(); o.type = 'triangle'; o.frequency.value = f * k; g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol * v * 0.5, t + 0.002); g.gain.exponentialRampToValueAtTime(0.0001, t + dur / Math.sqrt(k)); o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 0.02); });
  tap(120, { at, vol: vol * 1.5, dur: 0.09, click: 0.5, bright: 3200 });
}
function engine() {
  const a = ctx, t = a.currentTime + 0.01, fl = a.createBiquadFilter(), g = a.createGain(), ch = a.createGain(), lfo = a.createOscillator(), lg = a.createGain();
  const rpm = (p, k) => { p.setValueAtTime(46 * k, t); p.exponentialRampToValueAtTime(120 * k, t + 0.4); p.exponentialRampToValueAtTime(58 * k, t + 0.85); p.exponentialRampToValueAtTime(190 * k, t + 1.7); };
  fl.type = 'lowpass'; fl.Q.value = 2.5; fl.frequency.setValueAtTime(320, t); fl.frequency.linearRampToValueAtTime(900, t + 0.4); fl.frequency.linearRampToValueAtTime(380, t + 0.85); fl.frequency.linearRampToValueAtTime(1300, t + 1.6);
  for (const [k, v] of [[1, 0.5], [1.503, 0.3], [2.01, 0.22]]) { const o = a.createOscillator(), og = a.createGain(); o.type = 'sawtooth'; rpm(o.frequency, k); og.gain.value = v; o.connect(og); og.connect(ch); o.start(t); o.stop(t + 2); }
  lfo.type = 'square'; rpm(lfo.frequency, 0.25); lg.gain.value = 0.3; ch.gain.value = 0.7; lfo.connect(lg); lg.connect(ch.gain); lfo.start(t); lfo.stop(t + 2);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.6, t + 0.12); g.gain.setValueAtTime(0.6, t + 1.35); g.gain.exponentialRampToValueAtTime(0.0001, t + 1.95);
  ch.connect(fl); fl.connect(g); g.connect(master);
}
const IRON = { done: () => { clank(0, 0.5, 470); clank(0.11, 0.55, 610, 0.42); }, drop: () => { dropAt = Date.now(); clank(0, 0.28, 330, 0.18); } }; // własne dźwięki szablonu
let dropAt = 0; // po odłożeniu klocka komunikat „Task moved” nie dokłada drugiego dźwięku
const view = (f) => () => tap(f, { vol: 0.6, dur: 0.035, click: 0.3 });
const SOUNDS = {
  engine: () => engine(),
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
export function sound(name) { if (!on || !SOUNDS[name]) return; try { if (ac()) (document.documentElement.dataset.tpl === 'iron' && IRON[name] || SOUNDS[name])(); } catch { /* brak dźwięku to nie błąd */ } }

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
