import * as pdfjs from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { PDFDocument, rgb } from 'pdf-lib';
import type { Ink } from '../render/compose';

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

/** A region in PDF user space: origin bottom-left, y up, units = points. */
export interface PdfBox {
  id: number;
  page: number;
  x: number;
  y: number;
  w: number;
  h: number;
  text: string;
  /** typical text size found inside the box, points */
  textSize: number;
}

export async function openPdf(bytes: ArrayBuffer) {
  return pdfjs.getDocument({ data: bytes.slice(0) }).promise;
}

export type PdfDoc = Awaited<ReturnType<typeof openPdf>>;

/** Text inside the box, in reading order. Thai PDFs often extract badly, so callers must let the user edit it. */
export async function textInBox(doc: PdfDoc, box: Omit<PdfBox, 'text' | 'textSize' | 'id'>) {
  const page = await doc.getPage(box.page + 1);
  const content = await page.getTextContent();
  const items: Array<{ s: string; x: number; y: number; h: number; eol: boolean }> = [];
  for (const it of content.items) {
    if (!('str' in it) || !it.str) continue;
    const [, , , d, e, f] = it.transform as number[];
    const h = Math.abs(d) || it.height;
    const cx = e + it.width / 2;
    const cy = f + h * 0.35;
    if (cx >= box.x && cx <= box.x + box.w && cy >= box.y && cy <= box.y + box.h)
      items.push({ s: it.str, x: e, y: f, h, eol: it.hasEOL });
  }
  if (!items.length) return { text: '', size: 0 };
  const size = median(items.map((i) => i.h));
  items.sort((a, b) => (Math.abs(a.y - b.y) > size * 0.5 ? b.y - a.y : a.x - b.x));
  let text = '';
  let lastY = items[0].y;
  for (const it of items) {
    if (Math.abs(it.y - lastY) > size * 0.5) text = text.trimEnd() + '\n';
    text += it.s;
    lastY = it.y;
  }
  return { text: cleanThai(text).trim(), size };
}

/** Undo common Thai PDF extraction damage (sara am split or doubled, stray spaces before marks). */
export function cleanThai(s: string): string {
  return s
    .normalize('NFC')
    .replace(/ำา/g, 'ำ')
    .replace(/ํา/g, 'ำ')
    .replace(/ (?=[ัิ-ฺ็-๎])/g, '');
}

function median(a: number[]) {
  const s = [...a].sort((x, y) => x - y);
  return s[Math.floor(s.length / 2)];
}

export interface InkPath {
  box: PdfBox;
  inks: Ink[];
}

/**
 * Build the output PDF. Pages without boxes are copied untouched. Pages listed in `flat` are replaced by
 * their rendered image (already whited-out inside the boxes), so the typed text under the handwriting is
 * really gone, not just covered. Handwriting is always drawn as vector paths on top.
 */
export async function writePdf(
  original: ArrayBuffer,
  inks: InkPath[],
  ink: [number, number, number],
  flat?: Map<number, Uint8Array>,
) {
  const doc = await PDFDocument.load(original.slice(0));
  if (flat) {
    for (const [i, jpg] of [...flat.entries()].sort((a, b) => a[0] - b[0])) {
      const old = doc.getPage(i);
      const { x, y, width, height } = old.getMediaBox();
      const img = await doc.embedJpg(jpg);
      doc.removePage(i);
      const page = doc.insertPage(i, [width, height]);
      page.setMediaBox(x, y, width, height);
      const crop = old.getCropBox();
      page.drawImage(img, { x: crop.x, y: crop.y, width: crop.width, height: crop.height });
      page.setCropBox(crop.x, crop.y, crop.width, crop.height);
    }
  }
  const color = rgb(...ink);
  for (const { box, inks: runs } of inks) {
    const page = doc.getPage(box.page);
    if (!flat?.has(box.page)) page.drawRectangle({ x: box.x, y: box.y, width: box.w, height: box.h, color: rgb(1, 1, 1) });
    for (const run of runs) {
      if (!run.d) continue;
      page.drawSvgPath(run.d, {
        x: box.x, y: box.y + box.h, color, opacity: run.opacity,
        borderColor: color, borderWidth: run.weight, borderOpacity: run.opacity,
      });
    }
  }
  return doc.save();
}

/** Render a page at `dpi` with the boxes painted white, as JPEG bytes (browser only). */
export async function flattenPage(pdf: PdfDoc, pageIndex: number, boxes: PdfBox[], dpi = 200): Promise<Uint8Array> {
  const page = await pdf.getPage(pageIndex + 1);
  const vp = page.getViewport({ scale: dpi / 72 });
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(vp.width);
  canvas.height = Math.round(vp.height);
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  await page.render({ canvasContext: ctx, viewport: vp }).promise;
  for (const b of boxes) {
    const [x1, y1, x2, y2] = vp.convertToViewportRectangle([b.x, b.y, b.x + b.w, b.y + b.h]);
    ctx.fillRect(Math.min(x1, x2), Math.min(y1, y2), Math.abs(x2 - x1), Math.abs(y2 - y1));
  }
  const blob = await new Promise<Blob>((res) => canvas.toBlob((b) => res(b!), 'image/jpeg', 0.9));
  return new Uint8Array(await blob.arrayBuffer());
}
