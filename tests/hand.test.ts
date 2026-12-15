import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { FontSource } from '../src/glyphs/source';
import { UserSource } from '../src/glyphs/user';
import { measureSlant, strokesToShape, type Stroke } from '../src/hand/strokes';
import { composeBox } from '../src/render/compose';
import { PRESETS } from '../src/style/presets';

const bytes = (p: string) => {
  const b = readFileSync(new URL(p, import.meta.url));
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
};
const itim = FontSource.fromBuffers([
  bytes('../node_modules/@fontsource/itim/files/itim-thai-400-normal.woff'),
  bytes('../node_modules/@fontsource/itim/files/itim-latin-400-normal.woff'),
]);
const GUIDE = { xLine: 0.38, baseline: 0.7 };

/** a hand-drawn "ร"-ish loop sitting between the guide lines (pad units 0..1) */
const letter = (shift = 0, lean = 0): Stroke[] => [
  Array.from({ length: 40 }, (_, i) => {
    const t = i / 39;
    const y = 0.7 - t * 0.32;
    return [0.4 + shift + Math.sin(t * 6) * 0.08 + (0.7 - y) * lean, y, 0.5] as [number, number, number];
  }),
];

describe('pad strokes → glyph', () => {
  it('lands on the baseline and reaches the x-height line', () => {
    const s = strokesToShape('ร', letter().map((st) => st.map(([x, y, p]) => [x * 1000, y * 1000, p])), { xLine: 380, baseline: 700 }, itim.xHeight, 55)!;
    expect(s.bbox.y1).toBeLessThan(10);
    expect(s.bbox.y2).toBeGreaterThan(itim.xHeight - 10);
    expect(s.advance).toBeGreaterThan(s.bbox.x2);
    // every sub-path wound the same way so nothing cancels under the nonzero rule
    let area = 0, pts: Array<[number, number]> = [], signs = new Set<number>();
    for (const c of s.path.commands) {
      if (c.type === 'M') pts = [[c.x, c.y]];
      else if (c.type === 'L') pts.push([c.x, c.y]);
      else if (c.type === 'Z') {
        area = 0;
        for (let i = 0; i < pts.length; i++) { const [a, b] = pts[i], [d, e] = pts[(i + 1) % pts.length]; area += a * e - d * b; }
        if (Math.abs(area) > 1e-6) signs.add(Math.sign(area));
      }
    }
    expect([...signs]).toEqual([1]);
  });

  it('measures a right-leaning hand as positive slant', () => {
    const lean = (l: number) => [[[[0.5, 0.7, 0.5], [0.5 + l * 0.02, 0.6, 0.5], [0.5 + l * 0.04, 0.5, 0.5], [0.5 + l * 0.06, 0.4, 0.5]]]] as Stroke[][];
    const px = (s: Stroke[][]) => s.map((x) => x.map((st) => st.map(([a, b, p]) => [a * 1000, b * 1000, p] as [number, number, number])));
    expect(measureSlant(px(lean(1)))).toBeGreaterThan(0.1);
    expect(measureSlant(px(lean(-1)))).toBeLessThan(-0.1);
  });
});

describe('UserSource', () => {
  const src = new UserSource(itim, { 'ร': [letter(), letter(0.02, 0.2)] }, GUIDE);
  it('uses the hand-written letter and falls back to the font for the rest', () => {
    expect(src.get('ร')!.key).toBe('ร#0');
    expect(src.variants('ร')).toHaveLength(2);
    expect(src.get('ก')!.key).toBe('ก');
  });
  it('composes mixed text without overflow', () => {
    const c = composeBox('รักร้อน กรรไกร', src, PRESETS[0], { w: 300, h: 40 }, { maxSize: 20, minSize: 7 });
    expect(c.overflow).toBe(false);
    expect(c.d.length).toBeGreaterThan(1000);
  });
});
