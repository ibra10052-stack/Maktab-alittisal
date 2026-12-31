// يشغّل الدالة المنشورة نفسها على Deno مع قاعدة مؤقتة باسم maktab_t_* ثم يحذفها. لا يعمل على أي قاعدة أخرى.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { randomUUID, randomBytes } from 'node:crypto';
import pg from 'pg';
import { RealtimeClient } from '@supabase/realtime-js';
import { setup } from '../scripts/accounts.js';
import { migrations, pages, STUBS, supabase } from './platform.js';

const ADMIN = process.env.TEST_DATABASE_URL || 'postgres://tester:t@localhost/postgres';
export const PW = 'pw-' + randomBytes(8).toString('hex');
export const id = randomUUID;
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export async function until(fn, ms = 6000) { const t = Date.now(); for (;;) { const v = await fn(); if (v) return v; if (Date.now() - t > ms) throw new Error('timeout ' + fn); await sleep(60); } }

export const TEAM = [['احمد', 'أحمد', 'director'], ['مصطفى', 'مصطفى', 'assistant'], ['سالم', 'سالم', 'designer'], ['خالد', 'خالد', 'requester']];
const ROOT = path.join(import.meta.dirname, '..'), DENO = path.join(ROOT, 'node_modules/.bin/deno'); process.chdir(ROOT);
export const BASE = '/maktab/';

export async function start(port, extra = {}) {
  const name = `maktab_t_${process.pid}_${port}`, admin = new pg.Client(ADMIN); await admin.connect();
  await admin.query(`CREATE DATABASE ${name}`);
  const url = ADMIN.replace(/\/[^/]*$/, '/' + name), clock = path.join(os.tmpdir(), name + '.clock'); fs.writeFileSync(clock, '0');
  const sbPort = port + 200, fnPort = port + 400, secret = randomUUID(), key = randomUUID(), sbUrl = `http://localhost:${sbPort}`, origin = `http://localhost:${port}`, api = sbUrl + '/functions/v1/api';
  // الأدوار مشتركة بين القواعد، فتُنشأ تباعًا
  await admin.query('SELECT pg_advisory_lock(714402)');
  const db = new pg.Client(url); await db.connect(); await db.query(STUBS);
  for (const m of migrations()) { await db.query('BEGIN'); await db.query(m); await db.query('COMMIT'); }
  await admin.query('SELECT pg_advisory_unlock(714402)');
  const seed = async (password) => db.query(await setup({ team: TEAM, password, origin, fn: api })); await seed(PW);
  const cron = (await db.query("SELECT value FROM maktab.settings WHERE key = 'cron_secret'")).rows[0].value;
  await db.query('SET search_path = maktab');
  const sb = await supabase(sbPort, fnPort, url, secret, key), web = await pages(port, BASE, sbUrl);
  let child, log = '';
  const tick = () => fetch(api + '/tick', { method: 'POST', headers: { 'x-cron': cron } }).then((r) => r.ok, () => false);
  const up = async () => {
    child = spawn(DENO, ['run', '-A', '--node-modules-dir=manual', 'supabase/functions/api/index.js'], { env: { ...process.env, MAKTAB_TEST: '1', DENO_SERVE_ADDRESS: `tcp:127.0.0.1:${fnPort}`, SUPABASE_DB_URL: url, SUPABASE_URL: sbUrl, SUPABASE_SERVICE_ROLE_KEY: secret, SUPABASE_ANON_KEY: key, TEST_CLOCK_FILE: clock, NO_PROXY: 'localhost,127.0.0.1', ...extra } });
    child.stdout.on('data', (d) => { log += d; }); child.stderr.on('data', (d) => { log += d; });
    await until(tick, 20000).catch((e) => { throw new Error(e.message + log); });
  };
  const down = async () => { const p = new Promise((r) => child.once('exit', r)); child.kill('SIGTERM'); await p; };
  await up();
  // كما يفعل pg_cron كل دقيقة، لكن أسرع
  let on = true; const beat = (async () => { while (on) { await tick(); await sleep(400); } })();
  return {
    url, sbUrl, base: origin + BASE.slice(0, -1), api, db, sb, seed, cron, log: () => log, restart: async () => { await down(); await up(); },
    setNow: (iso) => fs.writeFileSync(clock, String(Date.parse(iso) - Date.now())),
    stop: async () => { on = false; await beat; await down(); await sb.stop(); web.closeAllConnections(); web.close(); await db.end(); await admin.query(`DROP DATABASE ${name}`); await admin.end(); fs.rmSync(clock); },
  };
}
export class Client {
  constructor(s, ip = '10.0.0.1') { this.api = s.api; this.ip = ip; this.events = []; }
  raw(method, p, { body, headers = {} } = {}) { return fetch(`${this.api}/${p}`, { method, body, headers: { 'x-forwarded-for': this.ip, ...(this.token ? { 'x-session': this.token } : {}), ...headers } }); }
  async req(method, p, body) { const r = await this.raw(method, p, body === undefined ? {} : { body: JSON.stringify(body), headers: { 'content-type': 'application/json' } }); return { s: r.status, b: await r.json().catch(() => null) }; }
  get(p) { return this.req('GET', p); } post(p, b = {}) { return this.req('POST', p, b); } patch(p, b) { return this.req('PATCH', p, b); } del(p) { return this.req('DELETE', p); }
  async login(username, password = PW) { const r = await this.post('login', { username, password }); if (r.s === 200) this.token = r.b.token; return r; }
  async upload(name, buf, fid = id(), sent = buf) {
    const r = await this.post(`uploads/${fid}`, { name, size: buf.length }); if (r.s !== 200) return { ...r, id: fid };
    if (!r.b.done) await fetch(r.b.url, { method: 'PUT', body: sent, headers: { 'content-type': r.b.mime } });
    return { ...(await this.post(`uploads/${fid}/done`)), id: fid, url: r.b.url };
  }
  async file(fid, q = '') { const l = await this.get(`files/${fid}${q}`); if (l.s !== 200) return { s: l.s }; const r = await fetch(l.b.url); return { s: r.status, url: l.b.url, h: r.headers, buf: Buffer.from(await r.arrayBuffer()) }; }
  async listen() {
    const { live } = (await this.get('me')).b; this.rt = new RealtimeClient(live.url.replace('http', 'ws') + '/realtime/v1', { params: { apikey: live.key } });
    await new Promise((ok) => this.rt.channel(live.channel).on('broadcast', { event: 'x' }, (m) => this.events.push(m.payload)).subscribe((x) => x === 'SUBSCRIBED' && ok()));
  }
  close() { this.rt?.disconnect(); }
  saw(topic) { return this.events.some((e) => e.topics?.includes(topic)); }
}
export async function team(s) {
  const [i, y, a, k] = [1, 2, 3, 4].map((n) => new Client(s, '10.0.0.' + n));
  await Promise.all([i.login('احمد'), y.login('مصطفى'), a.login('سالم'), k.login('خالد')]);
  return { i, y, a, k };
}
