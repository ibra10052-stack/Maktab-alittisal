import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import https from 'node:https';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import * as ece from 'http_ece';
import { id, sleep, start, team, until } from './kit.js';
let s, i, y, a, hook; const got = [];
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'push-')), ec = crypto.createECDH('prime256v1'), auth = crypto.randomBytes(16); ec.generateKeys();
before(async () => {
  // جهة إصدار ثم شهادة: Deno لا يقبل شهادة الجهة نفسها لخادم
  const ssl = (...x) => execFileSync('openssl', x, { cwd: dir, stdio: 'ignore' });
  ssl('req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '2', '-keyout', 'ck', '-out', 'ca', '-subj', '/CN=test-ca');
  ssl('req', '-newkey', 'rsa:2048', '-nodes', '-keyout', 'k', '-out', 'r', '-subj', '/CN=localhost'); fs.writeFileSync(dir + '/x', 'subjectAltName=DNS:localhost\nbasicConstraints=CA:FALSE');
  ssl('x509', '-req', '-in', 'r', '-CA', 'ca', '-CAkey', 'ck', '-CAcreateserial', '-days', '2', '-extfile', 'x', '-out', 'c');
  hook = https.createServer({ key: fs.readFileSync(dir + '/k'), cert: fs.readFileSync(dir + '/c') }, (q, r) => { const b = []; q.on('data', (x) => b.push(x)); q.on('end', () => { got.push({ to: q.url, ...JSON.parse(ece.decrypt(Buffer.concat(b), { version: 'aes128gcm', privateKey: ec, authSecret: auth.toString('base64url') })) }); r.writeHead(q.url === '/gone' ? 410 : 201); r.end(); }); });
  await new Promise((r) => hook.listen(8143, r));
  s = await start(8103, { DENO_CERT: dir + '/ca' }); s.setNow('2027-01-10T08:00:00+03:00'); ({ i, y, a } = await team(s));
});
after(async () => { hook.close(); await s.stop(); fs.rmSync(dir, { recursive: true }); });
const sub = (p) => ({ endpoint: 'https://localhost:8143' + p, keys: { p256dh: ec.getPublicKey('base64url'), auth: auth.toString('base64url') } });
const rem = async (c, x) => (await c.get('bell')).b.list.filter((n) => n.item_id === x && n.kind.startsWith('remind')).map((n) => n.kind);
const at = async (t) => { s.setNow(t); await sleep(1300); };

test('التذكيرات والدفع: المواعيد والمستلمون والخصوصية وعدم التكرار', async () => {
  assert.equal((await i.post('push', sub('/i'))).s, 200); assert.equal((await y.post('push', sub('/y'))).s, 200); assert.equal((await a.post('push', sub('/a'))).s, 200);
  assert.deepEqual((await i.post('push', { ...sub('/i'), hello: true })).b, { on: true, sent: true }); assert.deepEqual([got.at(-1).to, got.at(-1).body], ['/i', 'الإشعارات مفعّلة']); assert.equal((await i.post('push', { ...sub('/gone'), hello: true })).b.sent, false); await i.post('push', sub('/i'));
  assert.equal((await a.post('push', { ...sub('/a'), endpoint: 'https://169.254.169.254/x' })).s, 422);
  const t = id(), w = id(), d = id(), past = id();
  await i.post('tasks', { id: t, assoc: 'shifa', title: 'موعد خاص', details: 'سر', date: '2027-01-12' });
  await y.post('works', { id: w, assoc: 'youth', title: 'منشور', date: '2027-01-12' });
  await y.post('designs', { id: d, assoc: 'youth', title: 'تصميم', content: 'ن', due: '2027-01-12', files: [] });
  const own = id(); await y.post('tasks', { id: own, assoc: 'huda', title: 'موعد مصطفى', details: '', date: '2027-01-12' });
  await at('2027-01-11T08:59:00+03:00'); assert.deepEqual(await rem(i, t), []);
  await at('2027-01-11T09:00:05+03:00');
  assert.deepEqual([await rem(i, t), await rem(i, w), await rem(y, w), await rem(a, d), await rem(y, d)], Array(5).fill(['remind_eve']));
  assert.deepEqual([await rem(y, t), await rem(a, t), await rem(a, w), await rem(i, d)], [[], [], [], []]);
  await y.post('works', { id: past, assoc: 'youth', title: 'متأخر الإضافة', date: '2027-01-11' }); await sleep(900); assert.deepEqual(await rem(y, past), [], 'لا تذكير بأثر رجعي');
  await until(() => got.some((g) => g.to === '/i' && g.url.includes(t)));
  const mine = got.filter((g) => g.url.includes(t) && g.to !== '/gone'); assert.equal(mine.length, 1, JSON.stringify(got)); assert.equal(mine[0].to, '/i'); assert.ok(!/خاص|سر|شفا/.test(mine[0].title + mine[0].body)); assert.equal(mine[0].body, 'مهمتك باقٍ لها يوم'); await until(() => got.some((g) => g.to === '/y' && g.url.includes(own))); assert.ok(!got.some((g) => g.to !== '/y' && g.url.includes(own)), 'تنبيه مصطفى لجهازه وحده');
  await s.restart(); await sleep(900); assert.deepEqual(await rem(i, t), ['remind_eve'], 'لا تكرار بعد إعادة التشغيل');
  await y.patch('works/' + w, { done: true, version: 1 }); await at('2027-01-12T09:00:05+03:00');
  assert.deepEqual((await rem(i, t)).sort(), ['remind_day', 'remind_eve']); assert.deepEqual(await rem(i, w), []); assert.deepEqual((await rem(a, d)).sort(), ['remind_day', 'remind_eve']);
});
test('إعادة الجدولة والحذف يلغيان التذكير القديم', async () => {
  const w = id(), x = id(); await i.post('works', { id: w, assoc: 'huda', title: 'م', date: '2027-01-20' }); await i.post('works', { id: x, assoc: 'huda', title: 'ح', date: '2027-01-20' });
  await i.patch('works/' + w, { date: '2027-01-25', version: 1 }); await i.del(`works/${x}?version=1`); await at('2027-01-19T10:00:00+03:00'); assert.deepEqual(await rem(y, w), []); await at('2027-01-24T10:00:00+03:00'); assert.deepEqual(await rem(y, w), ['remind_eve']);
  assert.equal((await s.db.query('SELECT 1 FROM reminders WHERE item_id=$1', [x])).rowCount, 0);
});
test('التأخر يبدأ عند منتصف ليل الرياض ويبقى في يومه', async () => {
  s.setNow('2027-01-31T20:59:00Z'); const w = id(), d = id(), n = id(), t = id();
  await i.post('works', { id: w, assoc: 'youth', title: 'ع', date: '2027-01-31' }); await i.post('tasks', { id: t, assoc: 'youth', title: 'خ', date: '2027-01-31' });
  await i.post('designs', { id: d, assoc: 'youth', title: 'د', content: 'ن', due: '2027-01-31', files: [] }); await i.post('designs', { id: n, assoc: 'youth', title: 'بلا', content: 'ن', files: [] });
  const late = async (c) => (await c.get('bell')).b.late.map((x) => x.id), yes = async (c, x) => (await late(c)).includes(x);
  assert.ok(!(await yes(i, w))); s.setNow('2027-01-31T21:00:30Z');
  assert.ok(await yes(i, w) && await yes(y, w) && await yes(i, t) && !(await yes(y, t)) && await yes(a, d) && !(await yes(a, w)) && !(await yes(a, n)) && !(await yes(i, n)));
  assert.equal((await i.get('works?assoc=youth&month=2027-01')).b.filter((x) => x.id === w).length, 1); assert.equal((await i.get('works?assoc=youth&month=2027-02')).b.length, 0);
  let r = await i.patch('works/' + w, { done: true, version: 1 }); assert.ok(!(await yes(i, w))); r = await i.patch('works/' + w, { done: false, version: r.b.version }); assert.ok(await yes(i, w)); await i.patch('works/' + w, { date: '2027-02-05', version: r.b.version }); assert.ok(!(await yes(i, w)));
  const f = await a.upload('n.png', Buffer.concat([Buffer.from('89504e47', 'hex'), Buffer.alloc(50)])); await a.post(`designs/${d}/receive`); assert.ok(await yes(a, d)); await a.post(`designs/${d}/deliver`, { id: id(), files: [f.id] }); assert.ok(!(await yes(a, d)));
});
test('الاشتراك ينتهي بالخروج وبانتهاء صلاحيته، وينتقل مع الحساب', async () => {
  await a.post('push', sub('/gone')); await i.post('designs', { id: id(), assoc: 'huda', title: 'ز', content: 'ن', files: [] }); await until(async () => !(await s.db.query("SELECT 1 FROM push_subscriptions WHERE endpoint LIKE '%/gone'")).rowCount);
  await y.post('push', sub('/i')); assert.equal((await s.db.query("SELECT user_id FROM push_subscriptions WHERE endpoint LIKE '%/i'")).rows[0].user_id, 2, 'الجهاز لحساب واحد');
  await y.post('logout'); assert.equal((await s.db.query('SELECT 1 FROM push_subscriptions WHERE user_id = 2')).rowCount, 0);
});
test('الجدولة: يوقظ pg_cron الخادم عند وجود تذكير مستحق فقط', async () => {
  const job = (await s.db.query('SELECT * FROM cron.job')).rows; assert.equal(job.length, 1); assert.equal(job[0].schedule, '* * * * *');
  const n = async () => { await s.db.query('TRUNCATE net.calls'); await s.db.query(job[0].command); return (await s.db.query('SELECT * FROM net.calls')).rows; };
  const hourly = async () => (await s.db.query("SELECT extract(minute FROM now()) = 17 AS x")).rows[0].x; if (await hourly()) return;
  await s.db.query("UPDATE maktab.settings SET value = '0' WHERE key = 'reminder_hour'"); await s.db.query('DELETE FROM maktab.reminders'); assert.equal((await n()).length, 0);
  await s.db.query("INSERT INTO maktab.reminders (item_type, item_id, user_id, kind, remind_on) VALUES ('work', gen_random_uuid(), 1, 'day', (now() AT TIME ZONE 'Asia/Riyadh')::date)");
  const c = await n(); assert.equal(c.length, 1); assert.equal(c[0].url, s.api + '/tick'); assert.equal(c[0].headers['X-Cron'], s.cron);
  await s.db.query("UPDATE maktab.settings SET value = '24' WHERE key = 'reminder_hour'"); assert.equal((await n()).length, 0);
});
