import { Buffer } from 'node:buffer';
import path from 'node:path';
import { cfg, now } from './env.js';
import { tx } from './db.js';
import { HttpError, uuid } from './http.js';

const CHUNK = 1024 * 1024;
const has = (...sigs) => (b) => sigs.some((s) => b.subarray(0, s.length).equals(Buffer.from(s, 'latin1')));
const at4 = (...t) => (b) => t.includes(b.toString('latin1', 4, 8));
const text = (b) => !b.includes(0);
const zip = has('PK\x03\x04', 'PK\x05\x06'), ole = has('\xD0\xCF\x11\xE0'), ps = has('%!PS', '\xC5\xD0\xD3\xC6'), pdf = (b) => b.subarray(0, 1024).includes('%PDF-');
const riff = (k) => (b) => has('RIFF')(b) && b.toString('latin1', 8, 12) === k;
const O = 'application/octet-stream', X = 'application/vnd.openxmlformats-officedocument.';
const TYPES = {
  png: ['image/png', has('\x89PNG')], jpg: ['image/jpeg', has('\xFF\xD8\xFF')], jpeg: ['image/jpeg', has('\xFF\xD8\xFF')], jfif: ['image/jpeg', has('\xFF\xD8\xFF')],
  gif: ['image/gif', has('GIF8')], webp: ['image/webp', riff('WEBP')], heic: ['image/heic', at4('ftyp')], heif: ['image/heif', at4('ftyp')], avif: ['image/avif', at4('ftyp')],
  tif: ['image/tiff', has('II*\0', 'MM\0*')], tiff: ['image/tiff', has('II*\0', 'MM\0*')], bmp: ['image/bmp', has('BM')], svg: ['image/svg+xml', text],
  pdf: ['application/pdf', pdf], ai: ['application/postscript', (b) => pdf(b) || ps(b)], eps: ['application/postscript', ps], psd: ['image/vnd.adobe.photoshop', has('8BPS')], psb: [O, has('8BPS')],
  indd: [O, has('\x06\x06\xED\xF5')], cdr: [O, (b) => has('RIFF')(b) || zip(b)], fig: [O, (b) => has('fig-')(b) || zip(b)], sketch: [O, zip], xd: [O, zip],
  doc: ['application/msword', ole], xls: ['application/vnd.ms-excel', ole], ppt: ['application/vnd.ms-powerpoint', ole],
  docx: [X + 'wordprocessingml.document', zip], xlsx: [X + 'spreadsheetml.sheet', zip], pptx: [X + 'presentationml.presentation', zip],
  pages: [O, zip], numbers: [O, zip], key: [O, zip], odt: [O, zip], ods: [O, zip], odp: [O, zip],
  txt: ['text/plain; charset=utf-8', text], md: ['text/plain; charset=utf-8', text], csv: ['text/csv; charset=utf-8', text], rtf: ['application/rtf', has('{\\rtf')],
  zip: ['application/zip', zip], rar: ['application/vnd.rar', has('Rar!')], '7z': ['application/x-7z-compressed', has("7z\xBC\xAF\x27\x1C")],
  mp4: ['video/mp4', at4('ftyp')], m4v: ['video/mp4', at4('ftyp')], mov: ['video/quicktime', at4('ftyp', 'moov', 'wide', 'mdat', 'free', 'skip')], webm: ['video/webm', has('\x1A\x45\xDF\xA3')],
  mp3: ['audio/mpeg', (b) => has('ID3')(b) || (b[0] === 0xff && (b[1] & 0xe0) === 0xe0)], m4a: ['audio/mp4', at4('ftyp')], wav: ['audio/wav', riff('WAVE')],
  ttf: ['font/ttf', has('\0\x01\0\0', 'true')], otf: ['font/otf', has('OTTO')],
};
const PREVIEW = new Set(['image/png', 'image/jpeg', 'image/gif', 'image/webp', 'image/avif']);

const cleanName = (raw) => {
  // eslint-disable-next-line no-control-regex
  const s = String(raw || '').normalize('NFC').replace(/[\u0000-\u001f\u007f\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '').split(/[/\\]/).pop().trim();
  const ext = path.extname(s);
  return (s.length > 200 ? s.slice(0, 200 - ext.length) + ext : s);
};

/* ---------- مخزن Supabase الخاص ---------- */
const store = (method, path, { body, headers } = {}) => fetch(`${cfg.url}/storage/v1/object${path}`, {
  method, signal: AbortSignal.timeout(20000), body: body && JSON.stringify(body),
  headers: { apikey: cfg.secret, Authorization: `Bearer ${cfg.secret}`, ...(body ? { 'Content-Type': 'application/json' } : {}), ...headers },
});
const signed = async (path, body) => {
  const r = await store('POST', path, { body });
  if (!r.ok) { console.error('storage', r.status, path.split('/')[1]); throw new HttpError(502, 'store'); }
  const j = await r.json();
  return `${cfg.url}/storage/v1${j.signedURL || j.url}`;
};
export async function dropObjects(ids) {
  const r = await store('DELETE', '/maktab', { body: { prefixes: ids } });
  if (!r.ok) throw new Error('storage ' + r.status);
  await r.body?.cancel();
}

/** ١) يحجز الملف باسم صاحبه ويعيد رابط رفع لمرة واحدة. */
export async function reserve(s, id, b) {
  uuid(id);
  const name = cleanName(b.name), type = TYPES[path.extname(name).slice(1).toLowerCase()], size = +b.size;
  if (!name || !type) throw new HttpError(415, 'type');
  if (!(size > 0)) throw new HttpError(422, 'empty');
  if (size > cfg.maxFile) throw new HttpError(413, 'size');
  const [f] = await tx(s.user, async (c) => {
    await c.q('INSERT INTO files (id, uploader_id, name, mime, size, created_at) VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT (id) DO NOTHING', [id, s.user.id, name, type[0], size, new Date(now())]);
    return c.q('SELECT complete, mime FROM files WHERE id = $1 AND uploader_id = $2 AND name = $3 AND size = $4', [id, s.user.id, name, size]);
  });
  if (!f) throw new HttpError(409);
  if (f.complete) return { done: true };
  return { url: await signed(`/upload/sign/maktab/${id}`, {}), mime: f.mime };
}

/** ٢) يتحقق من الملف المخزّن نفسه: وجوده وحجمه ونوعه ومحتواه، ثم يعتمده. */
export async function confirm(s, id) {
  uuid(id);
  const [f] = await tx(s.user, (c) => c.q('SELECT name, mime, size, complete FROM files WHERE id = $1 AND uploader_id = $2', [id, s.user.id]));
  if (!f) throw new HttpError(404);
  if (f.complete) return {};
  const r = await store('GET', `/maktab/${id}`, { headers: { Range: 'bytes=0-4095' } });
  if (!r.ok) { await r.body?.cancel(); throw new HttpError(422, 'partial'); }
  const total = +(r.headers.get('content-range')?.split('/')[1] ?? r.headers.get('content-length'));
  // يُكتفى بأول الملف حتى لو تجاهل المخزن طلب الجزء
  const rd = r.body.getReader(), parts = []; let n = 0;
  while (n < 4096) { const x = await rd.read(); if (x.done) break; parts.push(Buffer.from(x.value)); n += x.value.length; }
  await rd.cancel().catch(() => {});
  const head = Buffer.concat(parts).subarray(0, 4096), type = TYPES[path.extname(f.name).slice(1).toLowerCase()];
  const same = (r.headers.get('content-type') || '').split(';')[0] === f.mime.split(';')[0];
  if (total !== f.size || !same || !type[1](head)) {
    await dropObjects([id]);
    await tx(s.user, (c) => c.q('DELETE FROM files WHERE id = $1 AND NOT complete', [id]));
    throw new HttpError(total !== f.size ? 422 : 415, total !== f.size ? 'partial' : 'type');
  }
  await tx(s.user, (c) => c.q('UPDATE files SET complete = true WHERE id = $1 AND design_id IS NULL', [id]));
  return {};
}
export async function discard(s, id) {
  const gone = await tx(s.user, (c) => c.q('DELETE FROM files WHERE id = $1 AND design_id IS NULL RETURNING id', [uuid(id)]));
  if (gone.length) await dropObjects([id]).catch((e) => console.error(e.message));
  return {};
}
/** رابط لدقيقة واحدة بعد التحقق من حق الوصول. */
export async function link(s, id, view) {
  uuid(id);
  const [f] = await tx(s.user, (c) => c.q('SELECT name, mime FROM files WHERE id = $1 AND complete', [id]));
  if (!f) throw new HttpError(404);
  const url = await signed(`/sign/maktab/${id}`, { expiresIn: 60 });
  return { url: view && PREVIEW.has(f.mime) ? url : `${url}&download=${encodeURIComponent(f.name)}` };
}
