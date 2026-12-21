// Bez serwera: aplikacja woła /api/... jak dawniej, a ta nakładka zamienia to na wywołania Google Calendar i Google Tasks
// z tokenem z logowania Google (Google Identity Services). Nie ma tu żadnego sekretu: Client ID jest jawny.
(function () {
  const CLIENT_ID = '1048481248831-i551rhm1v3t1sqd5s4u63n6ubi89b8ta.apps.googleusercontent.com';
  const SCOPES = 'openid email profile https://www.googleapis.com/auth/calendar https://www.googleapis.com/auth/tasks https://www.googleapis.com/auth/drive.appdata';
  const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.appdata';
  const LS = 'kal.gtoken';
  const realFetch = window.fetch.bind(window);

  const load = () => { try { return JSON.parse(localStorage.getItem(LS) || 'null'); } catch { return null; } };
  const save = (t) => { try { t ? localStorage.setItem(LS, JSON.stringify(t)) : localStorage.removeItem(LS); } catch { /* */ } };
  const valid = () => { const t = load(); return t && t.access_token && t.exp > Date.now() + 60000 ? t : null; };

  let gisReady = null;
  function loadGis() {
    if (gisReady) return gisReady;
    gisReady = new Promise((res, rej) => {
      if (window.google?.accounts?.oauth2) return res();
      const s = document.createElement('script');
      s.src = 'https://accounts.google.com/gsi/client'; s.async = true;
      s.onload = () => res(); s.onerror = () => { gisReady = null; rej(new Error('gis')); };
      document.head.append(s);
    });
    return gisReady;
  }
  loadGis().catch(() => {});

  // UWAGA: niżej jest lokalna funkcja `google(...)`, więc bibliotekę Google zawsze wołamy przez window.google
  function signIn() {
    const run = () => new Promise((res, rej) => {
      const prev = load();
      const tc = window.google.accounts.oauth2.initTokenClient({
        client_id: CLIENT_ID, scope: SCOPES, include_granted_scopes: true,
        ...(prev?.email ? { login_hint: prev.email } : {}),
        callback: (r) => {
          if (r.error || !r.access_token) return rej(r);
          save({ access_token: r.access_token, exp: Date.now() + (Number(r.expires_in) || 3600) * 1000, email: prev?.email || null, scope: r.scope || '' });
          res();
        },
        error_callback: (e) => rej(e),
      });
      tc.requestAccessToken({ prompt: prev ? '' : 'consent' });
    });
    // gdy biblioteka jest już załadowana, otwieramy okno od razu w obsłudze tapnięcia (inaczej Safari blokuje wyskakujące okno)
    if (window.google?.accounts?.oauth2) return run();
    return loadGis().then(run);
  }

  // przycisk logowania i „Sign in again”
  document.addEventListener('click', (e) => {
    const a = e.target.closest && e.target.closest('#login-btn, #t-relogin, a[href="/auth/login"]');
    if (!a) return;
    e.preventDefault();
    signIn().then(() => location.reload()).catch(() => {
      const m = document.getElementById('login-msg');
      if (m) m.textContent = 'Sign-in did not finish. Tap “Sign in with Google” again. If nothing opens, allow pop-ups for this site.';
    });
  }, true);

  const send = (status, obj) => new Response(status === 204 ? null : JSON.stringify(obj), { status, headers: { 'Content-Type': 'application/json' } });
  const noAuth = () => send(401, { error: 'reauth', message: 'Sign in again' });

  async function google(method, pathQuery, body, base = 'https://www.googleapis.com/calendar/v3') {
    const t = valid();
    if (!t) return { status: 401, json: null };
    let r;
    try {
      r = await realFetch(base + pathQuery, {
        method, cache: 'no-store',
        headers: { Authorization: 'Bearer ' + t.access_token, ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}) },
        body: body !== undefined ? JSON.stringify(body) : undefined,
      });
    } catch { return { status: 0, json: null }; }
    if (r.status === 401) save(null);
    let json = null; try { json = await r.json(); } catch { /* 204 */ }
    return { status: r.status, json };
  }
  const T = 'https://tasks.googleapis.com/tasks/v1';
  const gerr = (r) => {
    if (r.status === 0) return send(503, { error: 'offline', message: 'No connection' });
    if (r.status === 401) return noAuth();
    return send(r.status >= 400 && r.status < 600 ? r.status : 502, { error: 'google', status: r.status, message: r.json?.error?.message || 'Google error', reason: r.json?.error?.errors?.[0]?.reason || r.json?.error?.details?.[0]?.reason });
  };

  // zgoda na zapis obrazów: wołane bezpośrednio w obsłudze tapnięcia (Safari nie blokuje wtedy okna Google)
  window.__kalImages = {
    ready: () => (load()?.scope || '').includes(DRIVE_SCOPE),
    grant: () => new Promise((res, rej) => {
      const prev = load();
      const tc = window.google.accounts.oauth2.initTokenClient({ client_id: CLIENT_ID, scope: SCOPES, include_granted_scopes: true, ...(prev?.email ? { login_hint: prev.email } : {}),
        callback: (r) => { if (r.error || !r.access_token) return rej(r); save({ access_token: r.access_token, exp: Date.now() + (Number(r.expires_in) || 3600) * 1000, email: prev?.email || null, scope: r.scope || '' }); res(); },
        error_callback: rej });
      tc.requestAccessToken({ prompt: 'consent' });
    }),
  };
  async function route(url, init) {
    const method = (init?.method || 'GET').toUpperCase();
    const q = url.searchParams;
    const p = url.pathname.slice(url.pathname.indexOf('/api/') >= 0 ? url.pathname.indexOf('/api/') : url.pathname.indexOf('/auth/'));
    // obrazy tła wydarzeń: ukryty folder aplikacji na Dysku Google (appDataFolder), widoczny tylko dla Kalendarza
    if (p === '/api/image' && method === 'POST') {
      if (!valid()) return noAuth();
      if (!(load().scope || '').includes(DRIVE_SCOPE)) return send(403, { error: 'scope', message: 'Allow image storage first' });
      const meta = new Blob([JSON.stringify({ name: `kal-bg-${Date.now()}.jpg`, parents: ['appDataFolder'] })], { type: 'application/json' });
      const fd = new FormData(); fd.append('metadata', meta); fd.append('file', init.body);
      const r = await realFetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id', { method: 'POST', headers: { Authorization: 'Bearer ' + valid().access_token }, body: fd });
      const j = await r.json().catch(() => ({}));
      return r.ok ? send(200, { id: j.id }) : send(r.status, { error: 'drive', message: j.error?.message || 'Upload failed' });
    }
    if (p === '/api/image' && method === 'GET') {
      if (!valid()) return noAuth();
      const r = await realFetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(q.get('id') || '')}?alt=media`, { headers: { Authorization: 'Bearer ' + valid().access_token } });
      return r.ok ? new Response(await r.blob(), { status: 200, headers: { 'Content-Type': r.headers.get('Content-Type') || 'image/jpeg' } }) : send(r.status, {});
    }
    const body = init?.body ? JSON.parse(init.body) : {};
    if (p === '/api/config') return send(200, { configured: true, loggedIn: !!valid(), placePhotos: false, mapSnapshots: false });
    if (p === '/auth/logout') { const t = load(); if (t && window.google?.accounts?.oauth2) try { window.google.accounts.oauth2.revoke(t.access_token); } catch { /* */ } save(null); return send(200, { ok: true }); }
    if (p === '/api/place-photo' || p === '/api/map-snapshot') return send(404, {});
    if (!valid()) return noAuth();
    const cal = encodeURIComponent(q.get('calendarId') || 'primary');
    const evId = q.get('id') ? encodeURIComponent(q.get('id')) : null;
    if (p === '/api/me') {
      const r = await google('GET', '', undefined, 'https://openidconnect.googleapis.com/v1/userinfo');
      if (r.status !== 200) return gerr(r);
      const t = load(); if (t) { t.email = r.json.email; save(t); }
      return send(200, { email: r.json.email, name: r.json.name || r.json.email, picture: r.json.picture || '' });
    }
    if (p === '/api/calendars') {
      const r = await google('GET', '/users/me/calendarList?maxResults=250'); if (r.status !== 200) return gerr(r);
      const c = await google('GET', '/colors');
      return send(200, { items: r.json.items || [], colors: c.json || {} });
    }
    if (p === '/api/events' && method === 'GET') {
      const base = new URLSearchParams({ singleEvents: 'true', maxResults: '2500' });
      const sync = q.get('syncToken');
      if (sync) { base.set('syncToken', sync); base.set('showDeleted', 'true'); }
      else { if (q.get('timeMin')) base.set('timeMin', q.get('timeMin')); if (q.get('timeMax')) base.set('timeMax', q.get('timeMax')); if (q.get('q')) base.set('q', q.get('q')); base.set('orderBy', 'startTime'); }
      const items = []; let pageToken = '', next = null, pages = 0;
      do {
        const sp = new URLSearchParams(base); if (pageToken) sp.set('pageToken', pageToken);
        const r = await google('GET', `/calendars/${cal}/events?${sp}`);
        if (r.status !== 200) return gerr(r);
        items.push(...(r.json.items || [])); pageToken = r.json.nextPageToken || ''; next = r.json.nextSyncToken || next;
      } while (pageToken && ++pages < 40);
      return send(200, { items, nextSyncToken: next, full: !sync });
    }
    if (p === '/api/event') {
      let r;
      if (method === 'GET') r = await google('GET', `/calendars/${cal}/events/${evId}`);
      else if (method === 'POST') r = await google('POST', `/calendars/${cal}/events?sendUpdates=none`, body);
      else if (method === 'PATCH') r = await google('PATCH', `/calendars/${cal}/events/${evId}?sendUpdates=none`, body);
      else if (method === 'DELETE') { r = await google('DELETE', `/calendars/${cal}/events/${evId}?sendUpdates=none`); return r.status === 204 || r.status === 200 || r.status === 410 ? send(200, { ok: true }) : gerr(r); }
      return r && r.status === 200 ? send(200, r.json) : gerr(r || { status: 405 });
    }
    if (p === '/api/move' && method === 'POST') { const r = await google('POST', `/calendars/${cal}/events/${evId}/move?destination=${encodeURIComponent(q.get('destination') || '')}&sendUpdates=none`); return r.status === 200 ? send(200, r.json) : gerr(r); }
    if (p === '/api/tasklists') {
      const lid = encodeURIComponent(q.get('list') || '');
      if (method === 'GET') { const r = await google('GET', '/users/@me/lists?maxResults=100', undefined, T); return r.status === 200 ? send(200, { items: r.json?.items || [] }) : gerr(r); }
      if (method === 'POST') { const r = await google('POST', '/users/@me/lists', body, T); return r.status === 200 ? send(200, r.json) : gerr(r); }
      if (method === 'PATCH') { const r = await google('PATCH', `/users/@me/lists/${lid}`, body, T); return r.status === 200 ? send(200, r.json) : gerr(r); }
      if (method === 'DELETE') { const r = await google('DELETE', `/users/@me/lists/${lid}`, undefined, T); return r.status < 300 ? send(200, { ok: true }) : gerr(r); }
    }
    const tl = encodeURIComponent(q.get('list') || '@default'), tid = q.get('id') ? encodeURIComponent(q.get('id')) : null;
    const pos = () => { const x = new URLSearchParams(); if (q.get('parent')) x.set('parent', q.get('parent')); if (q.get('previous')) x.set('previous', q.get('previous')); return [...x].length ? '?' + x : ''; };
    if (p === '/api/tasks' && method === 'GET') {
      const items = []; let pageToken = '', pages = 0;
      do { const r = await google('GET', `/lists/${tl}/tasks?maxResults=100&showCompleted=true&showHidden=true${pageToken ? '&pageToken=' + encodeURIComponent(pageToken) : ''}`, undefined, T); if (r.status !== 200) return gerr(r); items.push(...(r.json.items || [])); pageToken = r.json.nextPageToken || ''; } while (pageToken && ++pages < 50);
      return send(200, { items });
    }
    if (p === '/api/task') {
      if (method === 'POST') { const r = await google('POST', `/lists/${tl}/tasks${pos()}`, body, T); return r.status === 200 ? send(200, r.json) : gerr(r); }
      if (method === 'PATCH') { const r = await google('PATCH', `/lists/${tl}/tasks/${tid}`, body, T); return r.status === 200 ? send(200, r.json) : gerr(r); }
      if (method === 'DELETE') { const r = await google('DELETE', `/lists/${tl}/tasks/${tid}`, undefined, T); return r.status < 300 || r.status === 404 ? send(200, { ok: true }) : gerr(r); }
    }
    if (p === '/api/taskmove' && method === 'POST') { const r = await google('POST', `/lists/${tl}/tasks/${tid}/move${pos()}`, undefined, T); return r.status === 200 ? send(200, r.json) : gerr(r); }
    return send(404, { error: 'not_found' });
  }

  window.fetch = function (input, init) {
    const u = new URL(typeof input === 'string' ? input : input.url, location.href);
    if (u.origin === location.origin && /\/(api|auth)\//.test(u.pathname)) return route(u, init).catch(() => send(503, { error: 'offline', message: 'No connection' }));
    return realFetch(input, init);
  };
})();
