// Persistence layer: IndexedDB for lecture data and AI caches, localStorage for
// progress/settings. No lecture content ships with the app; everything stored
// here comes from PDFs the user uploads at runtime.

const DB_NAME = 'pathology-study-desk';
const DB_VERSION = 1;
const PROGRESS_KEY = 'psd.progress.v1';
const SETTINGS_KEY = 'psd.settings.v1';
const SESSION_KEY_SLOT = 'psd.session.apiKey';

let dbPromise = null;

function openDb() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    let ok = false;
    try { ok = 'indexedDB' in window && !!window.indexedDB; } catch { ok = false; }
    if (!ok) {
      reject(new Error('IndexedDB is not available in this browser.'));
      return;
    }
    let req;
    try { req = indexedDB.open(DB_NAME, DB_VERSION); } catch (e) { reject(e); return; }
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('lectures')) db.createObjectStore('lectures', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('aiCache')) db.createObjectStore('aiCache', { keyPath: 'key' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Could not open the local database.'));
  });
  return dbPromise;
}

// If IndexedDB is unavailable (private mode, sandboxed frames), keep data in
// memory for this visit and report it so the UI can warn.
export const persistence = { indexedDb: true, local: true };
const memory = { lectures: new Map(), aiCache: new Map() };
const keyOf = { lectures: 'id', aiCache: 'key' };

function memTx(storeName, mode, fn) {
  const m = memory[storeName];
  const store = {
    getAll: () => ({ result: [...m.values()] }),
    get: k => ({ result: m.get(k) }),
    put: v => { m.set(v[keyOf[storeName]], v); return {}; },
    delete: k => { m.delete(k); return {}; },
    clear: () => { m.clear(); return {}; },
  };
  return Promise.resolve(fn(store)?.result);
}

async function tx(storeName, mode, fn) {
  if (persistence.indexedDb) {
    try { await openDb(); } catch (err) { persistence.indexedDb = false; console.warn('IndexedDB unavailable, keeping data in memory', err); }
  }
  return persistence.indexedDb ? txReal(storeName, mode, fn) : memTx(storeName, mode, fn);
}

function txReal(storeName, mode, fn) {
  return openDb().then(db => new Promise((resolve, reject) => {
    const t = db.transaction(storeName, mode);
    const store = t.objectStore(storeName);
    let result;
    const r = fn(store);
    if (r && 'onsuccess' in r) r.onsuccess = () => { result = r.result; };
    t.oncomplete = () => resolve(result);
    t.onerror = () => reject(t.error || new Error('Database transaction failed.'));
    t.onabort = () => reject(t.error || new Error('Database transaction aborted (storage may be full).'));
  }));
}

export const lectureStore = {
  all: () => tx('lectures', 'readonly', s => s.getAll()).then(list => (list || []).sort((a, b) => a.addedAt - b.addedAt)),
  get: id => tx('lectures', 'readonly', s => s.get(id)),
  put: lecture => tx('lectures', 'readwrite', s => s.put(lecture)),
  remove: id => tx('lectures', 'readwrite', s => s.delete(id)),
  clear: () => tx('lectures', 'readwrite', s => s.clear()),
};

export const aiCache = {
  get: key => tx('aiCache', 'readonly', s => s.get(key)).then(r => (r ? r.value : null)),
  put: (key, value) => tx('aiCache', 'readwrite', s => s.put({ key, value, at: Date.now() })),
  async removeByPrefix(prefix) {
    if (!persistence.indexedDb) { for (const k of [...memory.aiCache.keys()]) if (k.startsWith(prefix)) memory.aiCache.delete(k); return; }
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const t = db.transaction('aiCache', 'readwrite');
      const req = t.objectStore('aiCache').openCursor();
      req.onsuccess = () => {
        const cur = req.result;
        if (!cur) return;
        if (String(cur.key).startsWith(prefix)) cur.delete();
        cur.continue();
      };
      t.oncomplete = () => resolve();
      t.onerror = () => reject(t.error);
    });
  },
  clear: () => tx('aiCache', 'readwrite', s => s.clear()),
};

function readJson(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function writeJson(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch (e) {
    persistence.local = false;
    console.warn('localStorage write failed', e);
    return false;
  }
}

function session(op, key, value) {
  try {
    if (op === 'get') return sessionStorage.getItem(key);
    if (op === 'set') sessionStorage.setItem(key, value);
    else sessionStorage.removeItem(key);
  } catch { /* unavailable */ }
  return null;
}

export const progressStore = {
  load: () => readJson(PROGRESS_KEY, null),
  save: p => writeJson(PROGRESS_KEY, p),
  clear: () => { try { localStorage.removeItem(PROGRESS_KEY); } catch { /* ignore */ } },
};

const DEFAULT_SETTINGS = { model: 'claude-opus-5-5', rememberKey: false, aiVerified: false };

export const settingsStore = {
  load() {
    const s = { ...DEFAULT_SETTINGS, ...readJson(SETTINGS_KEY, {}) };
    // The key lives in localStorage only when the user opted in; otherwise it
    // lasts for this browser tab session.
    s.apiKey = s.rememberKey ? (s.apiKey || '') : (session('get', SESSION_KEY_SLOT) || '');
    return s;
  },
  save(s) {
    const copy = { ...s };
    if (!s.rememberKey) {
      if (s.apiKey) session('set', SESSION_KEY_SLOT, s.apiKey);
      else session('remove', SESSION_KEY_SLOT);
      delete copy.apiKey;
    } else {
      session('remove', SESSION_KEY_SLOT);
    }
    writeJson(SETTINGS_KEY, copy);
  },
  clear() {
    try { localStorage.removeItem(SETTINGS_KEY); } catch { /* ignore */ }
    session('remove', SESSION_KEY_SLOT);
  },
};

export async function storageEstimate() {
  if (navigator.storage && navigator.storage.estimate) {
    try { return await navigator.storage.estimate(); } catch { /* ignore */ }
  }
  return null;
}
