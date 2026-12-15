import '@fontsource/sriracha/thai-400.css';
import '@fontsource/sriracha/latin-400.css';
import { loadFont } from '../glyphs/fonts';
import type { GlyphSource } from '../glyphs/source';
import { toPx, UserSource } from '../glyphs/user';
import { GUIDE, mountPad } from '../hand/pad';
import { loadSamples, type Samples } from '../hand/store';
import { measureSlant } from '../hand/strokes';
import type { HandStyle } from '../style/presets';
import { flattenPage, openPdf, textInBox, writePdf, type PdfBox, type PdfDoc } from '../pdf/pdf';
import { bucketOf, inkColor, runsToBoxes, type TextRun } from '../pdf/colorRuns';
import { composeBox } from '../render/compose';
import { PRESETS } from '../style/presets';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const fileInput = $<HTMLInputElement>('file');
const styleSel = $<HTMLSelectElement>('style');
const inkSel = $<HTMLSelectElement>('ink');
const saveBtn = $<HTMLButtonElement>('save');
const saveLabel = $('saveLabel');
const naturalIn = $<HTMLInputElement>('natural');
const pagesEl = $('pages');
let runs: TextRun[] = [];

const MINE = 'mine';
let samples: Samples = await loadSamples();
let mine: { src: GlyphSource; st: HandStyle } | null = null;
styleSel.add(new Option('✍️ ลายมือของฉัน', MINE));
for (const p of PRESETS) styleSel.add(new Option(p.name, p.id));
styleSel.value = Object.keys(samples).length ? MINE : PRESETS[0].id;

const padView = $('padView');
let pad: ReturnType<typeof mountPad> | null = null;
const PREVIEW_TEXT = 'ลายมือของฉัน ทดสอบ กดบมอรนสปา 123';

function openPad() {
  padView.hidden = false;
  pad ??= mountPad(padView, samples, async () => {
    mine = null;
    await drawPadPreview();
    refresh();
  });
  drawPadPreview();
}

async function drawPadPreview() {
  const c = padView.querySelector<HTMLCanvasElement>('[data-preview]')!;
  const r = c.getBoundingClientRect();
  c.width = Math.round(r.width * devicePixelRatio);
  c.height = Math.round(r.height * devicePixelRatio);
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, c.width, c.height);
  if (!Object.keys(samples).length) return;
  mine = null;
  const { src, st } = await source(MINE);
  const out = composeBox(PREVIEW_TEXT, src, st, { w: r.width, h: r.height }, { maxSize: 34, minSize: 10, seed: 7, natural: Number(naturalIn.value) });
  ctx.scale(devicePixelRatio, devicePixelRatio);
  ctx.fillStyle = inkCss();
  for (const run of out.inks) { ctx.globalAlpha = run.opacity; ctx.fill(new Path2D(run.d)); }
}

padView.querySelector('[data-close]')!.addEventListener('click', () => {
  padView.hidden = true;
  if (Object.keys(samples).length) styleSel.value = MINE;
  mine = null;
  buildCards();
  refresh();
});

const cardsEl = $('styleCards');
const dotsEl = $('inkDots');
const CARD_TEXT = 'สวัสดีค่ะ Hello 123';

async function paintSample(c: HTMLCanvasElement, id: string) {
  const r = c.getBoundingClientRect();
  c.width = Math.round(r.width * devicePixelRatio);
  c.height = Math.round(r.height * devicePixelRatio);
  const ctx = c.getContext('2d')!;
  const { src, st } = await source(id);
  const out = composeBox(CARD_TEXT, src, st, { w: r.width, h: r.height }, { maxSize: 22, minSize: 10, seed: 11, natural: Number(naturalIn.value) });
  ctx.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0);
  ctx.fillStyle = inkCss();
  for (const run of out.inks) { ctx.globalAlpha = run.opacity; ctx.fill(new Path2D(run.d)); }
}

function buildCards() {
  cardsEl.innerHTML = '';
  const hasMine = Object.keys(samples).length > 0;
  const list = [{ id: MINE, name: 'ลายมือของฉัน' }, ...PRESETS];
  for (const s of list) {
    const card = document.createElement('button');
    card.className = 'card' + (s.id === styleSel.value ? ' on' : '');
    card.dataset.id = s.id;
    const c = document.createElement('canvas');
    const name = document.createElement('span');
    name.className = 'card-name';
    name.textContent = s.name;
    card.append(c, name);
    if (s.id === MINE) {
      card.classList.add('mine');
      if (!hasMine) {
        c.remove();
        const t = document.createElement('span');
        t.className = 'card-write';
        t.textContent = '+ เขียนเอง';
        card.prepend(t);
      } else {
        const re = document.createElement('span');
        re.className = 'card-edit';
        re.textContent = 'เขียนเพิ่ม';
        re.addEventListener('click', (e) => { e.stopPropagation(); openPad(); });
        card.append(re);
      }
    }
    card.addEventListener('click', () => {
      if (s.id === MINE && !hasMine) return openPad();
      styleSel.value = s.id;
      for (const x of Array.from(cardsEl.children)) x.classList.toggle('on', (x as HTMLElement).dataset.id === s.id);
      refresh();
    });
    cardsEl.append(card);
  }
  requestAnimationFrame(() => {
    for (const card of Array.from(cardsEl.querySelectorAll<HTMLElement>('.card'))) {
      const c = card.querySelector('canvas');
      if (c) paintSample(c, card.dataset.id!);
    }
  });
}

function buildDots() {
  dotsEl.innerHTML = '';
  for (const o of Array.from(inkSel.options)) {
    const d = document.createElement('button');
    d.className = 'dot' + (o.value === inkSel.value ? ' on' : '');
    d.title = o.text;
    d.style.setProperty('--c', `rgb(${o.value.split(',').map((v) => Math.round(Number(v) * 255)).join(',')})`);
    d.innerHTML = `<i></i>${o.text}`;
    d.addEventListener('click', () => {
      inkSel.value = o.value;
      buildDots();
      buildCards();
      refresh();
    });
    dotsEl.append(d);
  }
}

interface PageView {
  el: HTMLDivElement;
  overlay: HTMLDivElement;
  /** display px per PDF point */
  scale: number;
  /** PDF user-space origin + page height for coordinate conversion */
  viewBox: number[];
  baseW: number;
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

type Mode = 'start' | 'preview';
function setMode(m: Mode) {
  document.body.classList.remove('mode-start', 'mode-preview');
  document.body.classList.add(`mode-${m}`);
  closeEditor();
  if (m !== 'start') buildCards();
  relayout();
}
buildDots();

let fileName = 'document.pdf';

async function loadFile(f: File) {
  fileName = f.name;
  pdfBytes = await f.arrayBuffer();
  doc = await openPdf(pdfBytes);
  boxes = [];
  runs = [];
  boxColour.clear();
  setMode('preview');
  pagesEl.innerHTML = '<div class="loading">กำลังแปลงเป็นลายมือ…</div>';
  await renderPages();
  showColours();
  for (const c of colourList) if (!isQuestionColour(c.id)) await addBoxesForColour(c.id);
  markSaved();
  clearHistory();
  refresh();
  setTool(colourList.length ? 'select' : 'add');
}

fileInput.addEventListener('change', async () => {
  const f = fileInput.files?.[0];
  fileInput.value = '';
  if (f) await loadFile(f);
});

addEventListener('dragover', (e) => e.preventDefault());
addEventListener('drop', async (e) => {
  e.preventDefault();
  const f = Array.from(e.dataTransfer?.files ?? []).find((x) => x.type === 'application/pdf' || /\.pdf$/i.test(x.name));
  if (f) await loadFile(f);
});

type Snap = { boxes: PdfBox[]; colour: [number, string][] };
const snap = (): Snap => ({ boxes: boxes.map((b) => ({ ...b })), colour: [...boxColour] });
const snapKey = (s: Snap) => JSON.stringify(s);
let dirty = false;
let saved: Snap = { boxes: [], colour: [] };
let past: Snap[] = [];
let future: Snap[] = [];
const undoBtn = $<HTMLButtonElement>('undoEdits');
const redoBtn = $<HTMLButtonElement>('redoEdits');

function setDirty(d: boolean) {
  dirty = d;
  document.body.classList.toggle('dirty', d);
  saveBtn.disabled = !boxes.length || d;
  saveBtn.title = d ? 'กดบันทึกก่อน แล้วค่อยดาวน์โหลด' : '';
  undoBtn.disabled = !past.length;
  redoBtn.disabled = !future.length;
}
function markSaved() {
  saved = snap();
  setDirty(false);
}
function clearHistory() {
  past = [];
  future = [];
  setDirty(dirty);
}
/** Call right before a change so it can be undone. */
function remember() {
  past.push(snap());
  if (past.length > 100) past.shift();
  future = [];
  setDirty(true);
}
function restore(s: Snap) {
  closeEditor();
  boxes = s.boxes.map((b) => ({ ...b }));
  boxColour.clear();
  for (const [k, v] of s.colour) boxColour.set(k, v);
  setDirty(snapKey(s) !== snapKey(saved));
  refresh();
}
function undo() {
  const s = past.pop();
  if (!s) return;
  future.push(snap());
  restore(s);
}
function redo() {
  const s = future.pop();
  if (!s) return;
  past.push(snap());
  restore(s);
}
$('saveEdits').addEventListener('click', () => { closeEditor(); markSaved(); });
undoBtn.addEventListener('click', undo);
redoBtn.addEventListener('click', redo);
addEventListener('keydown', (e) => {
  if (!(e.ctrlKey || e.metaKey) || (e.target as HTMLElement).tagName === 'TEXTAREA') return;
  const k = e.key.toLowerCase();
  if (k === 'z' && !e.shiftKey) { e.preventDefault(); undo(); }
  else if (k === 'y' || (k === 'z' && e.shiftKey)) { e.preventDefault(); redo(); }
});

let resizeT = 0;
addEventListener('resize', () => { clearTimeout(resizeT); resizeT = window.setTimeout(relayout, 150); });

/** Fit pages to the column width; box overlays are redrawn from PDF coordinates. */
function relayout() {
  if (!pages.length) return;
  const avail = Math.min(pagesEl.clientWidth || 800, 1000);
  for (const pv of pages) {
    pv.scale = avail / pv.baseW;
    pv.el.style.width = `${pv.baseW * pv.scale}px`;
  }
  refresh();
}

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

const convertEl = $('convertChips');
const boxColour = new Map<number, string>();
let colourList: { id: string; name: string; n: number; rgb: [number, number, number] }[] = [];
const isQuestionColour = (id: string) => id === 'black' || id === 'gray';

type Preset = 'answers' | 'all' | 'manual';
const answerColours = () => colourList.filter((c) => !isQuestionColour(c.id)).map((c) => c.id);
const colourOn = (id: string) => boxes.some((b) => boxColour.get(b.id) === id);

function showColours() {
  const counts = new Map<string, (typeof colourList)[number]>();
  for (const r of runs) {
    const b = bucketOf(r.rgb);
    const c = counts.get(b.id) ?? { id: b.id, name: b.name, n: 0, rgb: r.rgb };
    c.n++;
    counts.set(b.id, c);
  }
  colourList = [...counts.values()].sort((a, b) => b.n - a.n);
  const noAnswers = !answerColours().length;
  convertEl.innerHTML = `
    <div class="seg conv-seg">
      <button data-preset="answers"${noAnswers ? ' disabled' : ''}>เฉพาะคำตอบ (ตัวสี)</button>
      <button data-preset="all"${colourList.length ? '' : ' disabled'}>ทั้งหน้า</button>
      <button data-preset="manual">เลือกเองบนกระดาษ</button>
    </div>
    ${noAnswers && colourList.length ? '<p class="conv-note">ไฟล์นี้คำตอบเป็นตัวดำเหมือนโจทย์ แยกให้อัตโนมัติไม่ได้ — กด "เลือกเองบนกระดาษ" แล้วลากตรงคำตอบ</p>' : ''}
    <div class="conv-colours"></div>`;
  const list = convertEl.querySelector('.conv-colours')!;
  for (const c of colourList) {
    const l = document.createElement('label');
    l.className = 'cbox';
    l.innerHTML = `<input type="checkbox" data-colour="${c.id}" /><i style="background:rgb(${c.rgb.map(Math.round).join(',')})"></i>ตัวสี${c.name}`;
    l.querySelector('input')!.addEventListener('change', (e) => toggleColour(c.id, (e.target as HTMLInputElement).checked));
    list.append(l);
  }
  for (const b of Array.from(convertEl.querySelectorAll<HTMLButtonElement>('[data-preset]'))) {
    b.addEventListener('click', () => applyPreset(b.dataset.preset as Preset));
  }
}

function syncColourChips() {
  for (const cb of Array.from(convertEl.querySelectorAll<HTMLInputElement>('input[data-colour]'))) cb.checked = colourOn(cb.dataset.colour!);
  const on = colourList.filter((c) => colourOn(c.id)).map((c) => c.id).sort().join();
  const preset: Preset | '' = !on ? 'manual' : on === [...answerColours()].sort().join() ? 'answers' : on === colourList.map((c) => c.id).sort().join() ? 'all' : '';
  for (const b of Array.from(convertEl.querySelectorAll<HTMLElement>('[data-preset]'))) b.classList.toggle('on', b.dataset.preset === preset);
}

async function setColours(want: string[]) {
  if (busy) return;
  busy = true;
  try {
    const before = snap();
    const wasDirty = dirty;
    boxes = boxes.filter((b) => !boxColour.has(b.id) || want.includes(boxColour.get(b.id)!));
    past.push(before);
    future = [];
    for (const id of want) if (!colourOn(id)) await addBoxesForColour(id);
    if (!wasDirty) markSaved(); else setDirty(true);
    refresh();
  } finally { busy = false; }
}

async function applyPreset(p: Preset) {
  if (p === 'answers') await setColours(answerColours());
  else if (p === 'all') await setColours(colourList.map((c) => c.id));
  else {
    await setColours([]);
    setTool('add');
  }
}

async function addBoxesForColour(id: string) {
  if (!doc) return;
  const picked = runs.filter((r) => bucketOf(r.rgb).id === id);
  for (const g of runsToBoxes(picked)) {
    const found = await textInBox(doc, g);
    const box = { id: nextId++, ...g, text: found.text, textSize: found.size || 14 };
    boxColour.set(box.id, id);
    boxes.push(box);
  }
}

let busy = false;
async function toggleColour(id: string, on: boolean) {
  const want = colourList.filter((c) => (c.id === id ? on : colourOn(c.id))).map((c) => c.id);
  await setColours(want);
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
    const pv: PageView = { el, overlay, scale, viewBox: base.viewBox, baseW: base.width };
    pages.push(pv);
    const found = await colourRuns(page, i, ctx, vp);
    runs.push(...found);
    if (!found.length) {
      const note = document.createElement('div');
      note.className = 'page-note';
      note.textContent = 'หน้านี้ไม่มีตัวหนังสือให้แปลง (เป็นไฟล์ที่แปลงแล้ว หรือไฟล์สแกน) — กด "แก้ไข" แล้วลากกรอบ พิมพ์ข้อความเอง';
      el.append(note);
    }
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
    closeEditor();
    if (tool !== 'add') return;
    try { pv.overlay.setPointerCapture(e.pointerId); } catch { /* synthetic or already released pointer */ }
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
    remember();
    boxes.push(box);
    active = box.id;
    refresh();
    setTool('select');
    openEditor(box);
  });
}

function refresh() {
  saveBtn.disabled = !boxes.length || dirty;
  syncColourChips();
  for (const pv of pages) pv.overlay.querySelectorAll('.rect').forEach((n) => n.remove());
  previews.clear();
  boxes.forEach(drawRect);
  const open = boxes.find((b) => b.id === editing);
  if (open) placeEditor(open); else closeEditor();
}

async function drawRect(box: PdfBox) {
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
  r.append(c);
  r.addEventListener('pointerdown', (e) => {
    e.stopPropagation();
    openEditor(box);
  });
  pv.overlay.append(r);
  previews.set(box.id, c);
  await paintPreview(box, c);
}

async function source(id = styleSel.value): Promise<{ src: GlyphSource; st: HandStyle }> {
  if (id !== MINE) {
    const st = PRESETS.find((p) => p.id === id) ?? PRESETS[0];
    return { src: await loadFont(st.font), st };
  }
  if (!mine) {
    const all = Object.values(samples).flat().map(toPx);
    mine = {
      src: new UserSource(await loadFont('itim'), samples, GUIDE),
      st: { ...PRESETS[0], id: MINE, name: 'ลายมือของฉัน', slant: measureSlant(all), wobble: 2, bounce: 0.02, sizeJitter: 0.04 },
    };
  }
  return mine;
}

async function compose(box: PdfBox) {
  const { src, st } = await source();
  const maxSize = Math.max(6, box.textSize * Number(sizeIn.value));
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
  if (out.overflow) overflowIds.add(box.id); else overflowIds.delete(box.id);
  showFitNote();
}

const editor = $('boxEditor');
const editorText = editor.querySelector('textarea')!;
const editorWarn = editor.querySelector<HTMLElement>('.warn')!;
let editing = 0;
let typedThisOpen = false;

function setActive(id: number) {
  active = id;
  for (const b of boxes) previews.get(b.id)?.parentElement?.classList.toggle('active', b.id === id);
}

function placeEditor(box: PdfBox) {
  const pv = pages[box.page];
  const [x0, , , y1] = pv.viewBox;
  const left = (box.x - x0) * pv.scale;
  const bottom = (y1 - box.y) * pv.scale;
  const top = (y1 - (box.y + box.h)) * pv.scale;
  pv.overlay.append(editor);
  editor.hidden = false;
  Object.assign(editor.style, {
    left: `${left}px`, top: `${top}px`,
    width: `${Math.max(120, box.w * pv.scale)}px`, height: `${Math.max(36, bottom - top)}px`,
  });
  editorText.style.fontSize = `${Math.max(12, box.textSize * pv.scale)}px`;
  editor.classList.toggle('tools-below', top < 48);
  editorWarn.dataset.warn = String(box.id);
  editorWarn.hidden = !overflowIds.has(box.id);
}

function openEditor(box: PdfBox) {
  if (!document.body.classList.contains('mode-preview')) return;
  editing = box.id;
  typedThisOpen = false;
  setActive(box.id);
  editorText.value = box.text;
  placeEditor(box);
  editorText.focus();
}

function closeEditor() {
  editing = 0;
  editor.hidden = true;
  setActive(0);
}

type Tool = 'select' | 'add';
let tool: Tool = 'select';
const editHint = $('editHint');
function setTool(t: Tool) {
  tool = t;
  document.body.classList.toggle('tool-add', t === 'add');
  $('toolAdd').classList.toggle('on', t === 'add');
  editHint.textContent = t === 'add' ? 'ลากบนกระดาษตรงที่อยากเขียน' : 'กดที่ข้อความบนกระดาษเพื่อแก้ไข';
  if (t === 'add') closeEditor();
}
$('toolAdd').addEventListener('click', () => setTool(tool === 'add' ? 'select' : 'add'));

let editT = 0;
editorText.addEventListener('input', () => {
  const box = boxes.find((b) => b.id === editing);
  if (!box) return;
  if (!typedThisOpen) {
    remember();
    typedThisOpen = true;
  }
  box.text = editorText.value;
  clearTimeout(editT);
  editT = window.setTimeout(() => {
    const c = previews.get(box.id);
    if (c) paintPreview(box, c);
  }, 120);
});
editor.addEventListener('pointerdown', (e) => e.stopPropagation());
editor.querySelector('[data-done]')!.addEventListener('click', closeEditor);
editor.querySelector('[data-del]')!.addEventListener('click', () => {
  remember();
  boxes = boxes.filter((b) => b.id !== editing);
  closeEditor();
  refresh();
});

styleSel.addEventListener('change', refresh);
inkSel.addEventListener('change', refresh);
naturalIn.addEventListener('change', () => { buildCards(); refresh(); });

const sizeIn = $<HTMLInputElement>('size');
const sizeVal = $('sizeVal');
const fitNote = $('fitNote');
const overflowIds = new Set<number>();
function showFitNote() {
  const live = boxes.filter((b) => overflowIds.has(b.id)).length;
  fitNote.hidden = !live;
  fitNote.textContent = `${live} กรอบข้อความยาวเกินกรอบ — ลดขนาด หรือกด "แก้ไข" เพื่อขยายกรอบ/ตัดข้อความ`;
}
let sizeT = 0;
sizeIn.addEventListener('input', () => {
  sizeVal.textContent = `${Math.round(Number(sizeIn.value) * 100)}%`;
  clearTimeout(sizeT);
  sizeT = window.setTimeout(refresh, 60);
});

saveBtn.addEventListener('click', async () => {
  if (!pdfBytes) return;
  saveBtn.disabled = true;
  saveLabel.textContent = 'กำลังบันทึก…';
  try {
    const inks = [];
    for (const box of boxes) inks.push({ box, inks: (await compose(box)).inks });
    const flat = new Map<number, Uint8Array>();
    for (const p of new Set(boxes.map((b) => b.page))) {
      saveLabel.textContent = `กำลังเตรียมหน้า ${p + 1}…`;
      flat.set(p, await flattenPage(doc!, p, boxes.filter((b) => b.page === p)));
    }
    const out = await writePdf(pdfBytes, inks, ink(), flat);
    const name = fileName.replace(/\.pdf$/i, '') + '-handwriting.pdf';
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([out as unknown as BlobPart], { type: 'application/pdf' }));
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
  } finally {
    saveBtn.disabled = false;
    saveLabel.textContent = 'ดาวน์โหลด PDF';
  }
});
