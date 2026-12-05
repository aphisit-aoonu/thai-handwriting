import type { PlacedCluster } from '../thai/layout';

/** Draw laid-out clusters at (x, baseline) with the given font size in px. */
export function drawClusters(
  ctx: CanvasRenderingContext2D,
  clusters: PlacedCluster[],
  unitsPerEm: number,
  x: number,
  baseline: number,
  sizePx: number,
  color: string,
) {
  const s = sizePx / unitsPerEm;
  ctx.save();
  ctx.fillStyle = color;
  for (const pc of clusters) {
    for (const g of pc.glyphs) {
      ctx.beginPath();
      const ox = x + g.x * s;
      const oy = baseline - g.y * s;
      for (const c of g.shape.path.commands) {
        if (c.type === 'M') ctx.moveTo(ox + c.x * s, oy - c.y * s);
        else if (c.type === 'L') ctx.lineTo(ox + c.x * s, oy - c.y * s);
        else if (c.type === 'Q') ctx.quadraticCurveTo(ox + c.x1 * s, oy - c.y1 * s, ox + c.x * s, oy - c.y * s);
        else if (c.type === 'C')
          ctx.bezierCurveTo(ox + c.x1 * s, oy - c.y1 * s, ox + c.x2 * s, oy - c.y2 * s, ox + c.x * s, oy - c.y * s);
        else if (c.type === 'Z') ctx.closePath();
      }
      ctx.fill();
    }
  }
  ctx.restore();
}
