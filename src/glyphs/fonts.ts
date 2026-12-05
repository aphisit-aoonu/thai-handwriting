import itimThai from '@fontsource/itim/files/itim-thai-400-normal.woff?url';
import itimLatin from '@fontsource/itim/files/itim-latin-400-normal.woff?url';
import srirachaThai from '@fontsource/sriracha/files/sriracha-thai-400-normal.woff?url';
import srirachaLatin from '@fontsource/sriracha/files/sriracha-latin-400-normal.woff?url';
import type { FontId } from '../style/presets';
import { FontSource } from './source';

const URLS: Record<FontId, string[]> = {
  itim: [itimThai, itimLatin],
  sriracha: [srirachaThai, srirachaLatin],
};

const loaded = new Map<FontId, Promise<FontSource>>();

export function loadFont(id: FontId): Promise<FontSource> {
  let p = loaded.get(id);
  if (!p) {
    p = Promise.all(URLS[id].map((u) => fetch(u).then((r) => r.arrayBuffer()))).then(FontSource.fromBuffers);
    loaded.set(id, p);
  }
  return p;
}
