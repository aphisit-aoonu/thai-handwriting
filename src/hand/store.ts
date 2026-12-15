import type { Stroke } from './strokes';

/** The user's handwriting: letter → list of written samples (each sample = its strokes). Kept only in this browser. */
export type Samples = Record<string, Stroke[][]>;

const DB = 'thai-handwriting';
const STORE = 'hand';
const KEY = 'samples';

function db(): Promise<IDBDatabase> {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}

export async function loadSamples(): Promise<Samples> {
  try {
    const d = await db();
    return await new Promise((res) => {
      const q = d.transaction(STORE).objectStore(STORE).get(KEY);
      q.onsuccess = () => res((q.result as Samples) ?? {});
      q.onerror = () => res({});
    });
  } catch {
    return {};
  }
}

export async function saveSamples(s: Samples): Promise<void> {
  try {
    const d = await db();
    await new Promise<void>((res, rej) => {
      const t = d.transaction(STORE, 'readwrite');
      t.objectStore(STORE).put(s, KEY);
      t.oncomplete = () => res();
      t.onerror = () => rej(t.error);
    });
  } catch {
    // private mode etc.: the pad still works for this session
  }
}
