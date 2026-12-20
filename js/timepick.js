// Własny wybór godziny: dwa koła (godziny i minuty co 5), bez „skaczącego” natywnego pola iOS.
import * as D from './dates.js?v=20261220210704';
import { h, sheet, ICON } from './ui.js?v=20261220210704';

const ITEM = 40, PAD = 80;
const minsOf = (ms) => D.minOf(ms);

function wheel(labels, idx, onTouch) {
  const col = h('div', { class: 'wheel', role: 'listbox' }, h('div', { class: 'wpad' }),
    labels.map((l, i) => h('div', { class: 'wi', role: 'option', onclick: () => { col.scrollTo({ top: i * ITEM, behavior: 'smooth' }); } }, l)),
    h('div', { class: 'wpad' }));
  const items = () => col.querySelectorAll('.wi');
  const get = () => Math.max(0, Math.min(labels.length - 1, Math.round(col.scrollTop / ITEM)));
  const mark = () => { const g = get(); items().forEach((el, i) => el.classList.toggle('sel', i === g)); };
  col.addEventListener('scroll', () => { onTouch(); requestAnimationFrame(mark); }, { passive: true });
  col.set = (i) => { col.scrollTop = i * ITEM; mark(); };
  col.get = get; col.initIdx = idx;
  return col;
}

// zwraca Promise: liczba minut od północy, null (usunięto) albo undefined (anulowano)
export function pickTime({ minutes, initial = 9 * 60, clearable = false, title = 'Time' }) {
  return new Promise((resolve) => {
    const start = minutes != null ? minutes : initial;
    let touched = false, done = false;
    const hours = wheel(Array.from({ length: 24 }, (_, i) => String(i).padStart(2, '0')), Math.floor(start / 60), () => { touched = true; });
    const mins = wheel(Array.from({ length: 12 }, (_, i) => String(i * 5).padStart(2, '0')), Math.round((start % 60) / 5) % 12, () => { touched = true; });
    const fin = (v) => { if (!done) { done = true; resolve(v); } };
    const body = h('div', {}, h('div', { class: 'wheels' }, hours, h('div', { class: 'wsep' }, ':'), mins),
      clearable ? h('button', { class: 'action destructive', id: 'tp-clear', style: 'margin-top:8px;width:100%', onclick: () => { s.close('x'); fin(null); } }, 'Remove time') : null);
    const s = sheet({
      title, cls: 'compact timepick', body,
      left: { label: 'Cancel', onClick: (a) => { a.close('cancel'); fin(undefined); } },
      right: { label: 'Done', attrs: { id: 'tp-ok' }, onClick: (a) => {
        const v = touched || minutes == null ? hours.get() * 60 + mins.get() * 5 : minutes; // bez ruszania zostaje oryginalna wartość
        a.close('ok'); fin(v); } },
      onClose: () => fin(undefined),
    });
    // ustawienie pozycji po wstawieniu do DOM
    requestAnimationFrame(() => requestAnimationFrame(() => { hours.set(hours.initIdx); mins.set(mins.initIdx); setTimeout(() => { touched = false; }, 60); }));
  });
}

// Przycisk-pole: pokazuje godzinę albo wyraźną zachętę, gdy godziny jeszcze nie ma.
export function timeBtn({ id, minutes, placeholder = 'Set time', initial, clearable = false, title, onPick }) {
  const btn = h('button', { type: 'button', id, class: `tbtn ${minutes == null ? 'empty' : ''}` });
  const paint = (m) => {
    btn.classList.toggle('empty', m == null); btn.dataset.minutes = m == null ? '' : String(m);
    btn.replaceChildren(...(m == null ? [h('span', { class: 'ti', html: ICON.clock || '' }), placeholder] : [D.fmtTime(m)]));
  };
  btn.addEventListener('click', async () => {
    const cur = btn.dataset.minutes === '' ? null : +btn.dataset.minutes;
    const v = await pickTime({ minutes: cur, initial: typeof initial === 'function' ? initial() : initial, clearable: clearable && cur != null, title });
    if (v === undefined) return;
    paint(v); if (onPick(v) === false) paint(cur);
  });
  btn.set = paint; paint(minutes);
  return btn;
}
