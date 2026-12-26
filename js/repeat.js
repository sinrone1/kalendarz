// Powtarzanie: wspólny formularz dla wydarzeń i zadań (gotowe opcje + Custom: co N dni, tygodni, miesięcy, lat).
import * as D from './dates.js?v=20261226170335';
import { h } from './ui.js?v=20261226170335';
import { parseRule, buildRule, describeRule, untilString, untilDay } from './rrule.js?v=20261226170335';

const ORD = ['first', 'second', 'third', 'fourth', 'fifth'];
// który to z kolei taki dzień tygodnia w miesiącu; last: ostatni taki, eom: ostatni dzień miesiąca
function nthOf(day) {
  const { y, mo, d } = D.ymd(day), len = new Date(Date.UTC(y, mo, 0)).getUTCDate();
  return { n: Math.ceil(d / 7), code: D.RR_DAYS[D.dow(day)], last: d + 7 > len, eom: d === len, d };
}
// ---- reguła powtarzania <-> stan formularza -------------------------------------------------------------------
const PRESETS = [['none', 'Does not repeat'], ['daily', 'Every day'], ['weekdays', 'Weekdays (Mon–Fri)'], ['weekly', 'Every week'], ['biweekly', 'Every 2 weeks'], ['monthly', 'Every month'], ['yearly', 'Every year'], ['custom', 'Custom…']];
export function ruleToState(rrule, startDay) {
  const rs = { preset: 'none', interval: 1, freq: 'WEEKLY', byday: [], endMode: 'never', endDay: startDay + 90, count: 10, raw: null, monthBy: 'day' };
  if (!rrule) return rs;
  const r = parseRule(rrule);
  rs.interval = r.interval; rs.freq = r.freq || 'WEEKLY';
  if (r.count) { rs.endMode = 'count'; rs.count = r.count; } else if (r.until) { rs.endMode = 'until'; const ud = untilDay(r.until); if (isFinite(ud)) rs.endDay = ud; }
  // miesięcznie w n-ty dzień tygodnia (np. drugi wtorek) albo ostatniego dnia miesiąca
  const nth = nthOf(startDay), mBy = r.freq !== 'MONTHLY' || r.bysetpos ? null : r.byday?.length === 1 && !r.bymonthday ? (r.byday[0] === `${nth.n}${nth.code}` ? 'nth' : r.byday[0] === `-1${nth.code}` && nth.last ? 'last' : null) : !r.byday && r.bymonthday?.length === 1 && r.bymonthday[0] === -1 && nth.eom ? 'eom' : null;
  if (mBy) { rs.preset = 'custom'; rs.monthBy = mBy; rs.byday = [D.dow(startDay)]; return rs; }
  const exotic = r.bysetpos || (r.freq === 'MONTHLY' && (r.byday || (r.bymonthday && (r.bymonthday.length > 1 || r.bymonthday[0] !== D.ymd(startDay).d)))) || (r.freq === 'YEARLY' && (r.bymonth || r.bymonthday)) || !['DAILY', 'WEEKLY', 'MONTHLY', 'YEARLY'].includes(r.freq) || Object.keys(r.raw).some((k) => !['FREQ', 'INTERVAL', 'COUNT', 'UNTIL', 'BYDAY', 'BYMONTHDAY', 'BYMONTH', 'BYSETPOS', 'WKST'].includes(k));
  if (exotic) { rs.preset = 'raw'; rs.raw = rrule; return rs; }
  const wd = r.byday ? r.byday.map((x) => D.RR_DAYS.indexOf(x)).filter((x) => x >= 0) : [];
  rs.byday = wd.length ? wd : [D.dow(startDay)];
  if (r.freq === 'DAILY' && r.interval === 1) rs.preset = 'daily';
  else if (r.freq === 'WEEKLY' && r.interval === 1 && wd.length === 5 && [0, 1, 2, 3, 4].every((x) => wd.includes(x))) rs.preset = 'weekdays';
  else if (r.freq === 'WEEKLY' && r.interval === 1 && wd.length <= 1 && (!wd.length || wd[0] === D.dow(startDay))) rs.preset = 'weekly';
  else if (r.freq === 'WEEKLY' && r.interval === 2 && wd.length <= 1 && (!wd.length || wd[0] === D.dow(startDay))) rs.preset = 'biweekly';
  else if (r.freq === 'MONTHLY' && r.interval === 1) rs.preset = 'monthly';
  else if (r.freq === 'YEARLY' && r.interval === 1) rs.preset = 'yearly';
  else rs.preset = 'custom';
  return rs;
}
export function composeRule(rs, startDay, allDay) {
  if (rs.preset === 'none') return null;
  if (rs.preset === 'raw') return rs.raw;
  let r;
  switch (rs.preset) {
    case 'daily': r = { freq: 'DAILY', interval: 1 }; break;
    case 'weekdays': r = { freq: 'WEEKLY', interval: 1, byday: ['MO', 'TU', 'WE', 'TH', 'FR'] }; break;
    case 'weekly': r = { freq: 'WEEKLY', interval: 1 }; break;
    case 'biweekly': r = { freq: 'WEEKLY', interval: 2 }; break;
    case 'monthly': r = { freq: 'MONTHLY', interval: 1 }; break;
    case 'yearly': r = { freq: 'YEARLY', interval: 1 }; break;
    default: r = { freq: rs.freq, interval: Math.max(1, rs.interval | 0 || 1) };
      if (rs.freq === 'WEEKLY') { const days = (rs.byday.length ? rs.byday : [D.dow(startDay)]).slice().sort((a, b) => a - b); r.byday = days.map((i) => D.RR_DAYS[i]); }
      if (rs.freq === 'MONTHLY' && rs.monthBy !== 'day') { const n = nthOf(startDay); if (rs.monthBy === 'eom' && n.eom) r.bymonthday = [-1]; else if (rs.monthBy === 'last' && n.last) r.byday = [`-1${n.code}`]; else if (rs.monthBy === 'nth') r.byday = [`${n.n}${n.code}`]; }
  }
  if (rs.endMode === 'count') r.count = Math.max(1, rs.count | 0 || 1);
  else if (rs.endMode === 'until') r.until = untilString(rs.endDay, allDay);
  return buildRule(r);
}

// wiersze formularza dopisywane do `card`; rs jest zmieniany w miejscu, redraw rysuje kartę od nowa
export function repeatRows(card, rs, { idp, day, allDay = true, changed, redraw }) {
  const sum = h('div', { class: 'row sub' }, h('span', { class: 'muted', id: `${idp}-rep-sum` }));
  const tell = () => { const r = composeRule(rs, day, allDay); sum.firstChild.textContent = r ? describeRule(r) : ''; };
  const set = (o, again) => { Object.assign(rs, o); changed(); if (again) redraw(); else tell(); };
  const row = (id, label, ...x) => h('div', { class: 'row' }, h('label', { for: `${idp}-${id}` }, label), x);
  const pick = (id, cur, opts, on) => h('select', { id: `${idp}-${id}`, onchange: (e) => on(e.target.value) }, opts.map(([v, l]) => h('option', { value: v, selected: v === cur }, l)));
  const num = (id, cur, max, on) => h('input', { type: 'number', inputmode: 'numeric', id: `${idp}-${id}`, class: 'num', min: 1, max, value: cur, onfocus: (e) => e.target.select(), oninput: (e) => on(Math.min(max, Math.max(1, +e.target.value || 1))) });
  card.append(row('rep', 'Repeat', pick('rep', rs.preset, [...PRESETS, ...(rs.preset === 'raw' ? [['raw', describeRule(rs.raw)]] : [])], (v) => {
    // Custom zaczyna od tego, co było wybrane, żeby tylko to zmienić
    if (v === 'custom') { const f = { daily: 'DAILY', monthly: 'MONTHLY', yearly: 'YEARLY' }[rs.preset]; if (f) rs.freq = f; else if (rs.preset !== 'custom') rs.freq = 'WEEKLY'; rs.interval = ['none', 'biweekly', 'raw'].includes(rs.preset) ? 2 : rs.interval || 1; if (rs.preset === 'weekdays') rs.byday = [0, 1, 2, 3, 4]; else if (!rs.byday.length) rs.byday = [D.dow(day)]; }
    set({ preset: v }, true);
  })));
  if (rs.preset === 'custom') {
    const one = rs.interval === 1;
    card.append(row('int', 'Every', h('div', { class: 'inl' }, num('int', rs.interval, 999, (n) => { const was = rs.interval === 1; set({ interval: n }); if (was !== (n === 1)) for (const o of card.querySelectorAll(`#${idp}-freq option`)) o.textContent = UNIT[o.value] + (n === 1 ? '' : 's'); }),
      pick('freq', rs.freq, Object.entries(UNIT).map(([v, l]) => [v, one ? l : l + 's']), (v) => set({ freq: v }, true)))));
    if (rs.freq === 'WEEKLY') card.append(h('div', { class: 'row wd' }, D.WD_LETTER.map((l, i) => h('button', { type: 'button', class: `wdb ${rs.byday.includes(i) ? 'on' : ''}`, 'aria-pressed': String(rs.byday.includes(i)), 'aria-label': D.WD[i], onclick: (e) => { const b = e.currentTarget; set({ byday: rs.byday.includes(i) ? rs.byday.filter((x) => x !== i) : [...rs.byday, i] }); b.classList.toggle('on', rs.byday.includes(i)); b.setAttribute('aria-pressed', String(rs.byday.includes(i))); } }, l))));
    if (rs.freq === 'MONTHLY') {
      const n = nthOf(day), wd = D.WD[D.dow(day)], o = [['day', `Day ${n.d}`], ['nth', `The ${ORD[n.n - 1]} ${wd}`], ...(n.last ? [['last', `The last ${wd}`]] : []), ...(n.eom ? [['eom', 'The last day']] : [])];
      if (!o.some(([v]) => v === rs.monthBy)) rs.monthBy = 'day';
      card.append(row('mby', 'On', pick('mby', rs.monthBy, o, (v) => set({ monthBy: v }))));
    }
  }
  if (rs.preset !== 'none') {
    card.append(row('end-mode', 'End', pick('end-mode', rs.endMode, [['never', 'Never'], ['until', 'On date'], ['count', 'After a number of times']], (v) => set({ endMode: v, ...(v === 'until' && rs.endDay < day ? { endDay: day + 90 } : {}) }, true))));
    if (rs.endMode === 'until') card.append(row('until', 'Last day', h('input', { type: 'date', id: `${idp}-until`, value: D.isoDate(rs.endDay), onchange: (e) => { if (e.target.value) set({ endDay: D.dayFromIso(e.target.value) }); } })));
    if (rs.endMode === 'count') card.append(row('count', 'Number of times', num('count', rs.count, 999, (n) => set({ count: n }))));
    if (rs.preset === 'custom' || rs.endMode !== 'never') { tell(); card.append(sum); }
  }
}
const UNIT = { DAILY: 'day', WEEKLY: 'week', MONTHLY: 'month', YEARLY: 'year' };
