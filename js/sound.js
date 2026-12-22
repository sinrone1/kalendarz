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
let dropAt = 0; // po odłożeniu klocka komunikat „Task moved” nie dokłada drugiego dźwięku
const view = (f) => () => tap(f, { vol: 0.6, dur: 0.035, click: 0.3 });
const SOUNDS = {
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
  // widoki: to samo tapnięcie, minimalnie wyższe im dalej w prawo na pasku
  view_day: view(400), view_days3: view(440), view_week: view(480), view_month: view(525), view_agenda: view(575), view_tasks: view(630),
};
export function sound(name) { if (!on || !SOUNDS[name]) return; try { if (ac()) SOUNDS[name](); } catch { /* brak dźwięku to nie błąd */ } }

// dobór dźwięku do komunikatu (toast), żeby nie wpinać się w każde miejsce osobno
export function soundForToast(msg, kind) {
  if (kind === 'error') return sound('error');
  const m = String(msg || '');
  if (/^Done$/.test(m) || /^Syncing|^Re-downloading|^Session/.test(m)) return;
  if (/deleted/i.test(m)) return sound('delete');
  if (/restored/i.test(m)) return sound('undo');
  if (/^(Added|Task added|Converted)/.test(m)) return sound('add');
  if (/saved|moved|scheduled|changed|^Next occurrence/i.test(m)) return Date.now() - dropAt < 1200 ? undefined : sound('ok');
}
