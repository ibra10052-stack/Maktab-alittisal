// بديل محلي لخدمات Supabase وGitHub Pages التي يعتمد عليها التطبيق: المخزن والبث والجدولة والنشر الثابت.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import pg from 'pg';
import { WebSocketServer } from 'ws';
import { fill } from '../scripts/build.js';

export const STUBS = `
DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN CREATE ROLE anon NOLOGIN; END IF; END $$;
GRANT anon TO CURRENT_USER;
CREATE SCHEMA realtime; CREATE SCHEMA storage; CREATE SCHEMA cron; CREATE SCHEMA net;
CREATE FUNCTION realtime.send(payload jsonb, event text, topic text, private boolean DEFAULT true) RETURNS void LANGUAGE sql AS
  $$ SELECT pg_notify('rt', json_build_object('payload', payload, 'event', event, 'topic', topic, 'private', private)::text) $$;
CREATE TABLE storage.buckets (id text PRIMARY KEY, name text, public boolean, file_size_limit bigint);
CREATE TABLE cron.job (name text, schedule text, command text);
CREATE FUNCTION cron.schedule(a text, b text, c text) RETURNS bigint LANGUAGE sql AS $$ INSERT INTO cron.job VALUES (a, b, c); SELECT 1::bigint $$;
CREATE TABLE net.calls (url text, headers jsonb);
CREATE FUNCTION net.http_post(url text, body jsonb DEFAULT '{}', params jsonb DEFAULT '{}', headers jsonb DEFAULT '{}', timeout_milliseconds int DEFAULT 5000) RETURNS bigint LANGUAGE sql AS
  $$ INSERT INTO net.calls VALUES (url, headers); SELECT 1::bigint $$;
`;
export const migrations = () => fs.readdirSync('supabase/migrations').sort().map((f) => fs.readFileSync('supabase/migrations/' + f, 'utf8').replace(/CREATE EXTENSION.*;/g, ''));

const MIME = { html: 'text/html; charset=utf-8', js: 'text/javascript', css: 'text/css', png: 'image/png', ttf: 'font/ttf', webmanifest: 'application/manifest+json' };
export function pages(port, base, supabase) {
  const html = fill(fs.readFileSync('build/page.html', 'utf8'), { base, supabase });
  const srv = http.createServer((q, r) => {
    const p = decodeURIComponent(new URL(q.url, 'http://x').pathname), f = p.startsWith(base) && path.join('dist', p.slice(base.length));
    if (f && p !== base && fs.existsSync(f) && fs.statSync(f).isFile()) { r.writeHead(200, { 'content-type': MIME[path.extname(f).slice(1)] || 'application/octet-stream' }); return r.end(fs.readFileSync(f)); }
    r.writeHead(p === base ? 200 : 404, { 'content-type': MIME.html }); return r.end(html); // 404.html
  });
  return new Promise((ok) => srv.listen(port, () => ok(srv)));
}

/** بوابة واحدة كما في Supabase: ‎/functions و/storage و/realtime */
export async function supabase(port, fnPort, dbUrl, secret, key) {
  const objects = new Map(), signs = new Map(), log = { sent: [] };
  const json = (r, s, o) => { r.writeHead(s, { 'content-type': 'application/json', 'access-control-allow-origin': '*' }); r.end(JSON.stringify(o)); };
  const srv = http.createServer(async (q, r) => {
    const u = new URL(q.url, 'http://x'), p = u.pathname, b = []; for await (const x of q) b.push(x); const body = Buffer.concat(b);
    if (p.startsWith('/functions/v1/')) {
      const h = { ...q.headers }; delete h.host; delete h['content-length']; delete h.connection; delete h['transfer-encoding'];
      try {
        const x = await fetch(`http://127.0.0.1:${fnPort}${p.slice(13)}${u.search}`, { method: q.method, headers: h, body: body.length ? body : undefined });
        const o = Object.fromEntries(x.headers); delete o['content-encoding']; delete o['transfer-encoding']; delete o['content-length'];
        r.writeHead(x.status, o); return r.end(Buffer.from(await x.arrayBuffer()));
      } catch { return json(r, 503, {}); }
    }
    if (q.method === 'OPTIONS') { r.writeHead(200, { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*, content-type', 'access-control-allow-methods': '*' }); return r.end(); }
    const S = '/storage/v1/object';
    if (!p.startsWith(S)) return json(r, 404, {});
    const o = p.slice(S.length), admin = q.headers.apikey === secret, tok = signs.get(u.searchParams.get('token'));
    if (o.startsWith('/upload/sign/')) {
      const k = o.slice(13);
      if (q.method === 'POST') { if (!admin) return json(r, 403, {}); const t = crypto.randomUUID(); signs.set(t, { k, up: true, exp: Date.now() + 7200000 }); return json(r, 200, { url: `/object/upload/sign/${k}?token=${t}` }); }
      if (!tok?.up || tok.k !== k) return json(r, 400, {});
      if (objects.has(k)) return json(r, 409, { error: 'Duplicate' });
      objects.set(k, { body, type: q.headers['content-type'] }); return json(r, 200, { Key: k });
    }
    if (o.startsWith('/sign/')) {
      const k = o.slice(6);
      if (q.method === 'POST') { if (!admin) return json(r, 403, {}); if (!objects.has(k)) return json(r, 400, {}); const t = crypto.randomUUID(); signs.set(t, { k, exp: Date.now() + JSON.parse(body).expiresIn * 1000 }); return json(r, 200, { signedURL: `/object/sign/${k}?token=${t}` }); }
      if (!tok || tok.up || tok.k !== k || tok.exp < Date.now()) return json(r, 400, {});
      const f = objects.get(k), d = u.searchParams.get('download');
      r.writeHead(200, { 'content-type': f.type, ...(d !== null ? { 'content-disposition': `attachment; filename*=UTF-8''${encodeURIComponent(d)}` } : {}) }); return r.end(f.body);
    }
    if (!admin) return json(r, 400, {});
    if (q.method === 'DELETE') { for (const x of JSON.parse(body).prefixes) objects.delete(`${o.slice(1)}/${x}`); return json(r, 200, []); }
    if (q.method === 'POST') { objects.set(o.slice(1), { body, type: q.headers['content-type'] }); return json(r, 200, {}); }
    const f = objects.get(o.slice(1)); if (!f) return json(r, 400, {});
    const [, x, y] = /bytes=(\d+)-(\d+)/.exec(q.headers.range) || [0, 0, f.body.length], end = Math.min(+y, f.body.length - 1);
    r.writeHead(206, { 'content-type': f.type, 'content-range': `bytes ${x}-${end}/${f.body.length}` }); return r.end(f.body.subarray(+x, end + 1));
  });
  const wss = new WebSocketServer({ noServer: true }), joined = new Map();
  srv.on('upgrade', (q, sock, head) => {
    const u = new URL(q.url, 'http://x');
    if (!u.pathname.startsWith('/realtime/v1/websocket') || u.searchParams.get('apikey') !== key) return sock.destroy();
    const v2 = u.searchParams.get('vsn')?.startsWith('2');
    return wss.handleUpgrade(q, sock, head, (w) => {
      const subs = new Map(); joined.set(w, { subs, v2 }); w.on('close', () => joined.delete(w));
      w.on('message', (m) => {
        const d = JSON.parse(m), [jr, ref, topic, event] = Array.isArray(d) ? d : [d.join_ref, d.ref, d.topic, d.event];
        if (event === 'phx_join') subs.set(topic, jr);
        if (event === 'phx_leave') subs.delete(topic);
        const pay = { status: 'ok', response: event === 'phx_join' ? { postgres_changes: [] } : {} };
        w.send(JSON.stringify(Array.isArray(d) ? [jr, ref, topic, 'phx_reply', pay] : { join_ref: jr, ref, topic, event: 'phx_reply', payload: pay }));
      });
    });
  });
  const db = new pg.Client(dbUrl); await db.connect(); await db.query('LISTEN rt');
  db.on('notification', (n) => {
    const m = JSON.parse(n.payload), topic = 'realtime:' + m.topic, pay = { type: 'broadcast', event: m.event, payload: m.payload }; log.sent.push(m);
    if (m.private) return;
    for (const [w, { subs, v2 }] of joined) if (subs.has(topic)) w.send(JSON.stringify(v2 ? [null, null, topic, 'broadcast', pay] : { ref: null, topic, event: 'broadcast', payload: pay }));
  });
  await new Promise((ok) => srv.listen(port, ok));
  return { objects, log, secret, stop: async () => { for (const w of joined.keys()) w.terminate(); srv.closeAllConnections(); srv.close(); await db.end(); } };
}
