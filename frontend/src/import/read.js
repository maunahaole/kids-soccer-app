// Turns whatever a coach has (PDF, Excel, Word, text, photo) into text, or pictures when it holds no text.
// Everything happens in the browser. The file is never uploaded.

import { TooMuch, checkFile, checkPages } from './limits';

export const ACCEPT = '.pdf,.xlsx,.docx,.csv,.tsv,.txt,.md,.html,.htm,image/*';
const SIDE = 1600; // the longest side of a picture, in pixels: enough to read small print
const PAGES = 10; // scanned pages to look at

/** { name, text, pictures } for one file. Pictures are JPEGs in base64, as Ollama wants them. */
export async function readFile(file) {
  const kind = file.name.toLowerCase().match(/\.(\w+)$/)?.[1] ?? '';
  checkFile(file);
  try {
    if (kind === 'pdf' || file.type === 'application/pdf') return { name: file.name, ...(await readPdf(file)) };
    if (kind === 'xlsx') return { name: file.name, text: await readExcel(file), pictures: [] };
    if (kind === 'docx') return { name: file.name, text: await readWord(file), pictures: [] };
    if (file.type.startsWith('image/') || ['heic', 'heif'].includes(kind)) return { name: file.name, text: '', pictures: [await readPicture(file)] };
    if (['html', 'htm'].includes(kind)) return { name: file.name, text: readPage(await file.text()), pictures: [] };
    if (file.type.startsWith('text/') || ['csv', 'tsv', 'txt', 'md'].includes(kind)) return { name: file.name, text: await file.text(), pictures: [] };
  } catch (e) {
    if (e instanceof TooMuch) throw e;
    if (e.name === 'PasswordException') throw new Error(`${file.name} has a password. Save a copy without one and try again.`);
    throw new Error(`${file.name} couldn’t be opened. Try saving it as a PDF, or take a screenshot of it.`);
  }
  throw new Error(`${file.name} is a kind of file this can’t read. Try saving it as a PDF, or take a screenshot of it.`);
}

async function readPdf(file) {
  const [pdfjs, worker] = await Promise.all([import('pdfjs-dist'), import('pdfjs-dist/build/pdf.worker.min.mjs?url')]);
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
  const loading = pdfjs.getDocument({ data: await file.arrayBuffer(), BinaryDataFactory: Decoders, useWorkerFetch: false });
  const pdf = await loading.promise;
  try {
    checkPages(file.name, pdf.numPages);
    const texts = [];
    const pictures = [];
    for (let n = 1; n <= pdf.numPages; n++) {
      const page = await pdf.getPage(n);
      const text = layOut((await page.getTextContent()).items);
      if (text.replace(/\s/g, '').length > 20) texts.push(text);
      else if (pictures.length < PAGES) pictures.push(await drawPage(page));
    }
    return { text: texts.join('\n'), pictures };
  } finally {
    loading.destroy();
  }
}

// What pdf.js needs to open the pictures in scanned pages. The built files have a fingerprint in their names.
const decoders = import.meta.glob('/node_modules/pdfjs-dist/wasm/{jbig2,openjpeg,qcms_bg}.wasm', { query: '?url', import: 'default', eager: true });
class Decoders {
  async fetch({ filename }) {
    const url = decoders[`/node_modules/pdfjs-dist/wasm/${filename}`];
    if (!url) throw new Error(`No ${filename}`);
    return new Uint8Array(await (await fetch(url)).arrayBuffer());
  }
}

/** Puts each piece of text where it stood on the page, so columns still line up. */
export function layOut(items) {
  const pieces = items.filter((i) => i.str?.trim()).map((i) => ({ text: i.str.trim(), x: i.transform[4], y: i.transform[5], end: i.transform[4] + i.width, tall: Math.abs(i.transform[3]) || 8, each: i.width / i.str.length }));
  if (!pieces.length) return '';
  const letter = pieces.map((p) => p.each).sort((a, b) => a - b)[Math.floor(pieces.length / 2)] || 5;
  const left = Math.min(...pieces.map((p) => p.x));
  const lines = [];
  for (const p of pieces.sort((a, b) => b.y - a.y)) {
    const line = lines.at(-1);
    if (line && line.y - p.y < p.tall * 0.5) line.pieces.push(p);
    else lines.push({ y: p.y, pieces: [p] });
  }
  return lines
    .map((line) =>
      line.pieces
        .sort((a, b) => a.x - b.x)
        .reduce((text, p, n, all) => {
          const at = Math.round((p.x - left) / letter);
          const gap = n && p.x - all[n - 1].end > letter ? '  ' : n ? ' ' : ''; // two spaces tell a new column from the next word
          return `${text}${gap}`.padEnd(at) + p.text;
        }, ''),
    )
    .join('\n');
}

async function drawPage(page) {
  const size = page.getViewport({ scale: 1 });
  const viewport = page.getViewport({ scale: SIDE / Math.max(size.width, size.height) });
  const canvas = Object.assign(document.createElement('canvas'), { width: viewport.width, height: viewport.height });
  await page.render({ canvas, viewport }).promise;
  return jpeg(canvas);
}

async function readPicture(file) {
  const image = await createImageBitmap(file);
  const scale = Math.min(1, SIDE / Math.max(image.width, image.height));
  const canvas = Object.assign(document.createElement('canvas'), { width: image.width * scale, height: image.height * scale });
  const context = canvas.getContext('2d');
  context.fillStyle = '#fff'; // see-through parts would turn black
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  return jpeg(canvas);
}

const jpeg = (canvas) => canvas.toDataURL('image/jpeg', 0.9).split(',')[1];

async function readExcel(file) {
  const { default: read } = await import('read-excel-file/browser');
  const sheets = await read(file);
  return sheets.map(({ sheet, data }) => [sheet, ...data.map((row) => row.map(cell).join(' | '))].join('\n')).join('\n\n');
}

function cell(value) {
  if (!(value instanceof Date)) return value ?? '';
  const [date, time] = value.toISOString().split('T');
  if (value.getUTCFullYear() < 1901) return time.slice(0, 5); // only a time of day
  return time.startsWith('00:00') ? date : `${date} ${time.slice(0, 5)}`;
}

async function readWord(file) {
  const { strFromU8, unzipSync } = await import('fflate');
  const parts = unzipSync(new Uint8Array(await file.arrayBuffer()), { filter: (f) => f.name === 'word/document.xml' });
  const body = new DOMParser().parseFromString(strFromU8(parts['word/document.xml']), 'application/xml').getElementsByTagName('w:body')[0];
  const words = (node) =>
    [...node.childNodes]
      .map((n) => {
        if (n.nodeName === 'w:t') return n.textContent;
        if (n.nodeName === 'w:tab') return '\t';
        if (n.nodeName === 'w:br' || n.nodeName === 'w:cr') return '\n';
        if (n.nodeName === 'w:tc') return `${words(n).trim().replace(/\n+/g, ' ')} | `;
        if (n.nodeName === 'w:p' || n.nodeName === 'w:tr') return `${words(n)}\n`;
        return words(n);
      })
      .join('');
  return words(body);
}

function readPage(html) {
  const { body } = new DOMParser().parseFromString(html, 'text/html');
  for (const e of body.querySelectorAll('script, style')) e.remove();
  for (const e of body.querySelectorAll('td, th')) e.append(' | ');
  for (const e of body.querySelectorAll('tr, p, div, li, br, h1, h2, h3')) e.after('\n');
  return body.textContent;
}
