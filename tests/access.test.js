import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { Client, id, PW, sleep, start, team, until } from './kit.js';
let s, i, y, a;
before(async () => { s = await start(8101); ({ i, y, a } = await team(s)); });
after(async () => { for (const c of [i, y, a]) c.close(); await s.stop(); });

test('الدخول: الأسماء الثلاثة كما هي، والخطأ موحّد', async () => {
  for (const n of ['احمد', 'مصطفى', 'سالم', ' سالم ']) assert.equal((await new Client(s, '1.1.1.1').login(n)).s, 200, n);
  for (const [n, p] of [['أحمد', PW], ['مصطفي', PW], ['احمد', 'خطأ'], ['غيره', PW], ['', '']]) { const r = await new Client(s, '1.1.1.2').login(n, p); assert.equal(r.s, 401); assert.equal(r.b.error, 'login'); }
  assert.equal((await new Client(s).get('me')).s, 401);
});
test('حدّ التخمين يصمد أمام الطلبات المتزامنة ولا يعطل جهازًا آخر', async () => {
  const c = new Client(s, '2.2.2.2'), r = await Promise.all(Array.from({ length: 20 }, () => c.login('سالم', 'x')));
  assert.equal(r.filter((x) => x.s === 401).length, 8); assert.equal((await c.login('سالم')).s, 429);
  assert.equal((await new Client(s, '2.2.2.3').login('سالم')).s, 200);
});
test('لا أثر لدور يرسله المتصفح، ولا طلب من أصل خارجي', async () => {
  assert.equal((await a.post('works', { id: id(), assoc: 'youth', title: 'س', date: '2027-01-01', role: 'director', user: 1 })).s, 403);
  assert.equal((await i.raw('POST', 'logout', { body: '{}', headers: { 'content-type': 'application/json', origin: 'https://evil.example' } })).status, 403);
  assert.equal((await i.raw('OPTIONS', 'me', { headers: { origin: 'https://evil.example' } })).status, 403);
  const own = await i.raw('OPTIONS', 'me', { headers: { origin: new URL(s.base).origin } }); assert.equal(own.status, 204); assert.equal(own.headers.get('access-control-allow-origin'), new URL(s.base).origin); assert.match(own.headers.get('access-control-allow-headers'), /x-session/);
  assert.equal((await i.get('me')).s, 200, 'الجلسة باقية');
});
test('المهام الخاصة: ممنوعة عن مصطفى وسالم قراءةً وكتابةً وتحديثًا فوريًا وفي الجرس', async () => {
  await y.listen(); await a.listen(); await i.listen();
  const t = { id: id(), assoc: 'huda', title: 'سرّي جدًا', details: 'تفاصيل', date: '2020-01-05' };
  assert.equal((await i.post('tasks', t)).s, 200);
  await until(() => i.saw('tasks'));
  for (const c of [y, a]) {
    for (const r of [await c.get('tasks?year=2020'), await c.get('tasks?month=2020-01'), await c.get('tasks/' + t.id), await c.patch('tasks/' + t.id, { title: 'x', version: 1 }), await c.del(`tasks/${t.id}?version=1`), await c.post('tasks', { ...t, id: id() }), await c.post('tasks', t), await c.get('works/' + t.id), await c.get('designs/' + t.id), await c.get('projects/' + t.id)]) { assert.ok([403, 404].includes(r.s), String(r.s)); assert.ok(!JSON.stringify(r.b).includes('سرّي')); }
    const b = await c.get('bell'); assert.ok(!JSON.stringify(b.b).includes('سرّي')); assert.equal(b.b.late.filter((x) => x.type === 'task').length, 0);
  }
  await sleep(300); assert.ok(!y.saw('tasks') && !a.saw('tasks')); assert.ok(!JSON.stringify([y.events, a.events]).includes(t.id));
  assert.equal((await i.get('bell')).b.late.filter((x) => x.id === t.id).length, 1);
  assert.equal((await i.get('works?assoc=huda&month=2020-01')).b.length, 0, 'لا تُنسخ إلى الخطة');
});
test('العزل مفروض داخل القاعدة نفسها', async () => {
  await s.db.query('BEGIN'); await s.db.query('SET LOCAL ROLE maktab_app');
  const n = async (uid, q) => { await s.db.query("SELECT set_config('app.uid',$1,true)", [uid]); return (await s.db.query(q)).rowCount; };
  assert.equal(await n('1', 'SELECT 1 FROM private_tasks'), 1);
  for (const u of ['2', '3', '']) assert.equal(await n(u, 'SELECT 1 FROM private_tasks'), 0);
  for (const q of ['SELECT password_hash FROM users', 'SELECT * FROM sessions', 'SELECT * FROM settings', 'INSERT INTO notifications (user_id,kind,item_type,item_id,created_at) VALUES (1,\'x\',\'work\',gen_random_uuid(),now())']) { await s.db.query('SAVEPOINT x'); await assert.rejects(s.db.query(q), /permission denied/); await s.db.query('ROLLBACK TO x'); }
  await s.db.query('ROLLBACK');
});
test('البث: أسماء ما تغيّر فقط، وقناة عشوائية لكل جلسة لا تتشاركها الحسابات', async () => {
  const ch = await Promise.all([i, y, a].map(async (c) => (await c.get('me')).b.live.channel)); assert.equal(new Set(ch).size, 3); assert.ok(ch.every((x) => /^maktab:[\w-]{43}$/.test(x)));
  assert.ok(s.sb.log.sent.length); for (const m of s.sb.log.sent) assert.ok(Object.keys(m.payload).every((k) => k === 'topics' || k === 'out') && (m.payload.topics || []).every((t) => /^(works|projects|designs):(youth|huda|shifa)$|^tasks$|^bell$/.test(t)));
  const his = (await s.db.query("SELECT 'maktab:' || channel AS c FROM sessions WHERE user_id = 1")).rows.map((r) => r.c), priv = s.sb.log.sent.filter((m) => m.payload.topics?.includes('tasks')); assert.ok(priv.length && his.includes(ch[0])); assert.ok(priv.every((m) => his.includes(m.topic)));
});
test('أدوار Supabase العامة لا ترى المخطط، ونداء التذكيرات بسرّه وحده', async () => {
  for (const q of ['SELECT * FROM maktab.users', 'SELECT * FROM maktab.private_tasks', 'SELECT maktab.wake()']) { await s.db.query('BEGIN'); await s.db.query('SET LOCAL ROLE anon'); await assert.rejects(s.db.query(q), /permission denied/); await s.db.query('ROLLBACK'); }
  assert.equal((await s.db.query("SELECT 1 FROM pg_tables WHERE schemaname = 'maktab' AND NOT rowsecurity")).rowCount, 0); assert.equal((await s.db.query('SELECT public FROM storage.buckets')).rows[0].public, false);
  for (const h of [{}, { 'x-cron': 'x' }]) assert.equal((await fetch(s.api + '/tick', { method: 'POST', headers: h })).status, 404);
});
test('سالم لا يصل إلى الخطط والمشاريع ولا ينشئ طلبًا', async () => {
  const p = { id: id(), assoc: 'youth', name: 'م' }; await i.post('projects', p);
  for (const r of [await a.get('works?assoc=youth&month=2027-01'), await a.get('projects?assoc=youth'), await a.get('projects/' + p.id), await a.patch('projects/' + p.id, { name: 'x', version: 1 }), await a.post('projects', { ...p, id: id() }), await a.post('designs', { id: id(), assoc: 'youth', title: 'ط', content: 'ن', files: [] })]) assert.equal(r.s, 403);
});
test('تسجيل الخروج يقطع التحديثات وينهي الجلسة وحدها', async () => {
  const c = new Client(s, '3.3.3.3'), d = new Client(s, '3.3.3.4'); await c.login('مصطفى'); await d.login('مصطفى'); await c.listen(); await d.listen();
  await c.post('logout'); await until(() => c.events.some((e) => e.out)); assert.ok(!d.events.length);
  assert.equal((await c.get('me')).s, 401); assert.equal((await d.get('me')).s, 200); c.close(); d.close();
});
test('تغيير كلمة المرور مستقل، يلغي الجلسات الأخرى، ولا يعود بعد إعادة التشغيل', async () => {
  const other = new Client(s, '4.4.4.4'); await other.login('احمد');
  assert.equal((await i.post('password', { current: 'خطأ', next: 'new-secret-1' })).b.error, 'current');
  assert.equal((await i.post('password', { current: PW, next: '123' })).b.error, 'short');
  assert.equal((await i.post('password', { current: PW, next: 'new-secret-1' })).s, 200);
  assert.equal((await i.get('me')).s, 200); assert.equal((await other.get('me')).s, 401);
  await s.restart(); await s.seed('another-pass');
  assert.equal((await i.get('me')).s, 200, 'الجلسة تبقى بعد إعادة النشر');
  assert.equal((await new Client(s, '5.5.5.1').login('احمد')).s, 401); assert.equal((await new Client(s, '5.5.5.1').login('احمد', 'new-secret-1')).s, 200);
  assert.equal((await new Client(s, '5.5.5.2').login('مصطفى')).s, 200); assert.equal((await new Client(s, '5.5.5.2').login('سالم')).s, 200);
  const h = (await s.db.query('SELECT password_hash FROM users')).rows.map((r) => r.password_hash); assert.equal(new Set(h).size, 3); assert.ok(h.every((x) => x.startsWith('scrypt$'))); assert.ok(!s.log().includes(PW));
});
