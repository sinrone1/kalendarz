// Bez serwera: aplikacja woła /api/... jak dawniej, a ta nakładka zamienia to na wywołania Google Calendar i Google Tasks
// z tokenem z logowania Google (Google Identity Services). Nie ma tu żadnego sekretu: Client ID jest jawny.
(function () {
  const CLIENT_ID = '1048481248831-i551rhm1v3t1sqd5s4u63n6ubi89b8ta.apps.googleusercontent.com';
  const SCOPES = 'openid email profile https://www.googleapis.com/auth/calendar https://www.googleapis.com/auth/tasks';
  const LS = 'kal.accounts', LS_OLD = 'kal.gtoken';
  const realFetch = window.fetch.bind(window);

  // Konta: [{ email, ns, access_token, exp }]. Pierwsze jest główne i ma ns = '' (identyfikatory jak dawniej);
  // każde następne ma ns = 'adres::' i tym przedrostkiem zaczynają się identyfikatory jego kalendarzy i list zadań w aplikacji.
  const read = (k) => { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch { return null; } };
  const accs = () => { const a = read(LS); if (Array.isArray(a)) return a; const o = read(LS_OLD); return o ? [{ ns: '', ...o }] : []; };
  const saveAccs = (a) => { try { a.length ? localStorage.setItem(LS, JSON.stringify(a)) : localStorage.removeItem(LS); localStorage.removeItem(LS_OLD); } catch { /* */ } };
  const patchAcc = (ns, ch) => saveAccs(accs().map((a) => (a.ns === ns ? { ...a, ...ch } : a)));
  const ok = (a) => !!(a && a.access_token && a.exp > Date.now() + 60000);
  const mainAcc = () => accs()[0] || null;
  const byNs = (ns) => accs().find((a) => a.ns === ns) || null;
  // 'adres::id' -> [konto, id]
  const split = (id) => { const k = String(id || '').indexOf('::'); return k < 0 ? [byNs('') || mainAcc(), id] : [byNs(id.slice(0, k + 2)), id.slice(k + 2)]; };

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
  function ask({ hint, prompt }) {
    const run = () => new Promise((res, rej) => {
      const tc = window.google.accounts.oauth2.initTokenClient({
        client_id: CLIENT_ID, scope: SCOPES, include_granted_scopes: true, ...(hint ? { login_hint: hint } : {}),
        callback: (r) => (r.error || !r.access_token ? rej(r) : res({ access_token: r.access_token, exp: Date.now() + (Number(r.expires_in) || 3600) * 1000 })),
        error_callback: (e) => rej(e),
      });
      tc.requestAccessToken({ prompt });
    });
    // gdy biblioteka jest już załadowana, otwieramy okno od razu w obsłudze tapnięcia (inaczej Safari blokuje wyskakujące okno)
    if (window.google?.accounts?.oauth2) return run();
    return loadGis().then(run);
  }
  const whoIs = async (tok) => { const r = await realFetch('https://openidconnect.googleapis.com/v1/userinfo', { headers: { Authorization: 'Bearer ' + tok }, cache: 'no-store' }); if (!r.ok) throw new Error('userinfo'); return (await r.json()).email; };
  async function signIn() { // konto główne
    const m = mainAcc();
    const t = await ask({ hint: m?.email, prompt: m ? '' : 'consent' });
    if (m?.email) { const got = await whoIs(t.access_token).catch(() => null); if (got && got !== m.email) throw new Error(`You signed in as ${got}. Choose ${m.email}.`); } // inne konto: czekające zmiany trafiłyby w złe miejsce
    if (m) patchAcc(m.ns, t); else saveAccs([{ ns: '', email: null, ...t }]);
  }
  // ponowne logowanie głównego konta w trakcie pracy: bez przeładowania, więc otwarte okna i wpisany tekst zostają
  const again = () => signIn().then(() => { window.dispatchEvent(new Event('kal:signedin')); });
  // dodatkowe konta (Settings → Accounts)
  window.KalAccounts = {
    again,
    list: () => accs().map((a, i) => ({ email: a.email || '', ns: a.ns, main: i === 0, ok: ok(a) })),
    async add() {
      const t = await ask({ prompt: 'select_account' });
      const email = await whoIs(t.access_token);
      const a = accs(), old = a.find((x) => x.email === email);
      if (old) patchAcc(old.ns, t); else saveAccs([...a, { email, ns: email + '::', ...t }]);
      return { email, existed: !!old };
    },
    async signIn(email) {
      const t = await ask({ hint: email, prompt: '' });
      const got = await whoIs(t.access_token);
      const a = accs().find((x) => x.email === got);
      if (a) patchAcc(a.ns, t);
      if (got !== email) throw new Error(`You signed in as ${got}. Choose ${email}.`);
    },
    remove(email) {
      const a = accs(), x = a.find((y) => y.email === email); if (!x || a[0] === x) return;
      if (x.access_token && window.google?.accounts?.oauth2) try { window.google.accounts.oauth2.revoke(x.access_token); } catch { /* */ }
      saveAccs(a.filter((y) => y !== x));
    },
  };

  // przycisk logowania i „Sign in again”
  document.addEventListener('click', (e) => {
    const a = e.target.closest && e.target.closest('#login-btn, #t-relogin, a[href="/auth/login"]');
    if (!a) return;
    e.preventDefault();
    (window.__kalRunning && mainAcc() ? again() : signIn().then(() => location.reload())).catch((err) => {
      const m = document.getElementById('login-msg');
      if (m) m.textContent = err instanceof Error && /^You signed in/.test(err.message) ? err.message : 'Sign-in did not finish. Tap “Sign in with Google” again. If nothing opens, allow pop-ups for this site.';
    });
  }, true);

  const send = (status, obj) => new Response(status === 204 ? null : JSON.stringify(obj), { status, headers: { 'Content-Type': 'application/json' } });
  // wygasłe konto główne = ekran logowania; wygasłe dodatkowe = tylko jego kalendarze czekają na ponowne logowanie
  const noAuth = (a) => (a && a.ns !== mainAcc()?.ns ? send(401, { error: 'reauth_account', account: a.email, message: `Sign in again: ${a.email}` }) : send(401, { error: 'reauth', message: 'Sign in again' }));

  async function gcall(acc, method, pathQuery, body, base = 'https://www.googleapis.com/calendar/v3') {
    const t = byNs(acc.ns);
    if (!ok(t)) return { status: 401, json: null };
    let r;
    try {
      r = await realFetch(base + pathQuery, {
        method, cache: 'no-store',
        headers: { Authorization: 'Bearer ' + t.access_token, ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}) },
        body: body !== undefined ? JSON.stringify(body) : undefined,
      });
    } catch { return { status: 0, json: null }; }
    if (r.status === 401) patchAcc(acc.ns, { access_token: null });
    let json = null; try { json = await r.json(); } catch { /* 204 */ }
    return { status: r.status, json };
  }
  const T = 'https://tasks.googleapis.com/tasks/v1';
  const gerrFor = (acc) => (r) => {
    if (r.status === 0) return send(503, { error: 'offline', message: 'No connection' });
    if (r.status === 401) return noAuth(acc);
    return send(r.status >= 400 && r.status < 600 ? r.status : 502, { error: 'google', status: r.status, message: r.json?.error?.message || 'Google error', reason: r.json?.error?.errors?.[0]?.reason || r.json?.error?.details?.[0]?.reason });
  };

  async function route(url, init) {
    const method = (init?.method || 'GET').toUpperCase();
    const q = url.searchParams;
    const p = url.pathname.slice(url.pathname.indexOf('/api/') >= 0 ? url.pathname.indexOf('/api/') : url.pathname.indexOf('/auth/'));
    const body = init?.body ? JSON.parse(init.body) : {};
    const main = mainAcc();
    if (p === '/api/config') return send(200, { configured: true, loggedIn: ok(main), placePhotos: false, mapSnapshots: false });
    if (p === '/auth/logout') { for (const a of accs()) if (a.access_token && window.google?.accounts?.oauth2) try { window.google.accounts.oauth2.revoke(a.access_token); } catch { /* */ } saveAccs([]); return send(200, { ok: true }); }
    if (p === '/api/place-photo' || p === '/api/map-snapshot') return send(404, {});
    if (!ok(main)) return noAuth();
    // listy ze wszystkich kont; konto, do którego nie da się teraz dostać, trafia do `stale` i aplikacja zostawia jego dane bez zmian
    const everywhere = async (fn) => {
      const all = accs(), items = [], stale = []; let fail = null;
      const rs = await Promise.all(all.map((a) => (ok(a) ? fn(a) : { status: 401 })));
      rs.forEach((r, i) => { const a = all[i]; if (r.status === 200) for (const x of r.json?.items || []) items.push({ ...x, id: a.ns + x.id, account: a.email || '', accIdx: i }); else if (i === 0) fail = r; else stale.push(a.ns); });
      return { items, stale, fail };
    };
    if (p === '/api/me') {
      const r = await gcall(main, 'GET', '', undefined, 'https://openidconnect.googleapis.com/v1/userinfo');
      if (r.status !== 200) return gerrFor(main)(r);
      patchAcc(main.ns, { email: r.json.email });
      return send(200, { email: r.json.email, name: r.json.name || r.json.email, picture: r.json.picture || '' });
    }
    if (p === '/api/calendars') {
      const [e, c] = await Promise.all([everywhere((a) => gcall(a, 'GET', '/users/me/calendarList?maxResults=250')), gcall(main, 'GET', '/colors')]);
      return e.fail ? gerrFor(main)(e.fail) : send(200, { items: e.items, stale: e.stale, colors: c.json || {} });
    }
    if (p === '/api/tasklists' && method === 'GET') {
      const e = await everywhere((a) => gcall(a, 'GET', '/users/@me/lists?maxResults=100', undefined, T));
      return e.fail ? gerrFor(main)(e.fail) : send(200, { items: e.items, stale: e.stale });
    }
    // reszta zapytań dotyczy jednego konta: tego, do którego należy kalendarz albo lista
    const isTask = /^\/api\/task/.test(p);
    const [acc, rawId] = (p === '/api/tasklists' || p === '/api/calendar') && method === 'POST' ? [byNs(q.get('account') || '') || main, null] : split(isTask ? q.get('list') : q.get('calendarId'));
    if (!acc) return send(404, { error: 'google', message: 'This account was removed' });
    const google = (...a) => gcall(acc, ...a), gerr = gerrFor(acc);
    if (!ok(acc)) return noAuth(acc);
    const cal = encodeURIComponent((!isTask && rawId) || 'primary');
    const evId = q.get('id') ? encodeURIComponent(q.get('id')) : null;
    // zarządzanie kalendarzami: nowy, nazwa i kolor, usunięcie (własny) albo wypisanie z listy (cudzy)
    if (p === '/api/calendar') {
      const paint = (id, ch) => google('PATCH', `/users/me/calendarList/${id}?colorRgbFormat=true`, ch);
      const colors = (c) => { const n = parseInt(c.slice(1), 16), l = 0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255); return { backgroundColor: c, foregroundColor: l > 150 ? '#000000' : '#ffffff' }; };
      if (method === 'POST') {
        const r = await google('POST', '/calendars', { summary: body.summary, timeZone: 'Europe/Warsaw' }); if (r.status !== 200) return gerr(r);
        const id = encodeURIComponent(r.json.id); let c = null;
        for (let i = 0; i < 3; i++) { c = await paint(id, colors(body.color)); if (c.status !== 404) break; await new Promise((x) => setTimeout(x, 600)); } // wpis na liście pojawia się chwilę po utworzeniu
        return send(200, { summary: r.json.summary, accessRole: 'owner', backgroundColor: body.color, ...(c.status === 200 ? c.json : {}), id: acc.ns + r.json.id, account: acc.email || '', accIdx: accs().findIndex((x) => x.ns === acc.ns) });
      }
      if (method === 'PATCH') {
        if (body.summary && body.owner) { const r = await google('PATCH', `/calendars/${cal}`, { summary: body.summary }); if (r.status !== 200) return gerr(r); }
        const ch = { ...(body.color ? colors(body.color) : {}), ...(body.summary && (!body.owner || body.override) ? { summaryOverride: body.summary } : {}) };
        if (Object.keys(ch).length) { const r = await paint(cal, ch); if (r.status !== 200) return gerr(r); }
        return send(200, { ok: true });
      }
      if (method === 'DELETE') { const r = await google('DELETE', q.get('mode') === 'delete' ? `/calendars/${cal}` : `/users/me/calendarList/${cal}`); return r.status < 300 || r.status === 404 || r.status === 410 ? send(200, { ok: true }) : gerr(r); }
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
    if (p === '/api/move' && method === 'POST') {
      const [dAcc, dRaw] = split(q.get('destination'));
      if (!dAcc) return send(404, { error: 'google', message: 'This account was removed' });
      if (dAcc.ns === acc.ns) { const r = await google('POST', `/calendars/${cal}/events/${evId}/move?destination=${encodeURIComponent(dRaw || '')}&sendUpdates=none`); return r.status === 200 ? send(200, r.json) : gerr(r); }
      // między kontami Google nie przenosi: kopiujemy, a dopiero po udanej kopii usuwamy oryginał
      if (!ok(dAcc)) return noAuth(dAcc);
      const src = await google('GET', `/calendars/${cal}/events/${evId}`); if (src.status !== 200) return gerr(src);
      const b = {}; for (const k of ['id', 'summary', 'description', 'location', 'start', 'end', 'recurrence', 'colorId', 'reminders', 'extendedProperties', 'transparency', 'visibility', 'attendees']) if (src.json[k] !== undefined) b[k] = src.json[k];
      const to = `/calendars/${encodeURIComponent(dRaw || 'primary')}/events?sendUpdates=none`;
      let r = await gcall(dAcc, 'POST', to, b);
      if (r.status === 400 || r.status === 409) { delete b.id; r = await gcall(dAcc, 'POST', to, b); } // identyfikator zajęty albo nie do użycia w nowym kalendarzu
      if (r.status !== 200) return gerrFor(dAcc)(r);
      await google('DELETE', `/calendars/${cal}/events/${evId}?sendUpdates=none`);
      return send(200, r.json);
    }
    if (p === '/api/tasklists') {
      const lid = encodeURIComponent(rawId || '');
      if (method === 'POST') { const r = await google('POST', '/users/@me/lists', body, T); return r.status === 200 ? send(200, { ...r.json, id: acc.ns + r.json.id, account: acc.email || '' }) : gerr(r); }
      if (method === 'PATCH') { const r = await google('PATCH', `/users/@me/lists/${lid}`, body, T); return r.status === 200 ? send(200, { ...r.json, id: acc.ns + r.json.id }) : gerr(r); }
      if (method === 'DELETE') { const r = await google('DELETE', `/users/@me/lists/${lid}`, undefined, T); return r.status < 300 ? send(200, { ok: true }) : gerr(r); }
    }
    const tl = encodeURIComponent(rawId || '@default'), tid = q.get('id') ? encodeURIComponent(q.get('id')) : null;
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
