// Quick-add parser for natural English ("Lunch with Anna tomorrow at 2pm", "Gym every Tuesday and Thursday at 6pm").
// Pure functions in "wall time" (day + minutes from midnight), no DOM. Mirrors the output shape of the Polish parser.
import { dow, dayFromYmd, ymd, fold, RR_DAYS, addMonths } from './dates.js?v=20270101143538';
import { untilString } from './rrule.js?v=20270101143538';

const NUM_WORDS = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, twelve: 12 };
const NW = Object.keys(NUM_WORDS).filter((k) => k.length > 2).join('|');
const WD_RE = 'monday|mon|tuesday|tues|tue|wednesday|wed|thursday|thurs|thur|thu|friday|fri|saturday|sat|sunday|sun';
const WD_IDX = { mon: 0, tue: 1, wed: 2, thu: 3, fri: 4, sat: 5, sun: 6 };
const wdOf = (w) => WD_IDX[w.slice(0, 3)];
const MON_RE = 'january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sept|sep|oct|nov|dec';
const MON_IDX = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
const monthOf = (w) => MON_IDX[w.slice(0, 3)];
const num = (s) => (s == null ? null : NUM_WORDS[s] ?? parseFloat(String(s).replace(',', '.')));
const ORD = '(?:st|nd|rd|th)?';

function fixHour(h, period) {
  if (period === 'pm') return h < 12 ? h + 12 : h;
  if (period === 'am') return h === 12 ? 0 : h;
  if (h >= 1 && h <= 6) return h + 12; // "at 5" in a calendar usually means 17:00
  return h;
}
const hr = (s, period) => (/^0\d$/.test(s) ? (period === 'pm' && +s ? +s + 12 : +s) : fixHour(+s, period)); // „05:40” z zerem na początku to zawsze zapis 24-godzinny
const validDate = (y, m, d) => m >= 1 && m <= 12 && d >= 1 && d <= new Date(Date.UTC(y, m, 0)).getUTCDate();

export function parseQuickEn(text, now, opts = {}) {
  const orig = String(text || '');
  const defaultDay = opts.defaultDay ?? now.day;
  const f = fold(orig);
  const marks = [];
  let w = f;
  const mask = (a, b) => { w = w.slice(0, a) + ' '.repeat(b - a) + w.slice(b); marks.push([a, b]); };
  const find = (re) => { const m = re.exec(w); if (!m) return null; mask(m.index, m.index + m[0].length); return m; };
  const res = { title: '', allDay: false, startDay: null, startMin: null, endDay: null, endMin: null, rrule: null, reminders: [], location: '', calHint: null, hasDate: false, hasTime: false, durationMin: null };
  let until = null, count = null, recWd = null, recFreq = null, recInterval = 1;

  const parseDateParts = (d, mo, y) => {
    let year = y ? +y : ymd(now.day).y;
    if (y && year < 100) year += 2000;
    const dayNum = +d;
    if (!validDate(year, mo, dayNum)) return null;
    let day = dayFromYmd(year, mo, dayNum);
    if (!y && day < now.day) day = dayFromYmd(year + 1, mo, dayNum);
    return day;
  };

  // 1) recurrence ----------------------------------------------------------------
  let m;
  if ((m = find(new RegExp(`\\bevery\\s+(?:(?:${WD_RE})s?\\b(?:\\s*(?:,|and|&)\\s*)?)+`)))) {
    recFreq = 'WEEKLY'; recWd = [...m[0].matchAll(new RegExp(`\\b(?:${WD_RE})\\b`, 'g'))].map((x) => wdOf(x[0]));
  } else if (find(/\b(?:every\s+)?(?:week\s?days?|working\s+days?|business\s+days?|on\s+weekdays|monday\s+(?:to|through|-)\s+friday)\b/)) {
    recFreq = 'WEEKLY'; recWd = [0, 1, 2, 3, 4];
  } else if (find(/\b(?:every\s+weekends?|on\s+weekends|weekends)\b/)) {
    recFreq = 'WEEKLY'; recWd = [5, 6];
  } else if (find(/\bevery\s+(?:other|second)\s+week\b|\bbi-?weekly\b|\bfortnightly\b/)) {
    recFreq = 'WEEKLY'; recInterval = 2;
  } else if (find(/\bevery\s*day\b|\bdaily\b/)) {
    recFreq = 'DAILY';
  } else if ((m = find(new RegExp(`\\bevery\\s+(\\d+|${NW})\\s+(days?|weeks?|months?|years?)\\b`)))) {
    recInterval = Math.max(1, num(m[1]));
    const u = m[2];
    recFreq = u.startsWith('d') ? 'DAILY' : u.startsWith('w') ? 'WEEKLY' : u.startsWith('m') ? 'MONTHLY' : 'YEARLY';
  } else if (find(/\bevery\s+week\b|\bweekly\b/)) recFreq = 'WEEKLY';
  else if (find(/\bevery\s+month\b|\bmonthly\b/)) recFreq = 'MONTHLY';
  else if (find(/\bevery\s+year\b|\byearly\b|\bannually\b/)) recFreq = 'YEARLY';
  if (recFreq === 'WEEKLY' && !recWd && (m = find(new RegExp(`\\bon\\s+(${WD_RE})s?\\b`)))) recWd = [wdOf(m[1])];
  if (recFreq) {
    if ((m = find(new RegExp(`\\b(?:for\\s+)?(\\d+|${NW})\\s*(?:times|time|occurrences)\\b|\\bx\\s?(\\d+)\\b`)))) count = Math.round(num(m[1] ?? m[2]));
    else if ((m = find(new RegExp(`\\b(?:until|till|through)\\s+(\\d{1,2})${ORD}\\s+(${MON_RE})\\.?(?:\\s+(\\d{4}))?`)))) until = { d: m[1], mo: monthOf(m[2]), y: m[3] };
    else if ((m = find(new RegExp(`\\b(?:until|till|through)\\s+(${MON_RE})\\.?\\s+(\\d{1,2})${ORD}(?:,?\\s+(\\d{4}))?`)))) until = { d: m[2], mo: monthOf(m[1]), y: m[3] };
    else if ((m = find(/\b(?:until|till|through)\s+(\d{1,2})[./](\d{1,2})(?:[./](\d{2,4}))?\b/))) until = { d: m[1], mo: +m[2], y: m[3] };
  }

  // 2) reminders -----------------------------------------------------------------------
  const remRe = new RegExp(`\\b(?:remind(?:\\s+me)?|reminder|alert|alarm|notify(?:\\s+me)?)\\s+(?:(?:me\\s+)?(?:of\\s+it\\s+)?)?(\\d+|${NW})?\\s*(minutes?|mins?|hours?|hrs?|h|days?|weeks?)(?:\\s+(?:before|earlier|ahead|prior))?`, 'g');
  for (;;) {
    remRe.lastIndex = 0; m = remRe.exec(w);
    if (!m) break;
    mask(m.index, m.index + m[0].length);
    const n = m[1] ? num(m[1]) : 1, u = m[2];
    const mult = u.startsWith('m') ? 1 : u.startsWith('h') ? 60 : u.startsWith('d') ? 1440 : 10080;
    res.reminders.push(Math.round(n * mult));
  }

  let startDay = null, endDay = null, relativeStartMin = null;
  // "in N hours/minutes"
  if ((m = find(new RegExp(`\\bin\\s+(?:(\\d+(?:[.,]\\d+)?|half\\s+an?|a\\s+quarter\\s+of\\s+an?|an?|${NW})\\s*)(hours?|hrs?|h|minutes?|mins?)\\b`)))) {
    const raw = m[1].replace(/\s+/g, ' ');
    const n = /^half/.test(raw) ? 0.5 : /^a quarter/.test(raw) ? 0.25 : num(raw);
    const mins = Math.round(n * (m[2].startsWith('m') ? 1 : 60));
    const total = now.min + mins;
    startDay = now.day + Math.floor(total / 1440);
    relativeStartMin = Math.round((total % 1440) / 5) * 5;
  }
  // 3) duration -----------------------------------------------------------------------------
  let duration = null;
  if ((m = find(new RegExp(`\\bfor\\s+(?:(\\d+(?:[.,]\\d+)?|half\\s+an?|an?|${NW})\\s*)?(hours?|hrs?|h|minutes?|mins?|days?)\\b`)))) {
    const raw = (m[1] || '1').replace(/\s+/g, ' ');
    const n = /^half/.test(raw) ? 0.5 : num(raw);
    duration = m[2].startsWith('d') ? { days: Math.max(1, Math.round(n)) } : { min: Math.round(n * (m[2].startsWith('m') ? 1 : 60)) };
  }
  if (!duration && find(/\b(?:half\s+an?\s+hour|30\s*min(?:ute)?s?\s+long)\b/)) duration = { min: 30 };
  if (!duration && (m = find(/\b(\d+(?:[.,]\d+)?)\s*(hours?|hrs?|h|minutes?|mins?)\s+(?:long|meeting|call|session)\b/))) duration = { min: Math.round(num(m[1]) * (m[2].startsWith('m') ? 1 : 60)) };

  // 4) dates --------------------------------------------------------------------------------
  if ((m = find(/\b(\d{4})-(\d{2})-(\d{2})\b/))) startDay = validDate(+m[1], +m[2], +m[3]) ? dayFromYmd(+m[1], +m[2], +m[3]) : null;
  // ranges: "from 22 to 28 december", "22-28 dec", "from 22 dec to 2 jan", "dec 22 - dec 28"
  if (startDay == null && (m = find(new RegExp(`\\b(?:from\\s+)?(\\d{1,2})${ORD}(?:\\s+(${MON_RE})\\.?)?\\s*(?:to|until|till|-|–|—)\\s*(\\d{1,2})${ORD}\\s+(${MON_RE})\\.?(?:\\s+(\\d{4}))?`)))) {
    const mo2 = monthOf(m[4]), mo1 = m[2] ? monthOf(m[2]) : mo2;
    const d1 = parseDateParts(m[1], mo1, m[5]);
    let d2 = parseDateParts(m[3], mo2, m[5]);
    if (d1 != null && d2 != null) { if (d2 < d1) d2 = dayFromYmd(ymd(d2).y + 1, mo2, +m[3]); startDay = d1; endDay = d2; res.allDay = true; }
  }
  if (startDay == null && (m = find(new RegExp(`\\b(?:from\\s+)?(${MON_RE})\\.?\\s+(\\d{1,2})${ORD}\\s*(?:to|until|till|-|–|—)\\s*(?:(${MON_RE})\\.?\\s+)?(\\d{1,2})${ORD}\\b`)))) {
    const mo1 = monthOf(m[1]), mo2 = m[3] ? monthOf(m[3]) : mo1;
    const d1 = parseDateParts(m[2], mo1), d2raw = parseDateParts(m[4], mo2);
    if (d1 != null && d2raw != null) { let d2 = d2raw; if (d2 < d1) d2 = dayFromYmd(ymd(d2).y + 1, mo2, +m[4]); startDay = d1; endDay = d2; res.allDay = true; }
  }
  if (startDay == null && (m = find(new RegExp(`\\bin\\s+(?:(\\d+|${NW})\\s*)(days?|weeks?|months?)\\b`)))) {
    const n = num(m[1]), u = m[2];
    startDay = u.startsWith('d') ? now.day + n : u.startsWith('w') ? now.day + 7 * n : addMonths(now.day, n);
  }
  if (startDay == null && find(/\bday\s+after\s+tomorrow\b/)) startDay = now.day + 2;
  if (startDay == null && find(/\btomorrow\b|\btmrw\b|\btmr\b/)) startDay = now.day + 1;
  let tonight = false;
  if (startDay == null && (m = find(/\b(?:today|tonight)\b/))) { startDay = now.day; tonight = m[0] === 'tonight'; }
  if (startDay == null && (m = find(/\bnext\s+week\b/))) startDay = now.day - dow(now.day) + 7;
  if (startDay == null && !recFreq) {
    if ((m = find(new RegExp(`\\b(?:on\\s+)?(?:(next|this|coming)\\s+)?(${WD_RE})\\b`)))) {
      const target = wdOf(m[2]), mod = m[1];
      const ws = now.day - dow(now.day);
      if (mod === 'next') startDay = ws + 7 + target;
      else if (mod) { startDay = ws + target; if (startDay < now.day) startDay += 7; }
      else { startDay = ws + target; if (startDay <= now.day) startDay += 7; }
    }
  }
  // spelled date: "22 december", "22nd of dec 2026", "december 22"
  if (startDay == null && (m = find(new RegExp(`\\b(?:on\\s+)?(?:the\\s+)?(\\d{1,2})${ORD}\\s+(?:of\\s+)?(${MON_RE})\\.?(?:\\s+(\\d{4}))?\\b`)))) startDay = parseDateParts(m[1], monthOf(m[2]), m[3]);
  if (startDay == null && (m = find(new RegExp(`\\b(?:on\\s+)?(${MON_RE})\\.?\\s+(\\d{1,2})${ORD}(?:,?\\s+(\\d{4}))?\\b`)))) startDay = parseDateParts(m[2], monthOf(m[1]), m[3]);

  // 5) times ------------------------------------------------------------------------------------
  let startMin = null, endMin = null, period = tonight ? 'pm' : null;
  const per = () => (period === 'am' || period === 'pm' ? period : null);
  const pm = /\b(in\s+the\s+morning|in\s+the\s+afternoon|in\s+the\s+evening|this\s+morning|this\s+afternoon|this\s+evening|morning|afternoon|evening|tonight|at\s+noon|noon|at\s+midnight|midnight|at\s+night)\b/.exec(w);
  if (pm) {
    mask(pm.index, pm.index + pm[0].length);
    const k = pm[1].replace(/^(?:in\s+the|this|at)\s+/, '');
    if (k === 'morning') period = 'am';
    else if (k === 'afternoon' || k === 'evening' || k === 'tonight') period = 'pm';
    else if (k === 'noon') { startMin = 720; period = 'fixed'; }
    else if (k === 'midnight') { startMin = 0; period = 'fixed'; }
    else if (k === 'night') period = 'night';
    pm.k = k;
  }
  const T = '(\\d{1,2})(?::(\\d{2}))?\\s*(am|pm|a\\.m\\.|p\\.m\\.)?';
  // range: "from 10 to 12", "10:00-11:30", "2-3pm", "10am-12pm"
  const rm = new RegExp(`\\b(?:from\\s+|at\\s+|between\\s+)?${T}\\s*(?:to|until|till|and|-|–|—)\\s*${T}\\b`).exec(w);
  if (rm) {
    const h1 = +rm[1], h2 = +rm[4], m1 = rm[2] ? +rm[2] : 0, m2 = rm[5] ? +rm[5] : 0;
    const p1 = rm[3] ? rm[3][0] + 'm' : null, p2 = rm[6] ? rm[6][0] + 'm' : null;
    const after = w.slice(rm.index + rm[0].length);
    const looksTime = h1 <= 24 && h2 <= 24 && m1 < 60 && m2 < 60 && (h2 > h1 || rm[2] || rm[5] || p1 || p2 || /^(?:from|at|between)/.test(rm[0]));
    const nextIsDatePart = new RegExp(`^\\s*(?:[./]\\d|(?:${MON_RE})\\b)`).test(after);
    if (looksTime && !nextIsDatePart) {
      mask(rm.index, rm.index + rm[0].length);
      const colon = !!(rm[2] || rm[5]);
      const e = p2 || null, s = p1 || e;
      const a = hr(rm[1], s || (colon ? null : per())), b = hr(rm[4], e || (colon ? null : per()));
      let bb = b; if (!e && !colon && bb <= a && bb < 12) bb += 12;
      startMin = (colon && !s ? h1 : a) * 60 + m1; endMin = (colon && !e ? h2 : bb) * 60 + m2;
    }
  }
  if (startMin == null) {
    let tm;
    if ((m = find(/\bhalf\s+past\s+(\d{1,2})\b/))) startMin = fixHour(+m[1], per()) * 60 + 30;
    else if ((m = find(/\bquarter\s+past\s+(\d{1,2})\b/))) startMin = fixHour(+m[1], per()) * 60 + 15;
    else if ((tm = new RegExp(`\\b(?:at\\s+|@\\s*)?(\\d{1,2})(?::(\\d{2}))?\\s*(am|pm|a\\.m\\.|p\\.m\\.)(?!\\w)`).exec(w)) && +tm[1] <= 12) {
      mask(tm.index, tm.index + tm[0].length);
      startMin = fixHour(+tm[1], tm[3][0] + 'm') * 60 + (tm[2] ? +tm[2] : 0);
    } else if ((tm = /\b(?:at|@)\s*(\d{1,2})[:.](\d{2})\b/.exec(w)) && +tm[1] < 25 && +tm[2] < 60) {
      mask(tm.index, tm.index + tm[0].length);
      startMin = (+tm[1] === 24 ? 0 : hr(tm[1], per())) * 60 + +tm[2];
    } else if ((tm = /\bat\s+(\d{1,2})\b(?![:.]\d)/.exec(w)) && +tm[1] <= 24) {
      mask(tm.index, tm.index + tm[0].length);
      startMin = (+tm[1] === 24 ? 0 : hr(tm[1], per())) * 60;
    }
  }
  // 6) numeric dates (day first: 22/12, 22.12.2026)
  if (startDay == null) {
    if ((m = /\b(\d{1,2})[./](\d{1,2})(?:[./](\d{2,4}))?\b(?![:.]\d)/.exec(w)) && +m[2] >= 1 && +m[2] <= 12 && +m[1] <= 31) {
      mask(m.index, m.index + m[0].length);
      startDay = parseDateParts(m[1], +m[2], m[3]);
    }
  }
  // 7) bare time "15:30"
  if (startMin == null && (m = /\b(\d{1,2}):(\d{2})\b/.exec(w)) && +m[1] < 25 && +m[2] < 60) {
    mask(m.index, m.index + m[0].length);
    startMin = +m[1] * 60 + +m[2];
  }
  if (startMin == null && relativeStartMin != null) startMin = relativeStartMin;
  if (startMin == null && period && period !== 'fixed' && period !== 'night') startMin = { am: 540, pm: pm && pm.k === 'afternoon' ? 900 : 1080 }[period];
  else if (startMin == null && period === 'night') startMin = 22 * 60;
  if (startMin == null && tonight) startMin = 19 * 60;

  // 8) calendar #name
  if ((m = find(/(?:^|\s)#([a-z0-9_-]+)/))) res.calHint = m[1];

  // 9) location
  let rest = '';
  {
    const sorted = marks.slice().sort((a, b) => a[0] - b[0]);
    let pos = 0;
    for (const [a, b] of sorted) { if (a >= pos) { rest += orig.slice(pos, a) + '\u0001'; pos = b; } else if (b > pos) { pos = b; } }
    rest += orig.slice(pos);
  }
  let loc = '';
  const lm = /(?:^|\s)(?:@|(?:location|place|address):)\s*([^\u0001]+?)(?=\u0001|$)/i.exec(rest);
  if (lm) { loc = lm[1].trim(); rest = rest.slice(0, lm.index) + ' \u0001' + rest.slice(lm.index + lm[0].length); }
  else {
    // "at Cafe Nero", "in Kielce", "near the Market 5": only when a capitalised word follows and a title precedes
    const re = /(\S+\s+)(?:(?:at|in|near)\s+)((?:the\s+)?(?:[A-Z][\w.'-]*|\d+[a-z]?)(?:\s+(?:[A-Z][\w.'-]*|\d+[a-z]?))*)/;
    const mm = re.exec(rest.replace(/\u0001/g, '\u0001 ').replace(/\u0001 (?=\s|$)/g, '\u0001'));
    if (mm && !/\u0001/.test(mm[2])) {
      const idx = rest.indexOf(mm[0]);
      if (idx >= 0) { loc = mm[2].trim(); rest = rest.slice(0, idx) + mm[1] + '\u0001' + rest.slice(idx + mm[0].length); }
    }
  }
  res.location = loc;

  // title: drop dangling prepositions next to removed parts
  let title = rest
    .replace(/(?:^|\s)(?:on|at|from|to|until|till|in|for|by|every|next|this|the|of|and|after|before)\s*(?=\u0001)/gi, ' ')
    .replace(/\u0001/g, ' ').replace(/\s+/g, ' ').replace(/^[\s,;:–—-]+|[\s,;:–—-]+$/g, '').trim();
  title = title.replace(/\s+(?:on|at|from|to|until|in|for|by|every|next|this|the|of)$/i, '').trim();
  res.title = title;

  // 10) assemble -----------------------------------------------------------------------------
  if (recFreq === 'WEEKLY' && recWd && startDay == null) {
    for (let i = 0; i < 8; i++) { const d = now.day + i; if (recWd.includes(dow(d)) && (i > 0 || startMin == null || startMin > now.min)) { startDay = d; break; } }
  }
  const hasDate = startDay != null, hasTime = startMin != null;
  res.hasDate = hasDate; res.hasTime = hasTime;
  if (!hasDate && hasTime) startDay = startMin > now.min && defaultDay === now.day ? now.day : defaultDay === now.day ? now.day + 1 : defaultDay;
  if (!hasDate && !hasTime) {
    startDay = defaultDay;
    if (!recFreq) startMin = defaultDay === now.day ? Math.min(23 * 60, (Math.floor(now.min / 60) + 1) * 60) : 9 * 60;
  }
  if (hasDate && !hasTime) res.allDay = true;
  if (recFreq && !hasTime && !hasDate && !duration) res.allDay = false;
  if (recFreq && !hasTime && !res.allDay && startMin == null) res.allDay = true;
  if (duration && duration.days && !hasTime) { res.allDay = true; endDay = startDay + duration.days - 1; }
  res.startDay = startDay;
  if (res.allDay) { res.endDay = endDay ?? startDay; res.startMin = null; res.endMin = null; }
  else {
    res.startMin = startMin;
    const dur = duration && duration.min ? duration.min : opts.defaultDuration || 60;
    res.durationMin = dur; res.explicitEnd = endMin != null || !!(duration && duration.min);
    if (endMin != null) { res.endDay = startDay; res.endMin = endMin; if (endMin <= startMin) res.endDay = startDay + 1; }
    else { const tot = startMin + dur; res.endDay = startDay + Math.floor(tot / 1440); res.endMin = tot % 1440; }
  }
  if (recFreq) {
    const r = { freq: recFreq, interval: recInterval };
    if (recFreq === 'WEEKLY' && recWd) r.byday = [...new Set(recWd)].sort((a, b) => a - b).map((i) => RR_DAYS[i]);
    let s = `RRULE:FREQ=${r.freq}`;
    if (r.interval > 1) s += `;INTERVAL=${r.interval}`;
    if (r.byday) s += `;BYDAY=${r.byday.join(',')}`;
    if (count) s += `;COUNT=${count}`;
    else if (until) { const ud = parseDateParts(until.d, until.mo, until.y); if (ud != null) s += `;UNTIL=${untilString(ud, res.allDay)}`; }
    res.rrule = s;
  }
  if (res.calHint && opts.calendars) {
    const hh = fold(res.calHint);
    const c = opts.calendars.find((x) => fold(x.summary).replace(/[^a-z0-9]/g, '').startsWith(hh.replace(/[^a-z0-9]/g, '')));
    res.calId = c ? c.id : null;
  }
  res.reminders = [...new Set(res.reminders)];
  return res;
}
