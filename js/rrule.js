// Minimalny RRULE: parsowanie, składanie, opis po polsku, rozwijanie (do testów mocka i liczenia COUNT).
import { dow, dayOf, dayFromYmd, ymd, MONTHS_GEN, RR_DAYS, WD_ACC, msAt } from './dates.js?v=20261222150843';

export function parseRule(str) {
  const s = String(str || '').replace(/^RRULE:/i, '');
  const o = {};
  for (const part of s.split(';')) { const i = part.indexOf('='); if (i > 0) o[part.slice(0, i).toUpperCase()] = part.slice(i + 1); }
  return {
    raw: o, freq: o.FREQ || null, interval: o.INTERVAL ? +o.INTERVAL : 1,
    count: o.COUNT ? +o.COUNT : null, until: o.UNTIL || null,
    byday: o.BYDAY ? o.BYDAY.split(',') : null,
    bymonthday: o.BYMONTHDAY ? o.BYMONTHDAY.split(',').map(Number) : null,
    bymonth: o.BYMONTH ? o.BYMONTH.split(',').map(Number) : null,
    bysetpos: o.BYSETPOS ? +o.BYSETPOS : null,
  };
}
export function buildRule(r) {
  const parts = [`FREQ=${r.freq}`];
  if (r.interval && r.interval > 1) parts.push(`INTERVAL=${r.interval}`);
  if (r.byday && r.byday.length) parts.push(`BYDAY=${r.byday.join(',')}`);
  if (r.bymonthday) parts.push(`BYMONTHDAY=${r.bymonthday.join(',')}`);
  if (r.bymonth) parts.push(`BYMONTH=${r.bymonth.join(',')}`);
  if (r.bysetpos) parts.push(`BYSETPOS=${r.bysetpos}`);
  if (r.count) parts.push(`COUNT=${r.count}`);
  else if (r.until) parts.push(`UNTIL=${r.until}`);
  return 'RRULE:' + parts.join(';');
}
// Dzień (Warszawa) ostatniego dopuszczalnego wystąpienia
export function untilDay(until) {
  if (!until) return Infinity;
  if (/^\d{8}$/.test(until)) return dayFromYmd(+until.slice(0, 4), +until.slice(4, 6), +until.slice(6, 8));
  const m = until.match(/^(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)Z?$/);
  if (!m) return Infinity;
  return dayOf(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]));
}
// Chwila graniczna UNTIL w ms (dla UNTIL z samą datą: koniec tego dnia w Warszawie)
export function untilMs(until) {
  if (!until) return Infinity;
  if (/^\d{8}$/.test(until)) return msAt(untilDay(until) + 1, 0) - 1;
  const m = until.match(/^(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)Z?$/);
  return m ? Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]) : Infinity;
}
// UNTIL na koniec podanego dnia (Warszawa) — dla wydarzeń całodniowych sama data
export function untilString(day, allDay) {
  const p = (n) => String(n).padStart(2, '0');
  if (allDay) { const { y, mo, d } = ymd(day); return `${y}${p(mo)}${p(d)}`; }
  return untilFromMs(msAt(day + 1, 0) - 1000);
}
export function untilFromMs(ms) {
  const t = new Date(ms), p = (n) => String(n).padStart(2, '0');
  return `${t.getUTCFullYear()}${p(t.getUTCMonth() + 1)}${p(t.getUTCDate())}T${p(t.getUTCHours())}${p(t.getUTCMinutes())}${p(t.getUTCSeconds())}Z`;
}

function nthWeekdayMatch(day, code) { // np. "1MO", "-1FR", "MO"
  const m = code.match(/^([+-]?\d+)?([A-Z]{2})$/);
  if (!m) return false;
  if (RR_DAYS.indexOf(m[2]) !== dow(day)) return false;
  if (!m[1]) return true;
  const n = +m[1], { y, mo, d } = ymd(day);
  if (n > 0) return Math.ceil(d / 7) === n;
  const last = new Date(Date.UTC(y, mo, 0)).getUTCDate();
  return Math.ceil((last - d + 1) / 7) === -n;
}

// Zwraca dni wystąpień (liczby) w [from, to], licząc COUNT od startDay.
export function expandDays(ruleStr, startDay, from, to, startMin = 0) {
  const r = typeof ruleStr === 'string' ? parseRule(ruleStr) : ruleStr;
  const out = [];
  const end = Math.min(to, untilDay(r.until) + 1);
  const lim = untilMs(r.until), allDayUntil = /^\d{8}$/.test(r.until || '');
  const s = ymd(startDay);
  const wk0 = startDay - dow(startDay);
  let n = 0;
  const startFrom = startDay; // COUNT liczymy od początku serii
  for (let day = startFrom; day <= end; day++) {
    let ok = false;
    const c = ymd(day);
    if (r.freq === 'DAILY') {
      ok = (day - startDay) % r.interval === 0;
    } else if (r.freq === 'WEEKLY') {
      const wk = Math.floor((day - dow(day) - wk0) / 7);
      const days = r.byday ? r.byday.map((x) => RR_DAYS.indexOf(x.slice(-2))) : [dow(startDay)];
      ok = wk % r.interval === 0 && days.includes(dow(day));
    } else if (r.freq === 'MONTHLY') {
      const mdiff = (c.y - s.y) * 12 + (c.mo - s.mo);
      if (mdiff % r.interval === 0 && mdiff >= 0) {
        if (r.byday) {
          ok = r.byday.some((code) => nthWeekdayMatch(day, code));
          if (ok && r.bysetpos) ok = false; // nieobsługiwane w mocku
        } else {
          const list = r.bymonthday || [s.d];
          const last = new Date(Date.UTC(c.y, c.mo, 0)).getUTCDate();
          ok = list.some((x) => (x > 0 ? x : last + 1 + x) === c.d);
        }
      }
    } else if (r.freq === 'YEARLY') {
      const ydiff = c.y - s.y;
      const months = r.bymonth || [s.mo];
      ok = ydiff % r.interval === 0 && ydiff >= 0 && months.includes(c.mo) && c.d === (r.bymonthday ? r.bymonthday[0] : s.d);
    }
    if (!ok) continue;
    if (r.until && !allDayUntil ? msAt(day, startMin) > lim : day > untilDay(r.until)) continue;
    n++;
    if (r.count && n > r.count) break;
    if (day >= from && day <= to) out.push(day);
    if (!r.count && day > to) break;
  }
  return out;
}
// Ile wystąpień jest przed danym dniem (do podziału serii z COUNT)
export function countBefore(ruleStr, startDay, beforeDay, startMin = 0) {
  return expandDays(ruleStr, startDay, startDay, beforeDay - 1, startMin).length;
}

// Opis po polsku
export function describeRule(ruleStr) {
  const r = parseRule(ruleStr);
  const iv = r.interval;
  let base;
  const dayName = (code) => WD_ACC[RR_DAYS.indexOf(code.slice(-2))];
  if (r.freq === 'DAILY') base = iv === 1 ? 'Every day' : `Every ${iv} days`;
  else if (r.freq === 'WEEKLY') {
    const wd = r.byday;
    if (wd && wd.length === 5 && ['MO', 'TU', 'WE', 'TH', 'FR'].every((x) => wd.includes(x)) && iv === 1) base = 'Weekdays';
    else {
      base = iv === 1 ? 'Every week' : `Every ${iv} weeks`;
      if (wd) base += ' on ' + wd.map((x) => dayName(x)).join(', ');
    }
  } else if (r.freq === 'MONTHLY') {
    base = iv === 1 ? 'Every month' : `Every ${iv} months`;
    const m = r.byday?.length === 1 && /^(-1|[1-5])([A-Z]{2})$/.exec(r.byday[0]);
    if (m) base += ` on the ${m[1] === '-1' ? 'last' : ['first', 'second', 'third', 'fourth', 'fifth'][m[1] - 1]} ${dayName(m[2])}`;
    else if (r.bymonthday?.length === 1) base += r.bymonthday[0] === -1 ? ' on the last day' : ` on day ${r.bymonthday[0]}`;
  } else if (r.freq === 'YEARLY') base = iv === 1 ? 'Every year' : `Every ${iv} years`;
  else base = 'Custom rule';
  if (r.count) base += `, ${r.count} ${r.count === 1 ? 'time' : 'times'}`;
  else if (r.until) {
    const d = untilDay(r.until);
    if (isFinite(d)) { const t = ymd(d); base += `, until ${t.d} ${MONTHS_GEN[t.mo - 1]} ${t.y}`; }
  }
  return base;
}
