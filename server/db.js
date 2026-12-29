import { Buffer } from 'node:buffer';
import crypto from 'node:crypto';
import { promisify } from 'node:util';
import pg from 'pg';
import { cfg } from './env.js';
import { vapidKeys } from './webpush.js';

pg.types.setTypeParser(1082, (v) => v); // date نص كما هو
pg.types.setTypeParser(20, Number);
export const pool = new pg.Pool({ connectionString: cfg.db, max: 4, idleTimeoutMillis: 10000, connectionTimeoutMillis: 10000 });
pool.on('error', (e) => console.error('db pool', e.message));

async function run(begin, fn) {
  const c = await pool.connect();
  let broken;
  try {
    for (const s of begin) await c.query(...s);
    const out = await fn(c);
    await c.query('COMMIT');
    return out;
  } catch (e) {
    try { await c.query('ROLLBACK'); } catch (x) { broken = x; }
    throw e;
  } finally { c.release(broken); }
}
const PATH = 'SET LOCAL search_path = maktab, pg_temp';

/** معاملة خلفية بصلاحية المالك: للدخول والتذكيرات والصيانة. */
export const sys = (fn) => run([['BEGIN'], [PATH]], (c) => {
  const q = async (t, p) => (await c.query(t, p)).rows;
  return fn({ q, sys: q, after: [] });
});

// يُبقي الدالة حية حتى يكتمل إرسال الإشعارات بعد الرد
export const later = (f) => {
  const p = Promise.resolve().then(f).catch((e) => console.error('after', e.message));
  globalThis.EdgeRuntime?.waitUntil?.(p);
};
/** معاملة مستخدم: تعمل بدور التطبيق فتسري سياسات الصفوف. c.sys للتنبيهات والتذكيرات والبث فقط. */
export async function tx(user, fn) {
  const after = [];
  const out = await run([['BEGIN'], [PATH], ['SET LOCAL ROLE maktab_app'], ["SELECT set_config('app.uid', $1, true)", [String(user.id)]]], (c) => fn({
    user, after,
    q: async (t, p) => (await c.query(t, p)).rows,
    sys: async (t, p) => {
      await c.query('SET LOCAL ROLE NONE');
      const r = await c.query(t, p);
      await c.query('SET LOCAL ROLE maktab_app');
      return r.rows;
    },
  }));
  after.forEach(later);
  return out;
}

const scrypt = promisify(crypto.scrypt);
const P = { N: 32768, r: 8, p: 1, maxmem: 128 * 1024 * 1024 };
export async function hashPassword(pw) {
  const salt = crypto.randomBytes(16);
  return `scrypt$${P.N}$${P.r}$${P.p}$${salt.toString('base64')}$${(await scrypt(pw, salt, 32, P)).toString('base64')}`;
}
export async function checkPassword(pw, stored) {
  const [, N, r, p, salt, hash] = stored.split('$');
  const want = Buffer.from(hash, 'base64');
  const got = await scrypt(pw, Buffer.from(salt, 'base64'), want.length, { N: +N, r: +r, p: +p, maxmem: P.maxmem });
  return crypto.timingSafeEqual(want, got);
}
let conf, until = 0;
/** إعدادات القاعدة، تُعاد قراءتها كل دقيقة. مفاتيح الإشعارات تُولَّد هنا أول مرة فلا تمر بيد أحد. */
export async function settings() {
  if (Date.now() < until) return conf;
  const read = async () => Object.fromEntries((await sys((c) => c.q('SELECT key, value FROM settings'))).map((r) => [r.key, r.value]));
  let next = await read();
  if (!next.vapid_public) {
    const k = await vapidKeys();
    // إدراج واحد: إما المفتاحان معًا أو لا شيء، فلا يختلط زوجان من نسختين متزامنتين
    await sys(async (c) => {
      await c.q('SELECT pg_advisory_xact_lock(714403)');
      if (!(await c.q("SELECT 1 FROM settings WHERE key = 'vapid_public'")).length) await c.q("INSERT INTO settings VALUES ('vapid_public', $1), ('vapid_private', $2)", [k.publicKey, k.privateKey]);
    });
    next = await read();
  }
  until = Date.now() + 60000;
  return (conf = next);
}
