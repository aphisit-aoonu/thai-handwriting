import type { GlyphSource } from '../glyphs/source';
import { rng, type HandStyle } from '../style/presets';
import { layoutText, type PlacedCluster } from '../thai/layout';

const segmenter = new Intl.Segmenter('th', { granularity: 'word' });

/** One run of ink (about a word). SVG path data, y down, units = points/px of the box, origin top-left. */
export interface Ink {
  d: string;
  opacity: number;
  /** outline stroke width in the same units, makes the pen look heavier */
  weight: number;
}

export interface Composed {
  inks: Ink[];
  /** all ink joined, for quick checks */
  d: string;
  lines: number;
  size: number;
  overflow: boolean;
}

function lineWidth(clusters: PlacedCluster[]): number {
  return clusters.reduce((w, c) => w + c.advance, 0);
}

/** Break text into lines that fit maxWidth (font units), only at Thai/Latin word boundaries. */
export function wrap(text: string, src: GlyphSource, maxWidth: number, tracking: number): string[] {
  const out: string[] = [];
  for (const para of text.split(/\r?\n/)) {
    let line = '';
    for (const { segment } of segmenter.segment(para)) {
      const trial = line + segment;
      const clusters = layoutText(trial, src);
      const w = lineWidth(clusters) + clusters.length * tracking;
      if (w > maxWidth && line.trim()) {
        out.push(line.trimEnd());
        line = segment.trimStart();
      } else {
        line = trial;
      }
    }
    out.push(line.trimEnd());
  }
  return out;
}

const f = (n: number) => (Math.round(n * 100) / 100).toString();

/**
 * Lay text into a box and return one SVG path. Picks the largest size up to maxSize that fits;
 * if even minSize overflows, renders at minSize and flags overflow.
 */
export function composeBox(
  text: string,
  src: GlyphSource,
  style: HandStyle,
  box: { w: number; h: number },
  opts: { maxSize: number; minSize: number; lineGap?: number; seed?: number; natural?: number },
): Composed {
  const lineGap = opts.lineGap ?? 1.55;
  let size = opts.maxSize;
  let lines: string[] = [];
  for (; size >= opts.minSize; size -= 0.5) {
    const scale = size / src.unitsPerEm;
    // leave room for the natural wobble so the last letters never touch the box edge
    lines = wrap(text, src, (box.w * 0.94) / scale, style.tracking * src.unitsPerEm);
    if (size * (1.05 + (lines.length - 1) * lineGap + 0.4) <= box.h) break;
  }
  const overflow = size < opts.minSize;
  if (overflow) size = opts.minSize;

  const n = opts.natural ?? 1;
  const rand = rng(opts.seed ?? hash(text));
  const r = () => rand() * 2 - 1;
  const upm = src.unitsPerEm;
  const inks: Ink[] = [];
  let cur: string[] = [];
  let ink: Omit<Ink, 'd'> = { opacity: 1, weight: 0 };
  const newInk = () => {
    if (cur.length) inks.push({ d: cur.join(''), ...ink });
    cur = [];
    // pen pressure: darker/lighter and thicker/thinner per word
    ink = { opacity: 1 - rand() * 0.12 * n, weight: size * (0.004 + rand() * 0.012 * n) };
  };
  newInk();

  lines.forEach((line, i) => {
    // the whole line drifts up/down slowly and tilts a little, like writing on unruled paper
    const wave = box.w * (0.7 + rand() * 0.9);
    const phase = rand() * Math.PI * 2;
    const slope = r() * 0.012 * n;
    const driftAmp = 0.05 * size * n;
    const baseline = size * (1.05 + i * lineGap);
    let pen = upm * Math.abs(r()) * 0.12 * n;
    for (const pc of layoutText(line, src)) {
      const isSpace = pc.glyphs.length === 1 && /\s/.test(pc.glyphs[0].ch);
      if (isSpace) newInk();
      const ox = pen * (size / upm);
      const drift = Math.sin((ox / wave) * Math.PI * 2 + phase) * driftAmp + ox * slope;
      const k = (size / upm) * (1 + r() * style.sizeJitter * n);
      const rot = (r() * style.wobble * n * Math.PI) / 180;
      const oy = baseline + drift + r() * style.bounce * size * n;
      const cos = Math.cos(rot), sin = Math.sin(rot);
      for (const g of pc.glyphs) {
        // each written letter is a little different: smooth warp + own nudge and turn
        const w = warp(rand, upm * 0.028 * n);
        const gRot = (r() * 1.5 * n * Math.PI) / 180;
        const gdx = r() * upm * 0.015 * n, gdy = r() * upm * 0.02 * n;
        const gc = Math.cos(gRot), gs = Math.sin(gRot);
        const P = (x: number, y: number) => {
          const [wx, wy] = w(x, y);
          let lx = wx * gc - wy * gs + g.x - pc.glyphs[0].x + gdx;
          let ly = wx * gs + wy * gc + g.y + gdy;
          const sx = (lx + ly * style.slant) * k;
          const sy = -ly * k;
          return f(ox + sx * cos - sy * sin) + ' ' + f(oy + sx * sin + sy * cos);
        };
        const vs = g.role === 'base' || g.role === 'spacing' ? src.variants?.(g.ch) : undefined;
        const shape = vs && vs.length > 1 ? vs[Math.floor(rand() * vs.length)] : g.shape;
        for (const c of shape.path.commands) {
          if (c.type === 'M') cur.push('M' + P(c.x, c.y));
          else if (c.type === 'L') cur.push('L' + P(c.x, c.y));
          else if (c.type === 'Q') cur.push('Q' + P(c.x1, c.y1) + ' ' + P(c.x, c.y));
          else if (c.type === 'C') cur.push('C' + P(c.x1, c.y1) + ' ' + P(c.x2, c.y2) + ' ' + P(c.x, c.y));
          else if (c.type === 'Z') cur.push('Z');
        }
      }
      const gapJitter = isSpace ? r() * 0.08 * upm * n : r() * 0.025 * upm * n;
      pen += pc.advance + style.tracking * upm + gapJitter;
    }
  });
  newInk();
  return { inks, d: inks.map((i) => i.d).join(''), lines: lines.length, size, overflow };
}

/** Smooth random displacement field so repeated letters never come out identical. */
function warp(rand: () => number, amp: number) {
  const fx = (Math.PI * 2) / (600 + rand() * 700), fy = (Math.PI * 2) / (600 + rand() * 700);
  const p = [0, 1, 2, 3].map(() => rand() * Math.PI * 2);
  return (x: number, y: number): [number, number] => [
    x + amp * (0.6 * Math.sin(fy * y + p[0]) + 0.4 * Math.sin(fx * x + p[1])),
    y + amp * 0.7 * (0.6 * Math.sin(fx * x + p[2]) + 0.4 * Math.sin(fy * y + p[3])),
  ];
}

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}
