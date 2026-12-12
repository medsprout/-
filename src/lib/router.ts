import { useSyncExternalStore } from 'react';

/**
 * Minimal hash router using plain ASCII hashes (no slashes), so routes also
 * work when the app is embedded where only "#name" style hashes are kept:
 *   "#lesson-resp-1" → ['lesson', 'resp-1']
 *   "#revision-fill" → ['revision', 'fill']
 *   "" or "#home"    → []
 * Paths are written in code as "/lesson/resp-1" and converted here.
 */
const PAGES = ['course', 'lesson', 'practice', 'flashcards', 'exam', 'revision', 'progress'];

const subscribe = (cb: () => void) => {
  window.addEventListener('hashchange', cb);
  return () => window.removeEventListener('hashchange', cb);
};
const getHash = () => window.location.hash;

export function parseHash(hash: string): string[] {
  let h = decodeURIComponent(hash.replace(/^#/, ''));
  // Legacy "#/lesson/resp-1" links.
  if (h.startsWith('/')) return h.split('/').filter(Boolean);
  if (!h || h === 'home') return [];
  const page = PAGES.find((p) => h === p || h.startsWith(p + '-'));
  if (!page) return [h];
  h = h.slice(page.length + 1);
  return h ? [page, h] : [page];
}

export function useRoute(): string[] {
  const hash = useSyncExternalStore(subscribe, getHash);
  return parseHash(hash);
}

/** "/lesson/resp-1" → "#lesson-resp-1"; "/" → "#home". */
export const href = (path: string) => {
  const parts = path.split('/').filter(Boolean);
  return '#' + (parts.length ? parts.join('-') : 'home');
};

export function navigate(path: string) {
  window.location.hash = href(path);
}
