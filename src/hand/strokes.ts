import type opentype from 'opentype.js';
import type { GlyphShape } from '../glyphs/source';

/** One pen stroke as written on the pad: [x, y, pressure] in pad pixels (y down). */
export type Stroke = Array<[number, number, number]>;

/** Where the guide lines sit on the pad, in pad pixels from the top. */
export interface Guide {
  xLine: number;
  baseline: number;
}

type Cmd = opentype.PathCommand;

/** Drop points closer than `min` px and soften hand tremor with a short moving average. */
export function tidy(s: Stroke, min = 1.5): Stroke {
  const out: Stroke = [];
  for (const p of s) {
    const q = out[out.length - 1];
    if (!q || Math.hypot(p[0] - q[0], p[1] - q[1]) >= min) out.push(p);
  }
  if (out.length < 3) return out;
  return out.map((p, i) => {
    if (i === 0 || i === out.length - 1) return p;
    const a = out[i - 1], b = out[i + 1];
    return [(a[0] + 2 * p[0] + b[0]) / 4, (a[1] + 2 * p[1] + b[1]) / 4, p[2]];
  });
}

/** Counter-clockwise polygon (in y-up space) so every piece adds ink under the nonzero fill rule. */
function ccw(poly: Array<[number, number]>): Array<[number, number]> {
  let a = 0;
  for (let i = 0; i < poly.length; i++) {
    const [x1, y1] = poly[i], [x2, y2] = poly[(i + 1) % poly.length];
    a += x1 * y2 - x2 * y1;
  }
  return a < 0 ? [...poly].reverse() : poly;
}

function polyCmds(poly: Array<[number, number]>): Cmd[] {
  const p = ccw(poly);
  return [{ type: 'M', x: p[0][0], y: p[0][1] }, ...p.slice(1).map(([x, y]) => ({ type: 'L', x, y }) as Cmd), { type: 'Z' }];
}

function disc(x: number, y: number, r: number): Array<[number, number]> {
  const pts: Array<[number, number]> = [];
  for (let i = 0; i < 10; i++) pts.push([x + r * Math.cos((i / 10) * Math.PI * 2), y + r * Math.sin((i / 10) * Math.PI * 2)]);
  return pts;
}

/**
 * Turn pad strokes into a filled glyph outline in font units (y up, baseline 0, x-height line = xHeight).
 * Built from a disc at every point plus a quad between neighbours, all wound the same way, so overlaps
 * never punch holes. Pen width follows pressure.
 */
export function strokesToShape(key: string, strokes: Stroke[], guide: Guide, xHeight: number, penUnits: number): GlyphShape | null {
  const k = xHeight / (guide.baseline - guide.xLine);
  const cmds: Cmd[] = [];
  let x1 = Infinity, x2 = -Infinity, y1 = Infinity, y2 = -Infinity;
  const all = strokes.map((s) => tidy(s)).filter((s) => s.length);
  for (const s of all) for (const [x] of s) { x1 = Math.min(x1, x); x2 = Math.max(x2, x); }
  if (!all.length) return null;
  const left = x1;
  const points: Array<[number, number]> = [];
  for (const s of all) {
    const pts = s.map(([x, y, p]) => [(x - left) * k + penUnits, (guide.baseline - y) * k, (penUnits / 2) * (0.6 + 0.8 * (p || 0.5))] as const);
    for (let i = 0; i < pts.length; i++) {
      const [x, y, r] = pts[i];
      cmds.push(...polyCmds(disc(x, y, r)));
      points.push([x, y]);
      y1 = Math.min(y1, y - r); y2 = Math.max(y2, y + r);
      if (i === 0) continue;
      const [px, py, pr] = pts[i - 1];
      const dx = x - px, dy = y - py, len = Math.hypot(dx, dy) || 1;
      const nx = -dy / len, ny = dx / len;
      cmds.push(...polyCmds([[px + nx * pr, py + ny * pr], [x + nx * r, y + ny * r], [x - nx * r, y - ny * r], [px - nx * pr, py - ny * pr]]));
    }
  }
  const width = (x2 - left) * k + penUnits * 2;
  return {
    key,
    advance: width + penUnits,
    bbox: { x1: 0, y1, x2: width, y2 },
    points,
    path: { commands: cmds } as unknown as opentype.Path,
  };
}

/** Average lean of the writing: positive = leans right. Uses the direction of mostly-vertical segments. */
export function measureSlant(samples: Stroke[][]): number {
  let sum = 0, n = 0;
  for (const strokes of samples)
    for (const s of strokes.map((x) => tidy(x, 3)))
      for (let i = 1; i < s.length; i++) {
        const dx = s[i][0] - s[i - 1][0], dy = s[i][1] - s[i - 1][1];
        if (Math.abs(dy) > Math.abs(dx) * 2.5 && Math.abs(dy) > 2) {
          // pad y points down: a segment leaning right has its top end further right, i.e. dx/dy < 0
          sum += -dx / dy;
          n++;
        }
      }
  return n ? Math.max(-0.3, Math.min(0.3, sum / n)) : 0;
}
