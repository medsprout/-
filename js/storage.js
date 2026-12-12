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
    if (!('indexedDB' in window)) {
      reject(new Error('IndexedDB is not available in this browser.'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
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

function tx(storeName, mode, fn) {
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
    console.error('localStorage write failed', e);
    return false;
  }
}

export const progressStore = {
  load: () => readJson(PROGRESS_KEY, null),
  save: p => writeJson(PROGRESS_KEY, p),
  clear: () => localStorage.removeItem(PROGRESS_KEY),
};

const DEFAULT_SETTINGS = { model: 'claude-opus-5-5', rememberKey: false, aiVerified: false };

export const settingsStore = {
  load() {
    const s = { ...DEFAULT_SETTINGS, ...readJson(SETTINGS_KEY, {}) };
    // The key lives in localStorage only when the user opted in; otherwise it
    // lasts for this browser tab session.
    s.apiKey = s.rememberKey ? (s.apiKey || '') : (sessionStorage.getItem(SESSION_KEY_SLOT) || '');
    return s;
  },
  save(s) {
    const copy = { ...s };
    if (!s.rememberKey) {
      if (s.apiKey) sessionStorage.setItem(SESSION_KEY_SLOT, s.apiKey);
      else sessionStorage.removeItem(SESSION_KEY_SLOT);
      delete copy.apiKey;
    } else {
      sessionStorage.removeItem(SESSION_KEY_SLOT);
    }
    writeJson(SETTINGS_KEY, copy);
  },
  clear() {
    localStorage.removeItem(SETTINGS_KEY);
    sessionStorage.removeItem(SESSION_KEY_SLOT);
  },
};

export async function storageEstimate() {
  if (navigator.storage && navigator.storage.estimate) {
    try { return await navigator.storage.estimate(); } catch { /* ignore */ }
  }
  return null;
}
