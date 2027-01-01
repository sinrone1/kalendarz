// Lokalna pamięć podręczna w IndexedDB (z awaryjnym trybem w pamięci, gdy IDB jest niedostępne).
const NAME = 'kalendarz', VERSION = 1;
let dbp = null, dbCur = null;
const mem = { kv: new Map(), events: new Map(), queue: new Map() };
let useMem = false;

function open() {
  if (dbp) return dbp;
  dbp = new Promise((resolve) => {
    try {
      const r = indexedDB.open(NAME, VERSION);
      r.onupgradeneeded = () => {
        const db = r.result;
        db.createObjectStore('kv');
        db.createObjectStore('events', { keyPath: 'key' });
        db.createObjectStore('queue', { keyPath: 'qid' });
      };
      r.onsuccess = () => {
        const db = r.result;
        // iOS zamyka połączenie IndexedDB, gdy aplikacja trafia w tło: wtedy otwieramy je od nowa przy następnym użyciu
        db.onclose = () => { if (dbp && db === dbCur) dbp = null; };
        db.onversionchange = () => { db.close(); if (db === dbCur) dbp = null; };
        dbCur = db; resolve(db);
      };
      r.onerror = () => { useMem = true; resolve(null); };
      r.onblocked = () => { useMem = true; resolve(null); };
    } catch { useMem = true; resolve(null); }
  });
  return dbp;
}
const wrap = (rq) => new Promise((res, rej) => { rq.onsuccess = () => res(rq.result); rq.onerror = () => rej(rq.error); });
// iOS potrafi zaciąć zapis bez żadnego błędu (np. po powrocie z tła). Po STUCK ms uznajemy połączenie za martwe i otwieramy nowe.
const STUCK = 4000;
const limited = (pr) => { let t; return Promise.race([pr, new Promise((_, rej) => { t = setTimeout(() => rej(Object.assign(new Error('storage connection closed'), { name: 'InvalidStateError' })), STUCK); })]).finally(() => clearTimeout(t)); };
async function tx(store, mode, fn, retry = true) { return limited(txRun(store, mode, fn)).catch(async (e) => {
  // połączenie zamknięte przez system albo zacięte: otwieramy bazę ponownie i próbujemy raz jeszcze
  if (retry && (e?.name === 'InvalidStateError' || e?.name === 'TransactionInactiveError' || e?.name === 'AbortError' || /closing|closed/i.test(e?.message || ''))) {
    try { dbCur?.close(); } catch { /* już zamknięte */ }
    dbp = null;
    return tx(store, mode, fn, false);
  }
  // pamięć podręczna to tylko kopia: jej błąd nie może zatrzymać zapisu do Google ani zdjąć wydarzenia z ekranu
  if (mode === 'readwrite') { console.warn('db', store, e); return null; }
  throw e;
}); }
async function txRun(store, mode, fn) {
  const db = await open();
  if (!db) return null;
  {
    const t = db.transaction(store, mode);
    const done = new Promise((res, rej) => { t.oncomplete = res; t.onerror = () => rej(t.error); t.onabort = () => rej(t.error); });
    const out = await fn(t.objectStore(store));
    await done;
    return out;
  }
}

export const kv = {
  async get(k) { await open(); if (useMem) return mem.kv.get(k); return tx('kv', 'readonly', (s) => wrap(s.get(k))); },
  async set(k, v) { await open(); if (useMem) { mem.kv.set(k, v); return; } return tx('kv', 'readwrite', (s) => wrap(s.put(v, k))); },
};
function table(name) {
  return {
    async all() { await open(); if (useMem) return [...mem[name].values()]; return tx(name, 'readonly', (s) => wrap(s.getAll())); },
    async putMany(list) {
      await open();
      const kp = name === 'events' ? 'key' : 'qid';
      if (useMem) { for (const x of list) mem[name].set(x[kp], x); return; }
      return tx(name, 'readwrite', (s) => { for (const x of list) s.put(x); });
    },
    async delMany(keys) {
      await open();
      if (useMem) { for (const k of keys) mem[name].delete(k); return; }
      return tx(name, 'readwrite', (s) => { for (const k of keys) s.delete(k); });
    },
    async clear() { await open(); if (useMem) { mem[name].clear(); return; } return tx(name, 'readwrite', (s) => { s.clear(); }); },
  };
}
export const eventsTable = table('events');
export const queueTable = table('queue');
export async function wipe() { await Promise.all([eventsTable.clear(), queueTable.clear()]); const db = await open(); if (db) await tx('kv', 'readwrite', (s) => { s.clear(); }); else mem.kv.clear(); }
