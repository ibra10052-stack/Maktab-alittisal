import { isDate, isMonth } from '../web/src/dates.js';
export class HttpError extends Error {
  constructor(status, code = '', data) { super(code || String(status)); this.status = status; this.code = code; this.data = data; }
}
const U = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export const uuid = (v) => { if (typeof v !== 'string' || !U.test(v)) throw new HttpError(404); return v; };
export const date = (v) => { if (!isDate(v)) throw new HttpError(422, 'date'); return v; };
export const month = (v) => { if (!isMonth(v)) throw new HttpError(422, 'date'); return v; };
export const text = (v, max, required = true) => {
  const s = typeof v === 'string' ? v.replace(/\r\n?/g, '\n').replaceAll('\0', '') : '';
  if (required && !s.trim()) throw new HttpError(422, 'required');
  if (s.length > max) throw new HttpError(422, 'long');
  return s;
};
export const line = (v, max) => text(v, max * 4).replace(/\s+/g, ' ').trim().slice(0, max);
export const ASSOC = ['youth', 'huda', 'shifa'];
export const assoc = (v) => { if (!ASSOC.includes(v)) throw new HttpError(404); return v; };
export const int = (v) => { if (!Number.isInteger(v)) throw new HttpError(422, 'version'); return v; };

export async function body(req, max = 1024 * 1024) {
  if (!/^application\/json/.test(req.headers.get('content-type') || '')) throw new HttpError(415);
  const t = await req.text();
  if (t.length > max) throw new HttpError(413, 'long');
  let o; try { o = JSON.parse(t); } catch { throw new HttpError(400); }
  if (!o || typeof o !== 'object' || Array.isArray(o)) throw new HttpError(400);
  return o;
}
