import * as pdfjs from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

const params = new URLSearchParams(location.search);
const file = params.get('f') ?? '/.out/showcase.pdf';
const pageNo = Number(params.get('p') ?? 1);

const doc = await pdfjs.getDocument(file).promise;
const page = await doc.getPage(pageNo);
const vp = page.getViewport({ scale: 2 });
const c = document.createElement('canvas');
c.width = vp.width;
c.height = vp.height;
c.style.width = `${vp.width / 2}px`;
document.body.append(c);
await page.render({ canvasContext: c.getContext('2d')!, viewport: vp }).promise;
document.title = 'rendered';
