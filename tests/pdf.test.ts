import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import { describe, expect, it } from 'vitest';
import { FontSource } from '../src/glyphs/source';
import { cleanThai, textInBox, writePdf, type PdfBox, type PdfDoc } from '../src/pdf/pdf';
import { composeBox } from '../src/render/compose';
import { PRESETS } from '../src/style/presets';

const bytes = (p: string) => {
  const b = readFileSync(new URL(p, import.meta.url));
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
};
const font = FontSource.fromBuffers([
  bytes('../node_modules/@fontsource/itim/files/itim-thai-400-normal.woff'),
  bytes('../node_modules/@fontsource/itim/files/itim-latin-400-normal.woff'),
]);
const sriracha = FontSource.fromBuffers([
  bytes('../node_modules/@fontsource/sriracha/files/sriracha-thai-400-normal.woff'),
  bytes('../node_modules/@fontsource/sriracha/files/sriracha-latin-400-normal.woff'),
]);
const open =(b: ArrayBuffer) => pdfjs.getDocument({ data: new Uint8Array(b.slice(0)) }).promise as unknown as Promise<PdfDoc>;

async function allText(b: ArrayBuffer, page: number) {
  const d = await open(b);
  const c = await (await d.getPage(page)).getTextContent();
  return c.items.map((i) => ('str' in i ? i.str : '')).join('');
}

describe('PDF → handwriting', () => {
  const src = bytes('./fixtures/test3.pdf');
  // answer of question 1 on page 1: drawn at x=70, baseline y=624, size 14
  const geom = { page: 0, x: 60, y: 616, w: 470, h: 24 };

  it('finds the typed answer inside the box', async () => {
    const doc = await open(src);
    const { text, size } = await textInBox(doc, geom);
    expect(text).toBe('ประเทศไทยมี 77 จังหวัด');
    expect(size).toBeCloseTo(14, 0);
  });

  it('repairs sara am damage from extraction', async () => {
    const doc = await open(src);
    const q4 = await textInBox(doc, { page: 0, x: 60, y: 368, w: 470, h: 24 });
    expect(q4.text).toBe('ปู่ชอบปลูกผัก ย่าชอบทำขนมไทย ส่วนตายายชอบฟังเพลงลูกทุ่ง');
  });

  it('writes a new PDF: same pages, questions kept, answer replaced by ink', async () => {
    const doc = await open(src);
    const found = await textInBox(doc, geom);
    const box: PdfBox = { id: 1, ...geom, text: found.text, textSize: found.size };
    const c = composeBox(box.text, font, PRESETS[0], box, { maxSize: 16, minSize: 7 });
    expect(c.overflow).toBe(false);
    expect(c.d.length).toBeGreaterThan(100);
    const out = await writePdf(src, [{ box, inks: c.inks }], [0.1, 0.22, 0.69]);
    const outBuf = out.buffer.slice(out.byteOffset, out.byteOffset + out.byteLength) as ArrayBuffer;
    const outDoc = await open(outBuf);
    expect(outDoc.numPages).toBe(3);
    const t = cleanThai(await allText(outBuf, 1));
    expect(t).toContain('ประเทศไทยมีกี่จังหวัด');
    expect(t).toContain('น้ำแข็งละลายที่อุณหภูมิเท่าไร');
  });

  it('flattened pages drop the typed text under the boxes; other pages stay as they were', async () => {
    const jpg = Uint8Array.from(atob(
      '/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=',
    ), (c) => c.charCodeAt(0));
    const box: PdfBox = { id: 1, ...geom, text: 'ทดสอบ', textSize: 14 };
    const c = composeBox(box.text, font, PRESETS[0], box, { maxSize: 16, minSize: 7 });
    const out = await writePdf(src, [{ box, inks: c.inks }], [0.1, 0.22, 0.69], new Map([[0, jpg]]));
    const buf = out.buffer.slice(out.byteOffset, out.byteOffset + out.byteLength) as ArrayBuffer;
    expect((await open(buf)).numPages).toBe(3);
    expect(cleanThai(await allText(buf, 1))).not.toContain('ประเทศไทยมี 77');
    expect(cleanThai(await allText(buf, 2))).toContain('ประเทศไทยมี 77 จังหวัด');
  });

  it('showcase: all four answers on page 1, each in a different style (written to .out/ for eyeballing)', async () => {
    const doc = await open(src);
    const geoms = [
      { page: 0, x: 60, y: 616, w: 470, h: 26 },
      { page: 0, x: 60, y: 540, w: 470, h: 26 },
      { page: 0, x: 60, y: 444, w: 470, h: 46 },
      { page: 0, x: 60, y: 368, w: 470, h: 26 },
    ];
    const inks = [];
    for (const [i, g] of geoms.entries()) {
      const f = await textInBox(doc, g);
      const box: PdfBox = { id: i + 1, ...g, text: f.text, textSize: f.size };
      const st = PRESETS[i];
      const c = composeBox(box.text, st.font === 'itim' ? font : sriracha, st, box, { maxSize: 16, minSize: 7, seed: i + 1 });
      expect(c.overflow, box.text).toBe(false);
      inks.push({ box, inks: c.inks });
    }
    const out = await writePdf(src, inks, [0.1, 0.22, 0.69]);
    mkdirSync(new URL('../.out/', import.meta.url), { recursive: true });
    writeFileSync(new URL('../.out/showcase.pdf', import.meta.url), out);
  });
});
