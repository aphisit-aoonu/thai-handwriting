// Builds a 3-page Thai worksheet-style PDF for manual testing: node scripts/make-test-pdf.mjs out.pdf [pages]
import fontkit from '@pdf-lib/fontkit';
import { readFileSync, writeFileSync } from 'node:fs';
import { PDFDocument, rgb } from 'pdf-lib';

const out = process.argv[2] ?? 'test.pdf';
const pageCount = Number(process.argv[3] ?? 3);
// "color": answers 1 and 3 red, 2 blue, 4 black (for the pick-by-colour feature)
const colorMode = process.argv[4] === 'color';
const doc = await PDFDocument.create();
doc.registerFontkit(fontkit);
const font = await doc.embedFont(readFileSync('C:/Windows/Fonts/tahoma.ttf'), { subset: true });

const Q = [
  ['1. ประเทศไทยมีกี่จังหวัด', 'ประเทศไทยมี 77 จังหวัด'],
  ['2. น้ำแข็งละลายที่อุณหภูมิเท่าไร', 'น้ำแข็งละลายที่ศูนย์องศาเซลเซียส'],
  ['3. จงอธิบายประโยชน์ของต้นไม้', 'ต้นไม้ให้ร่มเงา ช่วยดูดซับก๊าซคาร์บอนไดออกไซด์ และเป็นที่อยู่ของสัตว์หลายชนิด'],
  ['4. ปู่ย่าตายายชอบทำอะไรในวันหยุด', 'ปู่ชอบปลูกผัก ย่าชอบทำขนมไทย ส่วนตายายชอบฟังเพลงลูกทุ่ง'],
];

for (let p = 0; p < pageCount; p++) {
  const page = doc.addPage([595, 842]);
  page.drawText(`ใบงานวิชาภาษาไทย  หน้า ${p + 1}`, { x: 50, y: 790, size: 18, font });
  page.drawRectangle({ x: 400, y: 690, width: 140, height: 90, color: rgb(0.85, 0.9, 1), borderColor: rgb(0.3, 0.4, 0.8), borderWidth: 1 });
  page.drawCircle({ x: 470, y: 735, size: 28, color: rgb(1, 0.8, 0.3) });
  page.drawText('รูปประกอบ', { x: 440, y: 698, size: 11, font });
  let y = 650;
  for (const [q, a] of Q) {
    page.drawText(q, { x: 50, y, size: 14, font });
    y -= 26;
    const qi = Q.findIndex((x) => x[0] === q);
    const color = colorMode ? [rgb(0.85, 0.1, 0.12), rgb(0.1, 0.3, 0.8), rgb(0.85, 0.1, 0.12), rgb(0, 0, 0)][qi] : rgb(0, 0, 0);
    page.drawText(a, { x: 70, y, size: 14, font, maxWidth: 450, lineHeight: 20, color });
    y -= a.length > 45 ? 50 : 30;
    page.drawLine({ start: { x: 50, y: y + 12 }, end: { x: 545, y: y + 12 }, thickness: 0.5, color: rgb(0.7, 0.7, 0.7) });
    y -= 20;
  }
}
writeFileSync(out, await doc.save());
console.log('wrote', out);
