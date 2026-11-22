/*
 * Test-only: an in-memory localStorage.
 *
 * jsdom 25 under vitest exposes sessionStorage but not localStorage (see
 * auth.test.ts), so tests that care about storage install this one. It also
 * empties sessionStorage, which jsdom keeps between tests in a file.
 */
export function useFakeStorage(): Storage {
  const map = new Map<string, string>();
  const storage: Storage = {
    get length() {
      return map.size;
    },
    clear: () => map.clear(),
    getItem: (k) => map.get(k) ?? null,
    key: (i) => [...map.keys()][i] ?? null,
    removeItem: (k) => void map.delete(k),
    setItem: (k, v) => void map.set(k, String(v)),
  };
  Object.defineProperty(window, "localStorage", { value: storage, configurable: true });
  window.sessionStorage.clear();
  return storage;
}
