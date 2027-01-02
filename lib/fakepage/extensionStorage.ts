/**
 * The extension's storage as wxt hands it to the options page, for that
 * page's tests (lib/options): whoever follows a key hears of each change of
 * it, a key can be slow to read, and a write can be refused.
 */
export function extensionStorage() {
  const values = new Map<string, unknown>();
  const watchers = new Set<{ key: string; fn: (v: unknown) => void }>();
  const slow = new Set<string>();
  const refused = new Set<string>();
  const waits: (() => void)[] = [];
  const writes: string[] = [];
  /** What is kept in one area, as the browser's own call for it says. */
  const area = (name: string) => ({ get: async () => Object.fromEntries([...values].filter(([key]) => key.startsWith(name + ':')).map(([key, v]) => [key.slice(name.length + 1), v])) });
  const tell = (key: string, value: unknown) => [...watchers].filter((w) => w.key === key).forEach((w) => w.fn(structuredClone(value)));
  const storage = {
    getItem: async (key: string) => {
      if (slow.has(key)) await new Promise<void>((w) => waits.push(w));
      return structuredClone(values.get(key) ?? null);
    },
    setItem: async (key: string, value: unknown) => {
      writes.push(key);
      if (refused.has(key)) throw new Error('QUOTA_BYTES_PER_ITEM quota exceeded');
      values.set(key, structuredClone(value));
      tell(key, value);
    },
    removeItem: async (key: string) => void (values.delete(key) && tell(key, null)),
    watch: (key: string, fn: (v: unknown) => void) => {
      const w = { key, fn };
      watchers.add(w);
      return () => watchers.delete(w);
    },
  };
  return {
    storage,
    /** The browser's own word for it. */
    areas: { storage: { sync: area('sync'), local: area('local') } },
    values,
    /** The keys that were written, in order. */
    writes,
    slow,
    refused,
    /** What was slow to be read is read. */
    go: () => (slow.clear(), waits.splice(0).forEach((w) => w())),
    clear: () => ([values, watchers, slow, refused].forEach((x) => x.clear()), void (writes.length = 0)),
  };
}
