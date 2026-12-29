import crypto from 'node:crypto';
import { now } from './env.js';
import { settings } from './db.js';
import { api, session } from './api.js';
import { HttpError } from './http.js';
import { sweep, tick } from './live.js';

const PG = { 42501: 403, 23503: 404, 23505: 409, 23514: 422, '22P02': 400 };
const eq = (a, b) => { const h = (x) => crypto.createHash('sha256').update(String(x)).digest(); return crypto.timingSafeEqual(h(a), h(b)); };

Deno.serve(async (req) => {
  const u = new URL(req.url), parts = u.pathname.split('/').filter(Boolean), rest = parts.slice(parts.indexOf('api') + 1);
  const h = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Content-Type': 'application/json; charset=utf-8', Vary: 'Origin', 'X-Now': String(now()) };
  try {
    const conf = await settings(), origin = req.headers.get('origin');
    if (origin) {
      if (origin !== conf.site_origin) throw new HttpError(403, 'origin');
      Object.assign(h, { 'Access-Control-Allow-Origin': origin, 'Access-Control-Expose-Headers': 'X-User, X-Now' });
    }
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: { ...h, 'Access-Control-Allow-Headers': 'content-type, x-session', 'Access-Control-Allow-Methods': 'GET, POST, PATCH, DELETE', 'Access-Control-Max-Age': '7200' } });
    if (rest[0] === 'tick' && req.method === 'POST') {
      if (!eq(req.headers.get('x-cron') || '', conf.cron_secret)) throw new HttpError(404);
      await tick(); await sweep();
      return new Response('{}', { headers: h });
    }
    const s = await session(req);
    if (s) h['X-User'] = String(s.user.id);
    return new Response(JSON.stringify(await api(req, s, rest, u.searchParams, conf)), { headers: h });
  } catch (e) {
    const st = e instanceof HttpError ? e.status : PG[e.code] || 500;
    if (st === 500) console.error(req.method, rest[0], e.code || '', e.message);
    return new Response(JSON.stringify({ error: e instanceof HttpError ? e.code : '', data: e.data }), { status: st, headers: h });
  }
});
