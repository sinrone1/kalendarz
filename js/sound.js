// Dźwięki interfejsu syntetyzowane w Web Audio (bez plików): krótkie, ciche, „kalendarzowe” — zastępują wibracje, których przeglądarka na iPhonie nie daje.
let ctx = null, master = null;
let on = (() => { try { return JSON.parse(localStorage.getItem('kal.settings') || '{}').sounds !== false; } catch { return true; } })();
export const setSoundOn = (v) => { on = v !== false; };

function ac() {
  if (!ctx) {
    const C = window.AudioContext || window.webkitAudioContext; if (!C) return null;
    ctx = new C(); master = ctx.createGain(); master.gain.value = 0.32; master.connect(ctx.destination);
  }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}
// iOS odblokowuje dźwięk dopiero po geście: pierwszy dotyk budzi kontekst
const unlock = () => { const a = ac(); if (a) { const b = a.createBuffer(1, 1, 22050), s = a.createBufferSource(); s.buffer = b; s.connect(master); s.start(0); } window.removeEventListener('touchend', unlock, true); window.removeEventListener('click', unlock, true); };
window.addEventListener('touchend', unlock, true); window.addEventListener('click', unlock, true);

// jedna nuta: sinus + delikatna oktawa, szybki atak i miękkie wybrzmienie (marimba/szkło)
function note(f, at, dur = 0.32, vol = 0.5, type = 'sine') {
  const a = ctx, t = a.currentTime + at;
  for (const [mul, v] of [[1, 1], [2, 0.18], [3, 0.05]]) {
    const o = a.createOscillator(), g = a.createGain();
    o.type = type; o.frequency.setValueAtTime(f * mul, t);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol * v, t + 0.006); g.gain.exponentialRampToValueAtTime(0.0001, t + dur / mul ** 0.5);
    o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 0.05);
  }
}
const SOUNDS = {
  done: () => { note(1046.5, 0, 0.4, 0.45); note(1318.5, 0.07, 0.4, 0.42); note(1568, 0.14, 0.6, 0.45); },   // C–E–G w górę
  add: () => { note(784, 0, 0.3, 0.42); note(1046.5, 0.08, 0.45, 0.42); },                                    // G–C
  ok: () => { note(880, 0, 0.22, 0.38); },                                                                      // jedno „pyk”
  undo: () => { note(1046.5, 0, 0.25, 0.35); note(784, 0.07, 0.35, 0.35); },                                   // C–G w dół
  delete: () => { note(659.3, 0, 0.25, 0.38); note(440, 0.08, 0.4, 0.38); },                                   // E–A w dół
  error: () => { note(246.9, 0, 0.16, 0.5, 'triangle'); note(233.1, 0.13, 0.22, 0.5, 'triangle'); },           // dwa niskie
  tick: () => { note(2093, 0, 0.05, 0.12); },                                                                   // cichy klik przy przewijaniu dni
  // przełączanie widoków: każdy widok ma swoją nutę, coraz wyżej od Day do Tasks (pentatonika C-dur, zawsze współbrzmi)
  view_day: () => note(523.3, 0, 0.26, 0.32), view_days3: () => note(587.3, 0, 0.26, 0.32), view_week: () => note(659.3, 0, 0.26, 0.32),
  view_month: () => note(784, 0, 0.26, 0.32), view_agenda: () => note(880, 0, 0.26, 0.32), view_tasks: () => { note(1046.5, 0, 0.26, 0.3); note(1318.5, 0.05, 0.3, 0.22); },
  pick: () => { note(1568, 0, 0.07, 0.22); },                                                                   // podniesienie przy przeciąganiu
};
export function sound(name) { if (!on || !SOUNDS[name]) return; try { if (ac()) SOUNDS[name](); } catch { /* brak dźwięku to nie błąd */ } }

// dobór dźwięku do komunikatu (toast), żeby nie wpinać się w każde miejsce osobno
export function soundForToast(msg, kind) {
  if (kind === 'error') return sound('error');
  const m = String(msg || '');
  if (/^Done$/.test(m) || /^Syncing|^Re-downloading|^Session/.test(m)) return;
  if (/deleted/i.test(m)) return sound('delete');
  if (/restored/i.test(m)) return sound('undo');
  if (/^(Added|Task added)/.test(m)) return sound('add');
  if (/saved|moved|scheduled|changed|^Next occurrence/i.test(m)) return sound('ok');
}
