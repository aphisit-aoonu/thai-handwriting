import { loadFont } from '../glyphs/fonts';
import { flattenPage, openPdf, textInBox, writePdf, type PdfBox, type PdfDoc } from '../pdf/pdf';
import { bucketOf, inkColor, runsToBoxes, type TextRun } from '../pdf/colorRuns';
import { composeBox } from '../render/compose';
import { PRESETS } from '../style/presets';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const fileInput = $<HTMLInputElement>('file');
const styleSel = $<HTMLSelectElement>('style');
const inkSel = $<HTMLSelectElement>('ink');
const saveBtn = $<HTMLButtonElement>('save');
const naturalIn = $<HTMLInputElement>('natural');
const pagesEl = $('pages');
const boxesEl = $('boxes');
const hintEl = $('hint');
const colorsEl = $('colors');
let runs: TextRun[] = [];

for (const p of PRESETS) styleSel.add(new Option(p.name, p.id));

interface PageView {
  el: HTMLDivElement;
  overlay: HTMLDivElement;
  /** display px per PDF point */
  scale: number;
  /** PDF user-space origin + page height for coordinate conversion */
  viewBox: number[];
}

let pdfBytes: ArrayBuffer | null = null;
let doc: PdfDoc | null = null;
let pages: PageView[] = [];
let boxes: PdfBox[] = [];
let nextId = 1;
let active = 0;
const previews = new Map<number, HTMLCanvasElement>();

const style = () => PRESETS.find((p) => p.id === styleSel.value) ?? PRESETS[0];
const ink = () => inkSel.value.split(',').map(Number) as [number, number, number];
const inkCss = () => `rgb(${ink().map((v) => Math.round(v * 255)).join(',')})`;

fileInput.addEventListener('change', async () => {
  const f = fileInput.files?.[0];
  if (!f) return;
  pdfBytes = await f.arrayBuffer();
  doc = await openPdf(pdfBytes);
  boxes = [];
  runs = [];
  colorsEl.innerHTML = '<span class="muted">กำลังอ่านสีตัวอักษร…</span>';
  await renderPages();
  showColours();
  refresh();
});

type PdfPage = Awaited<ReturnType<PdfDoc['getPage']>>;
type Viewport = ReturnType<PdfPage['getViewport']>;

/** Find every text piece on the page and the colour it was printed in (read from the rendered pixels). */
async function colourRuns(page: PdfPage, pageIndex: number, ctx: CanvasRenderingContext2D, vp: Viewport) {
  const out: TextRun[] = [];
  const content = await page.getTextContent();
  for (const it of content.items) {
    if (!('str' in it) || !it.str.trim()) continue;
    const [, , , d, e, f] = it.transform as number[];
    const h = Math.abs(d) || it.height;
    const [x1, y1, x2, y2] = vp.convertToViewportRectangle([e, f - h * 0.25, e + it.width, f + h * 0.85]);
    const rx = Math.max(0, Math.floor(Math.min(x1, x2))), ry = Math.max(0, Math.floor(Math.min(y1, y2)));
    const rw = Math.min(ctx.canvas.width - rx, Math.ceil(Math.abs(x2 - x1))), rh = Math.min(ctx.canvas.height - ry, Math.ceil(Math.abs(y2 - y1)));
    if (rw < 1 || rh < 1) continue;
    const rgb = inkColor(ctx.getImageData(rx, ry, rw, rh).data);
    if (rgb) out.push({ page: pageIndex, x: e, y: f, w: it.width, h, rgb });
  }
  return out;
}

function showColours() {
  const counts = new Map<string, { name: string; n: number; rgb: [number, number, number] }>();
  for (const r of runs) {
    const b = bucketOf(r.rgb);
    const c = counts.get(b.id) ?? { name: b.name, n: 0, rgb: r.rgb };
    c.n++;
    counts.set(b.id, c);
  }
  colorsEl.innerHTML = '';
  if (!counts.size) {
    colorsEl.innerHTML = '<span class="muted">ไฟล์นี้ไม่มีข้อความให้เลือก (อาจเป็นไฟล์สแกน) — ลากกรอบแล้วพิมพ์เองได้</span>';
    return;
  }
  for (const [id, c] of [...counts].sort((a, b) => b[1].n - a[1].n)) {
    const btn = document.createElement('button');
    btn.className = 'chip';
    btn.innerHTML = `<i style="background:rgb(${c.rgb.map(Math.round).join(',')})"></i>ตัวสี${c.name} <small>${c.n}</small>`;
    btn.addEventListener('click', () => addBoxesForColour(id, btn));
    colorsEl.append(btn);
  }
}

async function addBoxesForColour(id: string, btn: HTMLButtonElement) {
  if (!doc) return;
  btn.disabled = true;
  const picked = runs.filter((r) => bucketOf(r.rgb).id === id);
  for (const g of runsToBoxes(picked)) {
    const found = await textInBox(doc, g);
    boxes.push({ id: nextId++, ...g, text: found.text, textSize: found.size || 14 });
  }
  refresh();
}

async function renderPages() {
  if (!doc) return;
  pagesEl.innerHTML = '';
  pages = [];
  const avail = Math.min(pagesEl.clientWidth || 800, 1000);
  for (let i = 0; i < doc.numPages; i++) {
    const page = await doc.getPage(i + 1);
    const base = page.getViewport({ scale: 1 });
    const scale = avail / base.width;
    const vp = page.getViewport({ scale: scale * devicePixelRatio });
    const el = document.createElement('div');
    el.className = 'page';
    el.style.width = `${base.width * scale}px`;
    const canvas = document.createElement('canvas');
    canvas.className = 'pdf';
    canvas.width = vp.width;
    canvas.height = vp.height;
    const num = document.createElement('div');
    num.className = 'num';
    num.textContent = `หน้า ${i + 1}`;
    const overlay = document.createElement('div');
    overlay.className = 'overlay';
    el.append(canvas, num, overlay);
    pagesEl.append(el);
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
    await page.render({ canvasContext: ctx, viewport: vp }).promise;
    const pv: PageView = { el, overlay, scale, viewBox: base.viewBox };
    pages.push(pv);
    runs.push(...(await colourRuns(page, i, ctx, vp)));
    enableDrawing(pv, i);
  }
}

/** display px (top-left origin) -> PDF points (bottom-left origin) */
function toPdf(pv: PageView, x: number, y: number) {
  const [x0, , , y1] = pv.viewBox;
  return { x: x0 + x / pv.scale, y: y1 - y / pv.scale };
}

function enableDrawing(pv: PageView, pageIndex: number) {
  let start: { x: number; y: number } | null = null;
  let draft: HTMLDivElement | null = null;
  const local = (e: PointerEvent) => {
    const r = pv.overlay.getBoundingClientRect();
    return { x: Math.max(0, Math.min(r.width, e.clientX - r.left)), y: Math.max(0, Math.min(r.height, e.clientY - r.top)) };
  };
  pv.overlay.addEventListener('pointerdown', (e) => {
    if (e.target !== pv.overlay) return;
    pv.overlay.setPointerCapture(e.pointerId);
    start = local(e);
    draft = document.createElement('div');
    draft.className = 'draft';
    pv.overlay.append(draft);
  });
  pv.overlay.addEventListener('pointermove', (e) => {
    if (!start || !draft) return;
    const p = local(e);
    Object.assign(draft.style, {
      left: `${Math.min(start.x, p.x)}px`, top: `${Math.min(start.y, p.y)}px`,
      width: `${Math.abs(p.x - start.x)}px`, height: `${Math.abs(p.y - start.y)}px`,
    });
  });
  pv.overlay.addEventListener('pointerup', async (e) => {
    if (!start || !draft) return;
    const p = local(e);
    draft.remove();
    const s = start;
    start = draft = null;
    if (Math.abs(p.x - s.x) < 12 || Math.abs(p.y - s.y) < 12) return;
    const a = toPdf(pv, Math.min(s.x, p.x), Math.max(s.y, p.y));
    const b = toPdf(pv, Math.max(s.x, p.x), Math.min(s.y, p.y));
    const geom = { page: pageIndex, x: a.x, y: a.y, w: b.x - a.x, h: b.y - a.y };
    const found = doc ? await textInBox(doc, geom) : { text: '', size: 0 };
    const box: PdfBox = { id: nextId++, ...geom, text: found.text, textSize: found.size || 14 };
    boxes.push(box);
    active = box.id;
    refresh();
  });
}

function refresh() {
  saveBtn.disabled = !boxes.length;
  hintEl.hidden = boxes.length > 0;
  for (const pv of pages) pv.overlay.querySelectorAll('.rect').forEach((n) => n.remove());
  previews.clear();
  boxesEl.innerHTML = '';
  boxes.forEach((box, i) => {
    drawRect(box, i + 1);
    boxesEl.append(boxItem(box, i + 1));
  });
}

async function drawRect(box: PdfBox, n: number) {
  const pv = pages[box.page];
  const [x0, , , y1] = pv.viewBox;
  const r = document.createElement('div');
  r.className = 'rect' + (box.id === active ? ' active' : '');
  const left = (box.x - x0) * pv.scale, top = (y1 - (box.y + box.h)) * pv.scale;
  const w = box.w * pv.scale, h = box.h * pv.scale;
  Object.assign(r.style, { left: `${left}px`, top: `${top}px`, width: `${w}px`, height: `${h}px` });
  const c = document.createElement('canvas');
  c.width = Math.round(w * devicePixelRatio);
  c.height = Math.round(h * devicePixelRatio);
  const tag = document.createElement('div');
  tag.className = 'tag';
  tag.textContent = String(n);
  r.append(c, tag);
  r.addEventListener('pointerdown', () => {
    setActive(box.id);
    boxesEl.children[boxes.indexOf(box)]?.querySelector('textarea')?.focus();
  });
  pv.overlay.append(r);
  previews.set(box.id, c);
  await paintPreview(box, c);
}

async function compose(box: PdfBox) {
  const st = style();
  const src = await loadFont(st.font);
  const maxSize = Math.max(8, box.textSize * 1.15);
  return composeBox(box.text, src, st, { w: box.w, h: box.h }, {
    maxSize, minSize: Math.min(7, maxSize), seed: box.id * 7919, natural: Number(naturalIn.value),
  });
}

async function paintPreview(box: PdfBox, c: HTMLCanvasElement) {
  const out = await compose(box);
  const ctx = c.getContext('2d')!;
  const k = c.width / box.w;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.setTransform(k, 0, 0, k, 0, 0);
  ctx.fillStyle = ctx.strokeStyle = inkCss();
  ctx.lineJoin = 'round';
  for (const run of out.inks) {
    const p = new Path2D(run.d);
    ctx.globalAlpha = run.opacity;
    ctx.fill(p);
    if (run.weight > 0) { ctx.lineWidth = run.weight; ctx.stroke(p); }
  }
  ctx.globalAlpha = 1;
  const warn = document.querySelector<HTMLElement>(`[data-warn="${box.id}"]`);
  if (warn) warn.hidden = !out.overflow;
}

function boxItem(box: PdfBox, n: number) {
  const li = document.createElement('li');
  if (box.id === active) li.className = 'active';
  li.innerHTML = `
    <div class="head"><span>กรอบ ${n} · หน้า ${box.page + 1}</span><button class="link" data-del>ลบ</button></div>
    <textarea placeholder="พิมพ์ข้อความที่จะเขียนในกรอบนี้"></textarea>
    <div class="warn" data-warn="${box.id}" hidden>ข้อความยาวเกินกรอบ — ขยายกรอบหรือตัดข้อความ</div>`;
  const ta = li.querySelector('textarea')!;
  ta.value = box.text;
  let t = 0;
  ta.addEventListener('input', () => {
    box.text = ta.value;
    clearTimeout(t);
    t = window.setTimeout(() => {
      const c = previews.get(box.id);
      if (c) paintPreview(box, c);
    }, 120);
  });
  ta.addEventListener('focus', () => setActive(box.id));
  li.querySelector('[data-del]')!.addEventListener('click', () => {
    boxes = boxes.filter((b) => b !== box);
    refresh();
  });
  return li;
}

function setActive(id: number) {
  active = id;
  boxes.forEach((b, i) => {
    previews.get(b.id)?.parentElement?.classList.toggle('active', b.id === id);
    boxesEl.children[i]?.classList.toggle('active', b.id === id);
  });
}

styleSel.addEventListener('change', refresh);
inkSel.addEventListener('change', refresh);
naturalIn.addEventListener('change', refresh);

saveBtn.addEventListener('click', async () => {
  if (!pdfBytes) return;
  saveBtn.disabled = true;
  saveBtn.textContent = 'กำลังบันทึก…';
  try {
    const inks = [];
    for (const box of boxes) inks.push({ box, inks: (await compose(box)).inks });
    const flat = new Map<number, Uint8Array>();
    for (const p of new Set(boxes.map((b) => b.page))) {
      saveBtn.textContent = `กำลังเตรียมหน้า ${p + 1}…`;
      flat.set(p, await flattenPage(doc!, p, boxes.filter((b) => b.page === p)));
    }
    const out = await writePdf(pdfBytes, inks, ink(), flat);
    const name = (fileInput.files?.[0]?.name ?? 'document.pdf').replace(/\.pdf$/i, '') + '-handwriting.pdf';
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([out as unknown as BlobPart], { type: 'application/pdf' }));
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
  } finally {
    saveBtn.disabled = false;
    saveBtn.textContent = 'บันทึก PDF';
  }
});
