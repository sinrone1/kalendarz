// Daty i strefa czasowa. Wszystko liczone w Europe/Warsaw, niezależnie od ustawień urządzenia.
// "Dzień" to liczba całkowita: dni od 1970-01-01 w czasie ściennym Warszawy.
export const TZ = 'Europe/Warsaw';
export const DAY = 86400000;

const fmt = new Intl.DateTimeFormat('en-GB', {
  timeZone: TZ, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric',
  hour: 'numeric', minute: 'numeric', second: 'numeric',
});

export function wall(ms) {
  const p = {};
  for (const x of fmt.formatToParts(ms)) if (x.type !== 'literal') p[x.type] = +x.value;
  return { y: p.year, mo: p.month, d: p.day, h: p.hour, mi: p.minute, s: p.second };
}
export function offsetMin(ms) {
  const w = wall(ms);
  return Math.round((Date.UTC(w.y, w.mo - 1, w.d, w.h, w.mi, w.s) - Math.floor(ms / 1000) * 1000) / 60000);
}
export function wallToMs(y, mo, d, h = 0, mi = 0, s = 0) {
  const g = Date.UTC(y, mo - 1, d, h, mi, s);
  let ms = g - offsetMin(g) * 60000;
  ms = g - offsetMin(ms) * 60000;
  return ms;
}
export const dayOf = (ms) => { const w = wall(ms); return Date.UTC(w.y, w.mo - 1, w.d) / DAY; };
export const minOf = (ms) => { const w = wall(ms); return w.h * 60 + w.mi; };
export const ymd = (day) => { const t = new Date(day * DAY); return { y: t.getUTCFullYear(), mo: t.getUTCMonth() + 1, d: t.getUTCDate() }; };
export const dayFromYmd = (y, mo, d) => Date.UTC(y, mo - 1, d) / DAY;
export const msAt = (day, min) => { const { y, mo, d } = ymd(day); return wallToMs(y, mo, d, Math.floor(min / 60), min % 60); };
export const dayStart = (day) => msAt(day, 0);
export const today = () => dayOf(Date.now());
export const nowMin = () => minOf(Date.now());
export const dow = (day) => (new Date(day * DAY).getUTCDay() + 6) % 7; // pon = 0
export const weekStart = (day) => day - dow(day);
const pad = (n) => String(n).padStart(2, '0');
export const isoDate = (day) => { const { y, mo, d } = ymd(day); return `${y}-${pad(mo)}-${pad(d)}`; };
export const dayFromIso = (s) => { const [y, m, d] = s.slice(0, 10).split('-').map(Number); return dayFromYmd(y, m, d); };
export const fmtTime = (min) => `${pad(Math.floor(min / 60) % 24)}:${pad(min % 60)}`;
export const fmtMs = (ms) => fmtTime(minOf(ms));
// RFC3339 z offsetem Warszawy, np. 2026-12-19T15:00:00+01:00
export function toGoogleDateTime(ms) {
  const w = wall(ms), off = offsetMin(ms), a = Math.abs(off);
  return `${w.y}-${pad(w.mo)}-${pad(w.d)}T${pad(w.h)}:${pad(w.mi)}:${pad(w.s)}${off < 0 ? '-' : '+'}${pad(Math.floor(a / 60))}:${pad(a % 60)}`;
}
// wartość pola <input type="datetime-local">
export const toLocalInput = (ms) => `${isoDate(dayOf(ms))}T${fmtMs(ms)}`;
export function fromLocalInput(v) {
  const [d, t] = v.split('T'); const [y, mo, dd] = d.split('-').map(Number); const [h, mi] = t.split(':').map(Number);
  return wallToMs(y, mo, dd, h, mi);
}

export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const MONTHS_GEN = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const WD = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
export const WD_ACC = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
export const WD_SHORT = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
export const WD_LETTER = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
export const RR_DAYS = ['MO', 'TU', 'WE', 'TH', 'FR', 'SA', 'SU'];

export function addMonths(day, n) {
  const { y, mo, d } = ymd(day);
  const t = mo - 1 + n, ny = y + Math.floor(t / 12), nm = ((t % 12) + 12) % 12;
  const last = new Date(Date.UTC(ny, nm + 1, 0)).getUTCDate();
  return dayFromYmd(ny, nm + 1, Math.min(d, last));
}
export const monthStart = (day) => { const { y, mo } = ymd(day); return dayFromYmd(y, mo, 1); };
export function isoWeek(day) {
  const th = day - dow(day) + 3; // czwartek tego tygodnia
  const y = ymd(th).y;
  const jan4 = dayFromYmd(y, 1, 4);
  return 1 + Math.floor((th - (jan4 - dow(jan4))) / 7);
}
export function monthGrid(day) {
  const first = monthStart(day);
  const start = weekStart(first);
  return Array.from({ length: 42 }, (_, i) => start + i);
}
export function fmtDayLong(day, withYear = false) {
  const { y, mo, d } = ymd(day);
  return `${WD[dow(day)]}, ${d} ${MONTHS_GEN[mo - 1]}${withYear ? ' ' + y : ''}`;
}
export function fmtDayShort(day, withYear = false) {
  const { y, mo, d } = ymd(day);
  return `${WD_SHORT[dow(day)]} ${d} ${MONTHS_GEN[mo - 1].slice(0, 3)}${withYear ? ' ' + y : ''}`;
}
export function relDayLabel(day) {
  const t = today();
  if (day === t) return 'Today';
  if (day === t + 1) return 'Tomorrow';
  if (day === t - 1) return 'Yesterday';
  return null;
}
export const fold = (s) => (s || '').toLowerCase().replace(/[ąćęłńóśźż]/g, (c) => ({ ą: 'a', ć: 'c', ę: 'e', ł: 'l', ń: 'n', ó: 'o', ś: 's', ź: 'z', ż: 'z' }[c]));
