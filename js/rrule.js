// Minimalny RRULE: parsowanie, składanie, opis po polsku, rozwijanie (do testów mocka i liczenia COUNT).
import { dow, dayOf, dayFromYmd, ymd, MONTHS_GEN, RR_DAYS, WD_ACC, msAt } from './dates.js?v=20261230140825';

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
// Wydarzenie z serii przeniesione z dnia `from` na `to`: dzień zapisany w regule idzie za nim. null = reguła nie zapisuje dnia albo jest zbyt złożona.
export function shiftRule(rule, from, to) {
  const r = parseRule(rule), a = ymd(from), b = ymd(to), len = (y, mo) => new Date(Date.UTC(y, mo, 0)).getUTCDate();
  if (from === to || r.bysetpos) return null;
  if (r.freq === 'WEEKLY' && r.byday) {
    const was = RR_DAYS[dow(from)], now = RR_DAYS[dow(to)]; if (was === now || !r.byday.includes(was)) return null;
    return buildRule({ ...r, byday: [...new Set(r.byday.map((x) => (x === was ? now : x)))].sort((p, q) => RR_DAYS.indexOf(p) - RR_DAYS.indexOf(q)) });
  }
  if (r.freq === 'MONTHLY' && r.byday?.length === 1 && !r.bymonthday) {
    const last = r.byday[0].startsWith('-1') && b.d + 7 > len(b.y, b.mo);
    return buildRule({ ...r, byday: [`${last ? -1 : Math.ceil(b.d / 7)}${RR_DAYS[dow(to)]}`] });
  }
  if (r.freq === 'MONTHLY' && r.bymonthday && !r.byday) {
    const eom = (t) => t.d === len(t.y, t.mo), hit = (x) => x === a.d || (x === -1 && eom(a)); if (!r.bymonthday.some(hit)) return null;
    return buildRule({ ...r, bymonthday: [...new Set(r.bymonthday.map((x) => (hit(x) ? (x === -1 && eom(b) ? -1 : b.d) : x)))] });
  }
  if (r.freq === 'YEARLY' && !r.byday && (r.bymonth || r.bymonthday) && (r.bymonth?.length || 1) === 1 && (r.bymonthday?.length || 1) === 1) return buildRule({ ...r, bymonth: r.bymonth ? [b.mo] : null, bymonthday: r.bymonthday ? [b.d] : null });
  return null;
}
// Pierwszy dzień zmienionej serii: musi pasować do reguły, bo inaczej Google dolicza dodatkowe wystąpienie
export function firstMatch(rule, start, delta) {
  const r = parseRule(rule), free = { ...r, count: null, until: null, interval: 1 }, one = r.freq !== 'WEEKLY' || r.byday?.length === 1;
  const t = ymd(start + delta), x = r.freq === 'MONTHLY' ? dayFromYmd(t.y, t.mo, 1) : one ? start + delta : Math.min(start, start + delta);
  return expandDays(free, x, x, x + 400)[0] ?? start + delta;
}
// Zmiana serii z godzinnej na całodniową (i odwrotnie): daty w UNTIL, EXDATE i RDATE muszą być tego samego rodzaju co początek
export function retypeRecurrence(list, allDay, min = 0, oldMin = 0) { // oldMin: dotychczasowa godzina serii
  const p = (n) => String(n).padStart(2, '0');
  return list.map((x) => {
    if (/^RRULE:/i.test(x)) { const r = parseRule(x); if (!r.until) return x; const d = untilDay(r.until); return buildRule({ ...r, until: untilString(allDay && msAt(d, oldMin) > untilMs(r.until) ? d - 1 : d, allDay) }); } // koniec przed godziną wydarzenia: tego dnia już go nie było
    const m = /^(EXDATE|RDATE)[^:]*:(.+)$/i.exec(x); if (!m) return x;
    const days = m[2].split(',').map((v) => { const d = ymd(untilDay(v)); return `${d.y}${p(d.mo)}${p(d.d)}`; });
    return allDay ? `${m[1]};VALUE=DATE:${days.join(',')}` : `${m[1]};TZID=Europe/Warsaw:${days.map((d) => `${d}T${p(Math.floor(min / 60))}${p(min % 60)}00`).join(',')}`;
  });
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
