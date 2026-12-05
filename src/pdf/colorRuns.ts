/** A piece of text found in the PDF, in PDF points (origin bottom-left), with the colour it was drawn in. */
export interface TextRun {
  page: number;
  x: number;
  y: number;
  w: number;
  h: number;
  rgb: [number, number, number];
}

export interface ColorBucket {
  id: string;
  name: string;
}

/** Name a colour the way a customer would say it ("ตัวสีแดง"). */
export function bucketOf([r, g, b]: [number, number, number]): ColorBucket {
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  const l = (max + min) / 2 / 255;
  const s = max === min ? 0 : (max - min) / (255 - Math.abs(max + min - 255));
  if (s < 0.25) return l < 0.35 ? { id: 'black', name: 'ดำ' } : { id: 'gray', name: 'เทา' };
  let h = 0;
  const d = max - min;
  if (max === r) h = ((g - b) / d + 6) % 6;
  else if (max === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;
  h *= 60;
  if (h < 15 || h >= 330) return { id: 'red', name: 'แดง' };
  if (h < 45) return { id: 'orange', name: 'ส้ม' };
  if (h < 70) return { id: 'yellow', name: 'เหลือง' };
  if (h < 170) return { id: 'green', name: 'เขียว' };
  if (h < 260) return { id: 'blue', name: 'น้ำเงิน/ฟ้า' };
  return { id: 'purple', name: 'ม่วง/ชมพู' };
}

/**
 * Average the "ink" pixels inside a rectangle of a rendered page.
 * Returns null when the area is blank (e.g. a space character).
 */
export function inkColor(data: Uint8ClampedArray): [number, number, number] | null {
  let r = 0, g = 0, b = 0, n = 0;
  for (let i = 0; i < data.length; i += 4) {
    const pr = data[i], pg = data[i + 1], pb = data[i + 2];
    const lum = 0.299 * pr + 0.587 * pg + 0.114 * pb;
    const sat = Math.max(pr, pg, pb) - Math.min(pr, pg, pb);
    if (lum < 190 || sat > 70) { r += pr; g += pg; b += pb; n++; }
  }
  return n < 3 ? null : [r / n, g / n, b / n];
}

/**
 * Merge runs into boxes: pieces on the same line join into a line, and lines that sit right under each
 * other join into one paragraph box (so the handwriting can wrap naturally inside it).
 */
export function runsToBoxes(runs: TextRun[]): Array<{ page: number; x: number; y: number; w: number; h: number }> {
  const out: Array<{ page: number; x: number; y: number; w: number; h: number; lineH: number }> = [];
  const byPage = new Map<number, TextRun[]>();
  for (const r of runs) byPage.set(r.page, [...(byPage.get(r.page) ?? []), r]);
  for (const [page, list] of byPage) {
    list.sort((a, b) => (Math.abs(a.y - b.y) > Math.min(a.h, b.h) * 0.5 ? b.y - a.y : a.x - b.x));
    const lines: Array<{ x: number; y: number; w: number; h: number }> = [];
    for (const r of list) {
      const last = lines[lines.length - 1];
      const sameLine = last && Math.abs(last.y - r.y) < Math.min(last.h, r.h) * 0.5 && r.x - (last.x + last.w) < r.h * 2.5;
      if (sameLine) {
        const x2 = Math.max(last.x + last.w, r.x + r.w);
        last.x = Math.min(last.x, r.x);
        last.w = x2 - last.x;
        last.h = Math.max(last.h, r.h);
      } else lines.push({ x: r.x, y: r.y, w: r.w, h: r.h });
    }
    for (const ln of lines) {
      const prev = out[out.length - 1];
      const below = prev && prev.page === page && prev.y - (ln.y + ln.h) < ln.h * 0.9 && prev.y > ln.y
        && ln.x < prev.x + prev.w && ln.x + ln.w > prev.x;
      if (below) {
        const x2 = Math.max(prev.x + prev.w, ln.x + ln.w);
        prev.x = Math.min(prev.x, ln.x);
        prev.w = x2 - prev.x;
        prev.h = prev.y + prev.h - ln.y;
        prev.y = ln.y;
      } else out.push({ page, ...ln, lineH: ln.h });
    }
  }
  // breathing room so descenders/upper marks and the natural wobble stay inside
  return out.map(({ page, x, y, w, h, lineH }) => ({
    page, x: x - lineH * 0.15, y: y - lineH * 0.45, w: w + lineH * 0.8, h: h + lineH * 0.85,
  }));
}
