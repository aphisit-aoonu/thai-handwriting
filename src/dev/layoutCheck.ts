import itimThai from '@fontsource/itim/files/itim-thai-400-normal.woff?url';
import itimLatin from '@fontsource/itim/files/itim-latin-400-normal.woff?url';
import srirachaThai from '@fontsource/sriracha/files/sriracha-thai-400-normal.woff?url';
import srirachaLatin from '@fontsource/sriracha/files/sriracha-latin-400-normal.woff?url';
import { FontSource } from '../glyphs/source';
import { drawClusters } from '../render/canvas';
import { layoutText } from '../thai/layout';

const WORDS =
  'ที่ ปุ๊กกี้ น้ำ ฤๅษี ปั้น ฟื้น ญาติ ฐาน กั๊ก ปี่ ฝั่ง ฎีกา ปฏิบัติ กุ้ง ฟุ้ง เป็น ก็ ศักดิ์ สิทธิ์ ญุ ฐู ฎุ ปั๋ว ฟ้า ทำ ป่ำ';

async function load(urls: string[]) {
  const bufs = await Promise.all(urls.map((u) => fetch(u).then((r) => r.arrayBuffer())));
  return FontSource.fromBuffers(bufs);
}

async function main() {
  const fonts: Array<[string, FontSource]> = [
    ['Itim', await load([itimThai, itimLatin])],
    ['Sriracha', await load([srirachaThai, srirachaLatin])],
  ];
  const root = document.getElementById('app')!;
  for (const [name, src] of fonts) {
    const h = document.createElement('h3');
    h.textContent = name;
    root.append(h);
    const canvas = document.createElement('canvas');
    const W = 1200, size = 56, lineH = size * 1.9;
    const words = WORDS.split(' ');
    const rows: string[][] = [[]];
    for (const w of words) {
      if (rows[rows.length - 1].length >= 7) rows.push([]);
      rows[rows.length - 1].push(w);
    }
    canvas.width = W;
    canvas.height = rows.length * lineH + 30;
    root.append(canvas);
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, W, canvas.height);
    rows.forEach((row, i) => {
      const y = 20 + size * 1.2 + i * lineH;
      ctx.strokeStyle = '#e3e8f0';
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke();
      drawClusters(ctx, layoutText(row.join('  '), src), src.unitsPerEm, 20, y, size, '#1a3fb0');
    });
  }
}

main();
