type Entry<T> = { data: T; expiresAt: number; setAt: number };

const store = new Map<string, Entry<unknown>>();

export function cacheGet<T>(key: string): T | null {
  const entry = store.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    store.delete(key);
    return null;
  }
  return entry.data as T;
}

export function cacheSet<T>(key: string, data: T, ttlMs: number): void {
  store.set(key, { data, expiresAt: Date.now() + ttlMs, setAt: Date.now() });
}

/** Returns ms since data was cached, or null if key is missing (ignores TTL). */
export function cacheAge(key: string): number | null {
  const entry = store.get(key);
  if (!entry) return null;
  return Date.now() - entry.setAt;
}

export function cacheDelete(key: string): void {
  store.delete(key);
}
