// Podpowiedzi miejsc w polu Location: najpierw miejsca z własnych wydarzeń, potem prawdziwa mapa.
// Mapa: Photon (photon.komoot.io), wyszukiwarka OpenStreetMap robiona pod wpisywanie; bez klucza i bez konta.
import { S, saveSettings } from './store.js?v=20261222204750';
import { h, ICON } from './ui.js?v=20261222204750';

const API = 'https://photon.komoot.io/api/', cache = new Map();
const fold = (s) => String(s || '').toLowerCase().replace(/ł/g, 'l').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim();
const near = () => S.settings.placeNear || null; // { lat, lon, cc, me } środek wyszukiwania: Twoja lokalizacja, ostatnio wybrane miejsce albo miasto ze strefy czasowej

async function ask(params, signal) {
  const get = async (lang) => { const r = await fetch(`${API}?${new URLSearchParams({ ...params, ...(lang ? { lang } : {}) })}`, { signal, credentials: 'omit', referrerPolicy: 'no-referrer' }); if (!r.ok) throw Object.assign(new Error('places'), { status: r.status }); return (await r.json()).features || []; };
  try { return await get('default'); } catch (e) { if (e.status === 400) return get(null); throw e; } // nazwy w miejscowym języku
}
async function center(signal) {
  if (near()) return near();
  try {
    const city = Intl.DateTimeFormat().resolvedOptions().timeZone.split('/').pop().replace(/_/g, ' '), f = (await ask({ q: city, limit: 1 }, signal))[0];
    if (f) { S.settings.placeNear = { lat: f.geometry.coordinates[1], lon: f.geometry.coordinates[0], cc: f.properties.countrycode }; saveSettings(); }
  } catch (e) { if (e.name === 'AbortError') throw e; }
  return near();
}
// numer mieszkania („61/2”) mapa pomija: szukamy budynku, a numer wraca do adresu po wyborze
function split(q) { const m = /(^|\s)(\d+[a-z]?)(\s*\/\s*\d+[a-z]?|\s+m\.?\s*\d+)?(?=$|[\s,])/i.exec(q.replace(/\b\d{2}-\d{3}\b/g, ' ')); return m ? { no: m[2], flat: (m[3] || '').replace(/\s*\/\s*/, '/'), q: m[3] ? q.replace(m[2] + m[3], m[2]) : q } : { q }; }
function label(p, s, cc) {
  const place = p.city || p.district || p.locality || p.county || '', town = [p.postcode, place].filter(Boolean).join(' '), abroad = p.countrycode && cc && p.countrycode !== cc ? p.country : '';
  const no = p.housenumber ? p.housenumber + (s.flat && fold(p.housenumber) === fold(s.no) ? s.flat : '') : '';
  const isStreet = p.type === 'street' || p.osm_key === 'highway';
  const addr = no ? `${p.street || place || p.name} ${no}` : p.street || '';
  if (!p.name || (no && !p.name)) return { t: addr || town, d: [addr ? town : '', abroad].filter(Boolean).join(', ') };
  if (isStreet) return { t: s.no && !no ? `${p.name} ${s.no}${s.flat}` : p.name, d: [town, abroad].filter(Boolean).join(', ') };
  const area = p.name === place ? [p.county !== p.name && p.county, p.state] : [addr, town];
  return { t: p.name, d: [...area, abroad].filter(Boolean).join(', '), pin: true };
}
async function search(q, signal) {
  const s = split(q), c = await center(signal), key = fold(q) + '|' + (c ? `${c.lat.toFixed(1)},${c.lon.toFixed(1)}` : ''); if (cache.has(key)) return cache.get(key);
  const go = (q) => ask({ q, limit: 10, ...(c ? { lat: c.lat.toFixed(2), lon: c.lon.toFixed(2), zoom: 10, location_bias_scale: 0.2 } : {}) }, signal); // numeru domu często nie ma na mapie: wtedy szukamy samej ulicy, a numer dopisujemy
  let fs = await go(s.q); if (!fs.length && s.no) fs = (await go(s.q.replace(s.no, ' ').replace(/\s+/g, ' ').trim())).filter((f) => f.properties.type === 'street' || f.properties.osm_key === 'highway');
  const seen = new Set(), out = [];
  for (const f of fs) {
    const l = label(f.properties, s, c?.cc), full = [l.t, l.d].filter(Boolean).join(', '); if (!l.t || seen.has(fold(full))) continue;
    seen.add(fold(full)); out.push({ ...l, full, at: { lat: f.geometry.coordinates[1], lon: f.geometry.coordinates[0], cc: f.properties.countrycode } });
  }
  if (cache.size > 200) cache.clear(); cache.set(key, out); return out;
}
// miejsca, które już były w kalendarzu, od najczęstszych
function history(q, n) {
  const m = new Map(), f = fold(q);
  for (const e of S.events.values()) { const l = (e.location || '').trim(); if (!l || /^https?:/i.test(l)) continue; const k = fold(l); if (f && !k.split(/[\s,]+/).some((_, i, a) => a.slice(i).join(' ').startsWith(f.replace(/,/g, '')))) continue; const x = m.get(k) || { full: l, n: 0, s: 0 }; x.n++; if (e.s > x.s) x.s = e.s; m.set(k, x); }
  return [...m.values()].sort((a, b) => b.n - a.n || b.s - a.s).slice(0, n).map((x) => { const i = x.full.indexOf(','); return { full: x.full, t: i > 0 ? x.full.slice(0, i) : x.full, d: i > 0 ? x.full.slice(i + 1).trim() : '', old: true }; });
}

// podpina podpowiedzi do pola; zwraca element z listą
export function placeSuggest(input, onPick) {
  const box = h('div', { class: 'pl-box', hidden: true, id: 'loc-list', role: 'listbox', 'aria-label': 'Places' }); let timer = null, ctl = null, picked = null;
  const hide = () => { box.hidden = true; clearTimeout(timer); ctl?.abort(); };
  const hold = (e) => e.preventDefault(); // stuknięcie nie zabiera klawiatury
  function draw(items, note, busy) {
    const canNear = !near()?.me && 'geolocation' in navigator && input.value.trim().length >= 3;
    box.replaceChildren(...items.map((x) => h('button', { type: 'button', class: 'pl-i', role: 'option', onpointerdown: (e) => { if (e.pointerType === 'mouse') hold(e); }, onclick: () => {
      picked = x.full; input.value = x.full; onPick(x.full); if (x.at && !near()?.me) { S.settings.placeNear = x.at; saveSettings(); } hide(); input.blur();
    } }, h('span', { class: `pl-ic ${x.old ? 'old' : ''}`, html: x.old ? ICON.clock : ICON.pin }), h('span', { class: 'pl-tx' }, h('b', {}, x.t), x.d ? h('small', {}, x.d) : null))),
    note ? h('div', { class: 'pl-note' }, note) : '', busy ? h('div', { class: 'pl-note' }, 'Searching the map…') : '',
    canNear ? h('button', { type: 'button', class: 'pl-i pl-near', onclick: () => navigator.geolocation.getCurrentPosition((g) => { S.settings.placeNear = { ...(near() || {}), lat: g.coords.latitude, lon: g.coords.longitude, me: true }; saveSettings(); run(0); }, () => draw(items, 'Location access is off. Turn it on in iPhone settings to see places near you first.'), { maximumAge: 6e5, timeout: 12000 }) }, 'Show places near me first') : '',
    items.some((x) => !x.old) ? h('div', { class: 'pl-note by' }, '© OpenStreetMap contributors') : '');
    box.hidden = !box.textContent;
  }
  function run(ms = 260) {
    clearTimeout(timer); ctl?.abort(); const q = input.value.trim();
    if (q === picked) return hide();
    const own = history(q, q.length < 3 ? 5 : 3); if (q.length < 3) return draw(own);
    draw([...own, ...(box._map || []).filter((x) => fold(x.full).includes(fold(q)))], '', !navigator.onLine ? false : !box._map?.length);
    timer = setTimeout(async () => {
      const c = ctl = new AbortController(), kill = setTimeout(() => c.abort('late'), 8000);
      try { const r = await search(q, c.signal); if (c !== ctl || input.value.trim() !== q) return; const have = new Set(own.map((x) => fold(x.full))); box._map = r; const list = [...own, ...r.filter((x) => !have.has(fold(x.full)))].slice(0, 9); draw(list, list.length ? '' : 'Nothing found. You can still keep your own text.'); }
      catch (e) { if (c !== ctl || (e.name === 'AbortError' && c.signal.reason !== 'late')) return; box._map = null; draw(own, navigator.onLine ? 'Map suggestions are unavailable right now.' : 'Offline: only places from your events.'); }
      finally { clearTimeout(kill); }
    }, ms);
  }
  input.addEventListener('input', () => { picked = null; run(); });
  input.addEventListener('focus', () => { if (!input.value.trim()) run(); setTimeout(() => input.scrollIntoView({ block: 'start', behavior: 'smooth' }), 420); });
  input.addEventListener('blur', () => setTimeout(() => { if (document.activeElement !== input && !box.contains(document.activeElement)) hide(); }, 250));
  return box;
}

// w czym otwiera się adres z wydarzenia
export const MAP_APPS = [['apple', 'Apple Maps'], ['google', 'Google Maps'], ['waze', 'Waze']];
export function mapLink(q) {
  const e = encodeURIComponent(q), k = S.settings.mapApp;
  return k === 'google' ? `https://www.google.com/maps/search/?api=1&query=${e}` : k === 'waze' ? `https://waze.com/ul?q=${e}` : `https://maps.apple.com/?q=${e}`;
}
