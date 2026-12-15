import { saveSamples, type Samples } from './store';
import type { Guide, Stroke } from './strokes';

/** Guide lines as fractions of the pad height; strokes are stored in the same 0..1 units. */
export const GUIDE: Guide & { ascender: number; descender: number } = { ascender: 0.14, xLine: 0.38, baseline: 0.7, descender: 0.9 };
export const STARTERS = ['ก', 'ด', 'บ', 'ม', 'อ', 'ร', 'น', 'ส', 'ป', 'า'];

export function mountPad(root: HTMLElement, samples: Samples, onChange: () => void) {
  const chipsEl = root.querySelector<HTMLDivElement>('[data-chips]')!;
  const canvas = root.querySelector<HTMLCanvasElement>('[data-pad]')!;
  const thumbsEl = root.querySelector<HTMLDivElement>('[data-thumbs]')!;
  const labelEl = root.querySelector<HTMLElement>('[data-label]')!;
  const addIn = root.querySelector<HTMLInputElement>('[data-add]')!;
  const ctx = canvas.getContext('2d')!;
  let current = STARTERS.find((c) => !samples[c]?.length) ?? STARTERS[0];
  let strokes: Stroke[] = [];
  let live: Stroke | null = null;
  let penSeen = false;

  const size = () => canvas.getBoundingClientRect().width;

  function fit() {
    const w = size();
    canvas.width = Math.round(w * devicePixelRatio);
    canvas.height = Math.round(w * devicePixelRatio);
    draw();
  }

  function guides(c: CanvasRenderingContext2D, W: number) {
    c.clearRect(0, 0, W, W);
    c.fillStyle = '#fff';
    c.fillRect(0, 0, W, W);
    const line = (f: number, color: string, dash: number[] = []) => {
      c.strokeStyle = color; c.setLineDash(dash); c.lineWidth = Math.max(1, W / 400);
      c.beginPath(); c.moveTo(0, f * W); c.lineTo(W, f * W); c.stroke();
    };
    line(GUIDE.ascender, '#e4e7ec', [6, 6]);
    line(GUIDE.xLine, '#b9c3d6', [8, 6]);
    line(GUIDE.baseline, '#7f8fb0');
    line(GUIDE.descender, '#e4e7ec', [6, 6]);
    c.setLineDash([]);
  }

  function ink(c: CanvasRenderingContext2D, W: number, list: Stroke[]) {
    c.strokeStyle = '#1a3fb0'; c.lineCap = 'round'; c.lineJoin = 'round';
    for (const s of list) {
      for (let i = 1; i < s.length; i++) {
        c.lineWidth = W * 0.012 * (0.6 + 0.8 * (s[i][2] || 0.5));
        c.beginPath(); c.moveTo(s[i - 1][0] * W, s[i - 1][1] * W); c.lineTo(s[i][0] * W, s[i][1] * W); c.stroke();
      }
      if (s.length === 1) { c.beginPath(); c.arc(s[0][0] * W, s[0][1] * W, W * 0.006, 0, 7); c.fillStyle = '#1a3fb0'; c.fill(); }
    }
  }

  function draw() {
    const W = canvas.width;
    guides(ctx, W);
    // faint model letter to trace over loosely
    ctx.fillStyle = 'rgba(26,63,176,.07)';
    ctx.font = `${W * 0.42}px Itim, sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText(current, W / 2, GUIDE.baseline * W);
    ink(ctx, W, live ? [...strokes, live] : strokes);
  }

  function renderChips() {
    const extra = Object.keys(samples).filter((c) => !STARTERS.includes(c));
    chipsEl.innerHTML = '';
    for (const c of [...STARTERS, ...extra]) {
      const n = samples[c]?.length ?? 0;
      const b = document.createElement('button');
      b.className = 'chip' + (c === current ? ' on' : '') + (n ? ' done' : '');
      b.innerHTML = `<b>${c}</b>${n ? `<small>×${n}</small>` : ''}`;
      b.addEventListener('click', () => select(c));
      chipsEl.append(b);
    }
    const done = STARTERS.filter((c) => samples[c]?.length).length;
    labelEl.textContent = `เขียน "${current}" · เขียนแล้ว ${done}/${STARTERS.length} ตัวหลัก`;
  }

  function renderThumbs() {
    thumbsEl.innerHTML = '';
    (samples[current] ?? []).forEach((s, i) => {
      const t = document.createElement('div');
      t.className = 'thumb';
      const c = document.createElement('canvas');
      c.width = c.height = 96;
      const x = c.getContext('2d')!;
      guides(x, 96);
      ink(x, 96, s);
      const del = document.createElement('button');
      del.textContent = '×';
      del.title = 'ลบแบบนี้';
      del.addEventListener('click', async () => {
        samples[current].splice(i, 1);
        if (!samples[current].length) delete samples[current];
        await persist();
      });
      t.append(c, del);
      thumbsEl.append(t);
    });
  }

  function select(c: string) {
    current = c;
    strokes = [];
    renderChips();
    renderThumbs();
    draw();
  }

  async function persist() {
    await saveSamples(samples);
    renderChips();
    renderThumbs();
    onChange();
  }

  const pos = (e: PointerEvent): [number, number, number] => {
    const r = canvas.getBoundingClientRect();
    return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height, e.pointerType === 'mouse' ? 0.5 : e.pressure || 0.5];
  };
  canvas.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'pen') penSeen = true;
    if (penSeen && e.pointerType === 'touch') return; // palm resting on the screen
    try { canvas.setPointerCapture(e.pointerId); } catch { /* synthetic or already released pointer */ }
    live = [pos(e)];
    draw();
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!live) return;
    const evs = e.getCoalescedEvents?.() ?? [e];
    for (const ev of evs.length ? evs : [e]) live.push(pos(ev));
    draw();
  });
  const end = () => {
    if (live) strokes.push(live);
    live = null;
    draw();
  };
  canvas.addEventListener('pointerup', end);
  canvas.addEventListener('pointercancel', end);

  root.querySelector('[data-undo]')!.addEventListener('click', () => { strokes.pop(); draw(); });
  root.querySelector('[data-clear]')!.addEventListener('click', () => { strokes = []; draw(); });
  root.querySelector('[data-keep]')!.addEventListener('click', async () => {
    if (!strokes.length) return;
    (samples[current] ??= []).push(strokes);
    strokes = [];
    const next = STARTERS.find((c) => !samples[c]?.length);
    await persist();
    if (next && next !== current) select(next); else draw();
  });
  addIn.addEventListener('change', () => {
    const c = [...addIn.value.trim()][0];
    addIn.value = '';
    if (c) select(c);
  });

  new ResizeObserver(fit).observe(canvas);
  renderChips();
  renderThumbs();
  return { select };
}
