// Szybkie dodawanie wydarzeń naturalnym językiem polskim.
// Czyste funkcje w "czasie ściennym" (dzień + minuty od północy), bez DOM.
import { dow, dayFromYmd, ymd, fold, RR_DAYS, addMonths } from './dates.js?v=20261221184629';
import { untilString } from './rrule.js?v=20261221184629';
import { parseQuickEn } from './parser-en.js?v=20261221184629';

const NUM_WORDS = { jeden: 1, jedna: 1, jedną: 1, dwa: 2, dwie: 2, dwoch: 2, trzy: 3, cztery: 4, piec: 5, szesc: 6, siedem: 7, osiem: 8, dziewiec: 9, dziesiec: 10 };
const NW = Object.keys(NUM_WORDS).join('|');
const WD_RE = 'poniedzialek|poniedzialku|wtorek|wtorku|sroda|srode|srody|czwartek|czwartku|piatek|piatku|sobota|sobote|soboty|niedziela|niedziele|niedzieli';
const MON_RE = 'stycznia|lutego|marca|kwietnia|maja|czerwca|lipca|sierpnia|wrzesnia|pazdziernika|listopada|grudnia|sty|lut|mar|kwi|cze|lip|sie|wrz|paz|lis|gru';
const MON_IDX = { sty: 1, lut: 2, mar: 3, kwi: 4, maj: 5, cze: 6, lip: 7, sie: 8, wrz: 9, paz: 10, lis: 11, gru: 12 };
const monthOf = (w) => MON_IDX[w.slice(0, 3)];
const wdOf = (w) => {
  if (w.startsWith('poniedz')) return 0; if (w.startsWith('wtor')) return 1; if (w.startsWith('sro')) return 2;
  if (w.startsWith('czw')) return 3; if (w.startsWith('piat')) return 4; if (w.startsWith('sob')) return 5; return 6;
};
const HOUR_WORDS = { pierwszej: 1, drugiej: 2, trzeciej: 3, czwartej: 4, piatej: 5, szostej: 6, siodmej: 7, osmej: 8, dziewiatej: 9, dziesiatej: 10, jedenastej: 11, dwunastej: 12, trzynastej: 13, czternastej: 14, pietnastej: 15, szesnastej: 16, siedemnastej: 17, osiemnastej: 18, dziewietnastej: 19, dwudziestej: 20 };
const HW = Object.keys(HOUR_WORDS).join('|');
const num = (s) => (s == null ? null : NUM_WORDS[s] ?? parseFloat(String(s).replace(',', '.')));

function fixHour(h, period) {
  if (period === 'pm') return h < 12 ? h + 12 : h;
  if (period === 'am') return h === 12 ? 0 : h;
  if (h >= 1 && h <= 6) return h + 12; // "o 5" w kalendarzu to zwykle 17:00
  return h;
}
const validDate = (y, m, d) => m >= 1 && m <= 12 && d >= 1 && d <= new Date(Date.UTC(y, m, 0)).getUTCDate();

function parseQuickPl(text, now, opts = {}) {
  // now: { day, min }; opts: { defaultDay, defaultDuration, calendars:[{id,summary}] }
  const orig = String(text || '');
  const defaultDay = opts.defaultDay ?? now.day;
  const f = fold(orig);
  const marks = [];
  let w = f;
  const mask = (a, b) => { w = w.slice(0, a) + ' '.repeat(b - a) + w.slice(b); marks.push([a, b]); };
  const find = (re) => { const m = re.exec(w); if (!m) return null; mask(m.index, m.index + m[0].length); return m; };
  const res = {
    title: '', allDay: false, startDay: null, startMin: null, endDay: null, endMin: null,
    rrule: null, reminders: [], location: '', calHint: null, hasDate: false, hasTime: false, durationMin: null,
  };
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

  // 1) cykliczność ---------------------------------------------------------
  let m;
  if ((m = find(new RegExp(`\\b(?:w\\s+)?(?:kazdy|kazda|kazde|kazdego|co)\\s+(?:(?:${WD_RE})(?:\\s*(?:,|i|oraz)\\s*)?)+`)))) {
    recFreq = 'WEEKLY';
    recWd = [...m[0].matchAll(new RegExp(WD_RE, 'g'))].map((x) => wdOf(x[0]));
  } else if (find(/\b(?:w\s+)?(?:dni\s+robocze|dzien\s+roboczy|dzien\s+powszedni|dni\s+powszednie)\b|\bod\s+poniedzialku\s+do\s+piatku\b/)) {
    recFreq = 'WEEKLY'; recWd = [0, 1, 2, 3, 4];
  } else if (find(/\b(?:w\s+weekendy?|co\s+weekend)\b/)) {
    recFreq = 'WEEKLY'; recWd = [5, 6];
  } else if (find(/\bco\s+dzien\b|\bcodziennie\b|\bkazdego\s+dnia\b|\bkazdy\s+dzien\b/)) {
    recFreq = 'DAILY';
  } else if ((m = find(new RegExp(`\\bco\\s+(\\d+|${NW})\\s+(dni|dzien|tygodnie|tygodni|tydzien|miesiace|miesiecy|miesiac|lata|lat|rok)\\b`)))) {
    recInterval = Math.max(1, num(m[1]));
    const u = m[2];
    recFreq = u.startsWith('dn') || u.startsWith('dzi') ? 'DAILY' : u.startsWith('ty') ? 'WEEKLY' : u.startsWith('mies') ? 'MONTHLY' : 'YEARLY';
  } else if (find(/\bco\s+tydzien\b|\btygodniowo\b|\bkazdy\s+tydzien\b/)) {
    recFreq = 'WEEKLY';
  } else if (find(/\bco\s+miesiac\b|\bmiesiecznie\b|\bkazdego\s+miesiaca\b/)) {
    recFreq = 'MONTHLY';
  } else if (find(/\bco\s+rok\b|\brocznie\b|\bkazdego\s+roku\b/)) {
    recFreq = 'YEARLY';
  }
  if (recFreq === 'WEEKLY' && !recWd && (m = find(new RegExp(`\\b(?:(?:w|we|na)\\s+)?(${WD_RE})\\b`)))) recWd = [wdOf(m[1])];
  if (recFreq) {
    if ((m = find(new RegExp(`\\b(\\d+|${NW})\\s*(?:razy|raz)\\b|\\bx\\s?(\\d+)\\b`)))) count = Math.round(num(m[1] ?? m[2]));
    else if ((m = find(new RegExp(`\\bdo\\s+(\\d{1,2})\\s+(${MON_RE})\\.?(?:\\s+(\\d{4}))?`)))) until = { d: m[1], mo: monthOf(m[2]), y: m[3] };
    else if ((m = find(/\bdo\s+(\d{1,2})[./](\d{1,2})(?:[./](\d{2,4}))?\b/))) until = { d: m[1], mo: +m[2], y: m[3] };
  }

  // 2) przypomnienie -----------------------------------------------------------
  const remRe = new RegExp(`\\b(?:przypomnij(?:\\s+mi)?|przypomnienie|alarm|z\\s+przypomnieniem)\\s+(?:(\\d+|${NW})\\s*)?(minut\\w*|min\\b|godzin\\w*|godz\\b|h\\b|dni\\b|dzien\\b|tydzien\\b|tygodn\\w*)(?:\\s+(?:wczesniej|przed))?`, 'g');
  for (;;) {
    remRe.lastIndex = 0;
    m = remRe.exec(w);
    if (!m) break;
    mask(m.index, m.index + m[0].length);
    const n = m[1] ? num(m[1]) : 1, u = m[2];
    const mult = u.startsWith('min') ? 1 : u.startsWith('g') || u === 'h' ? 60 : u.startsWith('d') ? 1440 : 10080;
    res.reminders.push(Math.round(n * mult));
  }

  let startDay = null, endDay = null, relativeStartMin = null;
  // "za N godzin/minut"
  if ((m = find(new RegExp(`\\bza\\s+(?:(\\d+|pol|${NW})\\s*)?(godzin\\w*|godz\\b|h\\b|minut\\w*|min\\b|kwadrans)\\b`)))) {
    let n = m[1] ? (m[1] === 'pol' ? 0.5 : num(m[1])) : 1;
    const u = m[2];
    const mins = Math.round(u === 'kwadrans' ? 15 * (m[1] ? n : 1) : n * (u.startsWith('min') ? 1 : 60));
    const total = now.min + mins;
    startDay = now.day + Math.floor(total / 1440);
    relativeStartMin = Math.round((total % 1440) / 5) * 5;
  }
  // 3) czas trwania ---------------------------------------------------------------
  let duration = null;
  const durRe = new RegExp(`\\b(?:przez|na)\\s+(?:(\\d+(?:[.,]\\d+)?|pol|${NW})\\s*)?(godzin\\w*|godz\\b|h\\b|minut\\w*|min\\b|dni\\b|dzien\\b)`);
  if ((m = find(durRe))) {
    const n = m[1] ? (m[1] === 'pol' ? 0.5 : num(m[1])) : 1;
    const u = m[2];
    duration = u.startsWith('dn') || u.startsWith('dz') ? { days: Math.max(1, Math.round(n)) } : { min: Math.round(n * (u.startsWith('min') ? 1 : 60)) };
  }
  if (!duration && (m = find(/\b(\d+(?:[.,]\d+)?)\s*(godz\w*|h|min\w*)\b/))) {
    const n = num(m[1]);
    duration = { min: Math.round(n * (m[2].startsWith('min') ? 1 : 60)) };
  }
  if (!duration && find(/\bpol\s+godziny\b/)) duration = { min: 30 };

  // 4) daty -------------------------------------------------------------------------------
  if ((m = find(/\b(\d{4})-(\d{2})-(\d{2})\b/))) startDay = validDate(+m[1], +m[2], +m[3]) ? dayFromYmd(+m[1], +m[2], +m[3]) : null;
  // zakres dat: "od 22 do 28 grudnia", "22-28 grudnia", "od 22 grudnia do 2 stycznia"
  if (startDay == null && (m = find(new RegExp(`\\b(?:od\\s+)?(\\d{1,2})(?:\\s+(${MON_RE})\\.?)?\\s*(?:do|-|–|—)\\s*(\\d{1,2})\\s+(${MON_RE})\\.?(?:\\s+(\\d{4}))?`)))) {
    const mo2 = monthOf(m[4]), mo1 = m[2] ? monthOf(m[2]) : mo2;
    const d1 = parseDateParts(m[1], mo1, m[5]);
    let d2 = parseDateParts(m[3], mo2, m[5]);
    if (d1 != null && d2 != null) { if (d2 < d1) d2 = dayFromYmd(ymd(d2).y + 1, mo2, +m[3]); startDay = d1; endDay = d2; res.allDay = true; }
  }
  if (startDay == null && (m = find(new RegExp(`\\bza\\s+(?:(\\d+|${NW})\\s*)?(dni|dzien|tygodni|tygodnie|tydzien|miesiace|miesiecy|miesiac)\\b`)))) {
    const n = m[1] ? num(m[1]) : 1, u = m[2];
    startDay = u.startsWith('dn') || u.startsWith('dz') ? now.day + n : u.startsWith('ty') ? now.day + 7 * n : addMonths(now.day, n);
  }
  if (startDay == null && find(/\bpojutrze\b/)) startDay = now.day + 2;
  if (startDay == null && find(/\bjutro\b/)) startDay = now.day + 1;
  if (startDay == null && find(/\b(?:dzisiaj|dzis|dzisiejszego)\b/)) startDay = now.day;
  // dzień tygodnia
  if (startDay == null && !recFreq) {
    if ((m = find(new RegExp(`\\b(?:(?:w|we|na|od)\\s+)?(?:(przyszly|przyszla|nastepny|nastepna|ten|te|tym)\\s+)?(${WD_RE})\\b`)))) {
      const target = wdOf(m[2]), mod = m[1];
      const ws = now.day - dow(now.day);
      if (mod && /^(przyszl|nastepn)/.test(mod)) startDay = ws + 7 + target;
      else if (mod) { startDay = ws + target; if (startDay < now.day) startDay += 7; }
      else { startDay = ws + target; if (startDay <= now.day) startDay += 7; }
    }
  }
  // data słowna: "15 grudnia", "15 gru 2026"
  if (startDay == null && (m = find(new RegExp(`\\b(?:dnia\\s+)?(\\d{1,2})\\s+(${MON_RE})\\.?(?:\\s+(\\d{4}))?\\b`)))) {
    startDay = parseDateParts(m[1], monthOf(m[2]), m[3]);
    if (startDay == null) { /* odrzuć */ }
  }
  // zapis ISO i numeryczny — po wyrażeniach "o 15.30", żeby ich nie zjeść
  const timePrefRe = /\b(?:o|godz\.?|godzinie)\s+(\d{1,2})[:.](\d{2})\b/;

  // 5) godziny z prefiksem "o"/"godz." (przed datami numerycznymi) -------------------
  let startMin = null, endMin = null, period = null;
  const per = () => (period === 'am' || period === 'pm' ? period : null);
  const periodRe = /\b(rano|wieczorem|po\s+poludniu|przed\s+poludniem|w\s+poludnie|w\s+nocy|o\s+polnocy|wieczor|popoludniu)\b/;
  const pm = periodRe.exec(w);
  if (pm) {
    mask(pm.index, pm.index + pm[0].length);
    const k = pm[1].replace(/\s+/g, ' ');
    if (k === 'rano') period = 'am';
    else if (k === 'wieczorem' || k === 'wieczor' || k === 'po poludniu' || k === 'popoludniu') period = 'pm';
    else if (k === 'przed poludniem') period = 'am';
    else if (k === 'w poludnie') { startMin = 720; period = 'fixed'; }
    else if (k === 'o polnocy') { startMin = 0; period = 'fixed'; }
    else if (k === 'w nocy') period = 'night';
    pm.k = k;
  }
  // zakres godzin: "od 10 do 12", "10:00-11:30", "18-19"
  const rangeRe = /\b(?:od\s+|o\s+)?(\d{1,2})(?:[:.](\d{2}))?\s*(?:do|-|–|—)\s*(\d{1,2})(?:[:.](\d{2}))?\b/;
  const rm = rangeRe.exec(w);
  if (rm) {
    const h1 = +rm[1], h2 = +rm[3], m1 = rm[2] ? +rm[2] : 0, m2 = rm[4] ? +rm[4] : 0;
    const looksTime = h1 <= 24 && h2 <= 24 && m1 < 60 && m2 < 60 && (h2 > h1 || rm[2] || rm[4] || /od|o/.test(rm[0].split(/\d/)[0]));
    const nextIsDatePart = /^\s*(?:[./]\d|(?:stycznia|lutego|marca|kwietnia|maja|czerwca|lipca|sierpnia|wrzesnia|pazdziernika|listopada|grudnia))/.test(w.slice(rm.index + rm[0].length));
    if (looksTime && !nextIsDatePart) {
      mask(rm.index, rm.index + rm[0].length);
      const colon = !!(rm[2] || rm[4]);
      let a = colon ? h1 : fixHour(h1, per());
      let b = colon ? h2 : fixHour(h2, per());
      if (!colon && b <= a && b < 12) b += 12;
      startMin = a * 60 + m1; endMin = b * 60 + m2;
    }
  }
  if (startMin == null) {
    // "wpół do czwartej", "pół do piątej"
    if ((m = find(new RegExp(`\\b(?:o\\s+)?(?:wpol|pol)\\s+do\\s+(${HW})\\b`)))) {
      let h = HOUR_WORDS[m[1]] - 1; if (h === 0) h = 12;
      startMin = fixHour(h, per()) * 60 + 30;
    } else if ((m = find(new RegExp(`\\bo\\s+(${HW})(?:\\s+(\\d{2}))?\\b`)))) {
      startMin = fixHour(HOUR_WORDS[m[1]], per()) * 60 + (m[2] ? +m[2] : 0);
    } else if ((m = timePrefRe.exec(w)) && +m[1] < 25 && +m[2] < 60) {
      mask(m.index, m.index + m[0].length);
      startMin = fixHour(+m[1] === 24 ? 0 : +m[1], per()) * 60 + +m[2];
    } else if ((m = /\b(?:o|godz\.?|godzinie)\s+(\d{1,2})\b(?![:.]\d)/.exec(w)) && +m[1] <= 24) {
      mask(m.index, m.index + m[0].length);
      startMin = fixHour(+m[1] === 24 ? 0 : +m[1], per()) * 60;
    }
  }

  // 6) daty numeryczne -----------------------------------------------------------------
  if (startDay == null) {
    if ((m = /\b(\d{1,2})[./](\d{1,2})(?:[./](\d{2,4}))?\b(?![:.]\d)/.exec(w)) && +m[2] >= 1 && +m[2] <= 12 && +m[1] <= 31) {
      mask(m.index, m.index + m[0].length);
      startDay = parseDateParts(m[1], +m[2], m[3]);
    }
  }
  // 7) godzina bez prefiksu: "15:30"
  if (startMin == null && (m = /\b(\d{1,2}):(\d{2})\b/.exec(w)) && +m[1] < 25 && +m[2] < 60) {
    mask(m.index, m.index + m[0].length);
    startMin = +m[1] * 60 + +m[2];
  }
  if (startMin == null && relativeStartMin != null) startMin = relativeStartMin;
  if (startMin == null && period && period !== 'fixed' && period !== 'night') {
    // sama pora dnia
    startMin = { am: pm && pm.k === 'przed poludniem' ? 600 : 480, pm: pm && pm.k === 'po poludniu' ? 900 : 1140 }[period];
  } else if (startMin == null && period === 'night') startMin = 22 * 60;

  // 8) kalendarz #nazwa --------------------------------------------------------------------
  if ((m = find(/(?:^|\s)#([a-z0-9_-]+)/))) res.calHint = m[1];

  // 9) lokalizacja ------------------------------------------------------------------------------
  let rest = '';
  {
    const sorted = marks.slice().sort((a, b) => a[0] - b[0]);
    let pos = 0;
    for (const [a, b] of sorted) { if (a >= pos) { rest += orig.slice(pos, a) + '\u0001'; pos = b; } else if (b > pos) { pos = b; } }
    rest += orig.slice(pos);
  }
  let loc = '';
  let lm = /(?:^|\s)(?:@|(?:lokalizacja|miejsce|adres):)\s*([^\u0001]+?)(?=\u0001|$)/i.exec(rest);
  if (lm) { loc = lm[1].trim(); rest = rest.slice(0, lm.index) + ' \u0001' + rest.slice(lm.index + lm[0].length); }
  else {
    // "w Kielcach", "u Kasi", "na Rynku 5" — tylko gdy po przyimku jest wyraz z wielkiej litery i przed nim jest już tytuł
    const re = /(\S+\s+)(?:(?:w|we|u|na|przy|pod|kolo|koło)\s+)((?:[A-ZĄĆĘŁŃÓŚŹŻ][\wąćęłńóśźż.-]*|\d+[a-z]?)(?:\s+(?:[A-ZĄĆĘŁŃÓŚŹŻ][\wąćęłńóśźż.-]*|\d+[a-z]?))*)/;
    const mm = re.exec(rest.replace(/\u0001/g, '\u0001 ').replace(/\u0001 (?=\s|$)/g, '\u0001'));
    if (mm && !/\u0001/.test(mm[2])) {
      const idx = rest.indexOf(mm[0]);
      if (idx >= 0) {
        loc = mm[2].trim();
        rest = rest.slice(0, idx) + mm[1] + '\u0001' + rest.slice(idx + mm[0].length);
      }
    }
  }
  res.location = loc;

  // tytuł
  let title = rest
    .replace(/(?:^|\s)(?:na|w|we|o|od|do|dnia|po|przed|za|przez|co|godz\.?|godzinie)\s*(?=\u0001)/gi, ' ')
    .replace(/\u0001/g, ' ')
    .replace(/\s+/g, ' ').replace(/^[\s,;:–—-]+|[\s,;:–—-]+$/g, '').trim();
  title = title.replace(/\s+(?:na|w|we|o|od|do|dnia|po|przed|za|przez|u)$/i, '').trim();
  res.title = title;

  // 10) składanie wyniku ---------------------------------------------------------------------
  if (recFreq === 'WEEKLY' && recWd && startDay == null) {
    // najbliższy pasujący dzień (dziś, jeśli godzina jeszcze nie minęła)
    for (let i = 0; i < 8; i++) {
      const d = now.day + i;
      if (recWd.includes(dow(d)) && (i > 0 || startMin == null || startMin > now.min)) { startDay = d; break; }
    }
  }
  const hasDate = startDay != null, hasTime = startMin != null;
  res.hasDate = hasDate; res.hasTime = hasTime;
  if (!hasDate && hasTime) {
    startDay = startMin > now.min && defaultDay === now.day ? now.day : defaultDay === now.day ? now.day + 1 : defaultDay;
  }
  if (!hasDate && !hasTime) {
    if (recFreq) startDay = defaultDay;
    else {
      startDay = defaultDay;
      startMin = defaultDay === now.day ? Math.min(23 * 60, (Math.floor(now.min / 60) + 1) * 60) : 9 * 60;
    }
  }
  if (hasDate && !hasTime) res.allDay = true;
  if (recFreq && !hasTime && !hasDate && !duration) res.allDay = false;
  if (recFreq && !hasTime && !res.allDay && startMin == null) { res.allDay = true; }
  if (duration && duration.days && !hasTime) { res.allDay = true; endDay = startDay + duration.days - 1; }
  res.startDay = startDay;
  if (res.allDay) {
    res.endDay = endDay ?? startDay;
    res.startMin = null; res.endMin = null;
  } else {
    res.startMin = startMin;
    const dur = duration && duration.min ? duration.min : opts.defaultDuration || 60;
    res.durationMin = dur; res.explicitEnd = endMin != null || !!(duration && duration.min);
    if (endMin != null) {
      res.endDay = startDay; res.endMin = endMin;
      if (endMin <= startMin) { res.endDay = startDay + 1; }
    } else {
      const tot = startMin + dur;
      res.endDay = startDay + Math.floor(tot / 1440); res.endMin = tot % 1440;
    }
  }
  // reguła
  if (recFreq) {
    const r = { freq: recFreq, interval: recInterval };
    if (recFreq === 'WEEKLY' && recWd) r.byday = [...new Set(recWd)].sort((a, b) => a - b).map((i) => RR_DAYS[i]);
    let s = `RRULE:FREQ=${r.freq}`;
    if (r.interval > 1) s += `;INTERVAL=${r.interval}`;
    if (r.byday) s += `;BYDAY=${r.byday.join(',')}`;
    if (count) s += `;COUNT=${count}`;
    else if (until) {
      const ud = parseDateParts(until.d, until.mo, until.y);
      if (ud != null) s += `;UNTIL=${untilString(ud, res.allDay)}`;
    }
    res.rrule = s;
  }
  // kalendarz z #
  if (res.calHint && opts.calendars) {
    const h = fold(res.calHint);
    const c = opts.calendars.find((x) => fold(x.summary).replace(/[^a-z0-9]/g, '').startsWith(h.replace(/[^a-z0-9]/g, '')));
    res.calId = c ? c.id : null;
  }
  res.reminders = [...new Set(res.reminders)];
  return res;
}

// English first (the app language); if it finds no date, time, repeat or reminder, fall back to Polish phrases.
export function parseQuick(text, now, opts = {}) {
  const en = parseQuickEn(text, now, opts);
  if (en.hasDate || en.hasTime || en.rrule || en.reminders.length || en.location || en.calHint) return en;
  const pl = parseQuickPl(text, now, opts);
  return (pl.hasDate || pl.hasTime || pl.rrule || pl.reminders.length) ? pl : en;
}
