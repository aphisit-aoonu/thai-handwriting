import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { FontSource } from '../src/glyphs/source';
import { ASCENDER } from '../src/thai/chars';
import { toClusters } from '../src/thai/cluster';
import { layoutText, placedBox, type Placed } from '../src/thai/layout';

const buf = (p: string) => {
  const b = readFileSync(new URL(`../node_modules/@fontsource/${p}`, import.meta.url));
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
};

const FONTS = {
  itim: FontSource.fromBuffers([buf('itim/files/itim-thai-400-normal.woff'), buf('itim/files/itim-latin-400-normal.woff')]),
  sriracha: FontSource.fromBuffers([buf('sriracha/files/sriracha-thai-400-normal.woff'), buf('sriracha/files/sriracha-latin-400-normal.woff')]),
};

export const HARD_WORDS = [
  'ที่', 'ปุ๊กกี้', 'น้ำ', 'ฤๅษี', 'ปั้น', 'ฟื้น', 'ญาติ', 'ฐาน', 'กั๊ก', 'ปี่', 'ฝั่ง',
  'ฎีกา', 'ปฏิบัติ', 'กุ้ง', 'ฟุ้ง', 'เป็น', 'ก็', 'ศักดิ์', 'สิทธิ์', 'ญุ', 'ฐู', 'ฎุ', 'ปั๋ว', 'ฟ้า', 'ทำ', 'ป่ำ',
];

const overlap = (a: Placed, b: Placed, tol: number) => {
  const p = placedBox(a), q = placedBox(b);
  return p.x1 < q.x2 - tol && q.x1 < p.x2 - tol && p.y1 < q.y2 - tol && q.y1 < p.y2 - tol;
};

describe('clusters', () => {
  it('splits sara am into nikhahit + aa and keeps tone in the same cluster', () => {
    const [c] = toClusters('น้ำ');
    expect(c.base).toBe('น');
    expect(c.upper).toEqual(['ํ']);
    expect(c.top).toEqual(['้']);
    expect(c.trail).toEqual(['า']);
  });
  it('normalizes tone typed before upper vowel', () => {
    const [c] = toClusters('ก้ั');
    expect(c.upper).toEqual(['ั']);
    expect(c.top).toEqual(['้']);
  });
});

for (const [name, src] of Object.entries(FONTS)) {
  describe(`layout (${name})`, () => {
    const tol = src.unitsPerEm * 0.005;
    for (const word of HARD_WORDS) {
      it(word, () => {
        for (const pc of layoutText(word, src)) {
          const base = pc.glyphs.find((g) => g.role === 'base')!;
          const marks = pc.glyphs.filter((g) => g.role === 'upper' || g.role === 'top' || g.role === 'lower');
          for (let i = 0; i < marks.length; i++)
            for (let j = i + 1; j < marks.length; j++)
              expect(overlap(marks[i], marks[j], tol), `${marks[i].ch}/${marks[j].ch}`).toBe(false);
          for (const m of marks) {
            const mb = placedBox(m);
            if (m.role === 'lower') {
              expect(mb.y2).toBeLessThanOrEqual(Math.min(0, placedBox(base).y1) + tol);
            } else if (ASCENDER.has(base.ch)) {
              expect(mb.y1).toBeGreaterThanOrEqual(src.xHeight - tol);
              const tall = base.shape.points.filter(([, y]) => y > src.xHeight + src.unitsPerEm * 0.06);
              const ascX = Math.min(...tall.map(([x]) => x)) + base.x;
              expect(mb.x2, `${m.ch} hits the tail of ${base.ch}`).toBeLessThanOrEqual(ascX + tol);
            } else {
              expect(mb.y1).toBeGreaterThanOrEqual(placedBox(base).y2 - tol);
            }
          }
          const ups = marks.filter((m) => m.role === 'upper');
          for (const t of marks.filter((m) => m.role === 'top'))
            for (const u of ups) expect(placedBox(t).y1).toBeGreaterThanOrEqual(placedBox(u).y2 - tol);
        }
      });
    }
    it('uses tail-less forms under lower vowels', () => {
      const [pc] = layoutText('ญุ', src);
      expect(pc.glyphs[0].shape.key).toBe('yoYingthai.less');
    });
  });
}
