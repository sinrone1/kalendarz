// Powiadomienia z uwzględnieniem ograniczeń iOS.
// 1) Przypomnienia są zapisywane w Google Calendar (dostarcza je Kalendarz Google / konto dodane w iOS).
// 2) Gdy aplikacja jest otwarta: baner w aplikacji + powiadomienie systemowe (jeśli jest zgoda).
// 3) W opakowaniu Capacitor: natywne lokalne powiadomienia (iOS dopuszcza maks. 64 oczekujące, więc planujemy najbliższe 60).
import * as D from './dates.js?v=20261231111334';
import { S, effectiveReminders } from './store.js?v=20261231111334';
const taskReminders = () => [0];

export const IOS_PENDING_LIMIT = 64;
const FIRED_KEY = 'kal.fired';

// Czysta funkcja: lista przypomnień do odpalenia w oknie [from, to] (ms), posortowana.
export function planReminders(events, from, to, getReminders = effectiveReminders) {
  const out = [];
  for (const ev of events) {
    if (ev.status === 'cancelled' || ev.declined) continue;
    const startMs = ev.allDay ? D.msAt(ev.s, 0) : ev.s;
    for (const m of getReminders(ev)) {
      const at = startMs - m * 60000;
      if (at >= from && at <= to) out.push({ id: `${ev.key}|${startMs}|${m}`, at, evKey: ev.key, title: ev.title || '(No title)', startMs, minutes: m, allDay: ev.allDay, location: ev.location });
    }
  }
  return out.sort((a, b) => a.at - b.at);
}
export const bodyText = (p) => (String(p.evKey || '').startsWith('task') ? 'Task · ' + D.fmtMs(p.startMs) + (p.minutes ? '' : ' – now') : p.allDay ? 'All-day event' : `${D.fmtMs(p.startMs)}${p.minutes ? ` (in ${p.minutes < 60 ? p.minutes + ' min' : p.minutes < 1440 ? p.minutes / 60 + ' h' : p.minutes / 1440 + ' d'})` : ' – now'}`) + (p.location ? ` · ${p.location}` : '');

function numericId(id) { let h = 0; for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) | 0; return Math.abs(h) % 2147483647 || 1; }
export async function scheduleNative(plugin, plan, now = Date.now()) {
  if (!plugin) return 0;
  const list = plan.filter((p) => p.at > now).slice(0, IOS_PENDING_LIMIT - 4);
  try { const pend = await plugin.getPending?.(); if (pend?.notifications?.length) await plugin.cancel({ notifications: pend.notifications }); } catch { /* */ }
  if (!list.length) return 0;
  await plugin.schedule({ notifications: list.map((p) => ({ id: numericId(p.id), title: p.title, body: bodyText(p), schedule: { at: new Date(p.at), allowWhileIdle: true }, extra: { evKey: p.evKey } })) });
  return list.length;
}

let firedSet = null;
function fired() { if (!firedSet) { try { firedSet = new Set(JSON.parse(localStorage.getItem(FIRED_KEY) || '[]')); } catch { firedSet = new Set(); } } return firedSet; }
function markFired(id) { const f = fired(); f.add(id); try { localStorage.setItem(FIRED_KEY, JSON.stringify([...f].slice(-300))); } catch { /* */ } }

export const support = () => ({
  notification: typeof Notification !== 'undefined', permission: typeof Notification !== 'undefined' ? Notification.permission : 'unsupported',
  standalone: window.matchMedia?.('(display-mode: standalone)').matches || window.navigator.standalone === true,
  native: !!window.Capacitor?.Plugins?.LocalNotifications,
});
export async function requestPermission() {
  if (window.Capacitor?.Plugins?.LocalNotifications) { const r = await window.Capacitor.Plugins.LocalNotifications.requestPermissions(); return r.display === 'granted' ? 'granted' : 'denied'; }
  if (typeof Notification === 'undefined') return 'unsupported';
  return Notification.requestPermission();
}

export function initNotify({ showBanner, openEvent }) {
  async function show(p) {
    showBanner(p);
    if (S.settings.notify && typeof Notification !== 'undefined' && Notification.permission === 'granted') {
      try {
        const reg = await navigator.serviceWorker?.getRegistration();
        const opts = { body: bodyText(p), tag: p.id, icon: new URL('icons/icon-192.png', location.href).href, data: { evKey: p.evKey }, renotify: false };
        if (reg) await reg.showNotification(p.title, opts); else new Notification(p.title, opts);
      } catch { /* */ }
    }
  }
  function tick() {
    const now = Date.now();
    const evs = [...S.events.values()].filter((e) => !S.hidden.has(e.calId) && D.dayOf(now) - 1 <= e.endDay && e.startDay <= D.dayOf(now) + 8);
    const tasks = S.taskTimed.filter((e) => e.s >= now - 20 * 60000 && e.s <= now + 60000);
    for (const p of [...planReminders(evs, now - 15 * 60000, now), ...planReminders(tasks, now - 15 * 60000, now, taskReminders).map((x) => ({ ...x, task: true }))]) {
      if (fired().has(p.id)) continue;
      markFired(p.id); show(p);
    }
  }
  async function syncNative() {
    const plugin = window.Capacitor?.Plugins?.LocalNotifications;
    if (!plugin || !S.settings.notify) return;
    const now = Date.now();
    const evs = [...S.events.values()].filter((e) => !S.hidden.has(e.calId));
    const plan = [...planReminders(evs, now, now + 30 * 86400000), ...planReminders(S.taskTimed, now, now + 30 * 86400000, taskReminders)].sort((a, b) => a.at - b.at);
    await scheduleNative(plugin, plan, now);
  }
  setInterval(tick, 15000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) tick(); });
  navigator.serviceWorker?.addEventListener('message', (e) => { if (e.data?.openKey) openEvent(e.data.openKey); });
  return { tick, syncNative };
}
