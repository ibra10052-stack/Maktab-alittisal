import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { Client, id, PW, sleep, start, team, until } from './kit.js';
let s, i, y, a, k;
before(async () => { s = await start(8101); ({ i, y, a, k } = await team(s)); });
after(async () => { for (const c of [i, y, a, k]) c.close(); await s.stop(); });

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
test('المهام الخاصة: مهمة المدير ممنوعة عن مصطفى وسالم قراءةً وكتابةً وتحديثًا فوريًا وفي الجرس', async () => {
  await y.listen(); await a.listen(); await i.listen();
  const t = { id: id(), assoc: 'huda', title: 'سرّي جدًا', details: 'تفاصيل', date: '2020-01-05' };
  assert.equal((await i.post('tasks', t)).s, 200);
  await until(() => i.saw('tasks'));
  for (const c of [y, a]) {
    for (const r of [await c.get('tasks?year=2020'), await c.get('tasks?month=2020-01'), await c.get('tasks/' + t.id), await c.patch('tasks/' + t.id, { title: 'x', version: 1 }), await c.del(`tasks/${t.id}?version=1`), ...(c === a ? [await c.post('tasks', { ...t, id: id() })] : []), await c.post('tasks', t), await c.get('works/' + t.id), await c.get('designs/' + t.id), await c.get('projects/' + t.id)]) { assert.ok([403, 404].includes(r.s) || (c === y && r.s === 200 && Array.isArray(r.b) && !r.b.length), String(r.s)); assert.ok(!JSON.stringify(r.b).includes('سرّي')); }
    const b = await c.get('bell'); assert.ok(!JSON.stringify(b.b).includes('سرّي')); assert.equal(b.b.late.filter((x) => x.type === 'task').length, 0);
  }
  await sleep(300); assert.ok(!y.saw('tasks') && !a.saw('tasks')); assert.ok(!JSON.stringify([y.events, a.events]).includes(t.id));
  assert.equal((await i.get('bell')).b.late.filter((x) => x.id === t.id).length, 1);
  assert.equal((await i.get('works?assoc=huda&month=2020-01')).b.length, 0, 'لا تُنسخ إلى الخطة');
});
test('تقويم مصطفى له وحده: لا يراه المدير ولا غيره، ولا يصل إليهم بث ولا جرس', async () => {
  i.events.length = 0; const t = { id: id(), assoc: 'youth', title: 'خاص بمصطفى', details: 'س', date: '2020-03-05' }; assert.equal((await y.post('tasks', t)).s, 200); await until(() => y.saw('tasks')); assert.deepEqual((await y.get('tasks?month=2020-03')).b.map((x) => x.id), [t.id]);
  for (const c of [i, a, k]) { for (const r of [await c.get('tasks?month=2020-03'), await c.get('tasks/' + t.id), await c.patch('tasks/' + t.id, { done: true, version: 1 }), await c.del(`tasks/${t.id}?version=1`), await c.post('tasks', t), await c.get('bell')]) assert.ok(!/مصطفى"|خاص بمصطفى/.test(JSON.stringify(r.b)) && !JSON.stringify(r.b).includes(t.id)); } await sleep(300); assert.ok(!i.saw('tasks'));
  assert.equal((await y.get('bell')).b.late.filter((x) => x.id === t.id).length, 1); const m = await y.patch('tasks/' + t.id, { done: true, version: 1 }); assert.equal(m.b.done, true); assert.equal((await y.del(`tasks/${t.id}?version=${m.b.version}`)).s, 200);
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
  const his = (await s.db.query("SELECT 'maktab:' || channel AS c FROM sessions WHERE user_id IN (1, 2)")).rows.map((r) => r.c), priv = s.sb.log.sent.filter((m) => m.payload.topics?.includes('tasks')); assert.ok(priv.length && his.includes(ch[0])); assert.ok(priv.every((m) => his.includes(m.topic)));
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
test('خالد: قسم التصاميم كاملًا، ولا خطط ولا مشاريع ولا مهام خاصة، في الخادم والقاعدة', async () => {
  const w = { id: id(), assoc: 'huda', title: 'عمل سري', date: '2027-04-01' }, p = { id: id(), assoc: 'huda', name: 'مشروع سري' }, t = { id: id(), assoc: 'huda', title: 'مهمة سرية', details: '', date: '2020-02-02' }; await i.post('works', w); await i.post('projects', p); await i.post('tasks', t); await k.listen();
  for (const r of [await k.get('works?assoc=huda&month=2027-04'), await k.get('works/' + w.id), await k.post('works', { ...w, id: id() }), await k.patch('works/' + w.id, { done: true, version: 1 }), await k.del(`works/${w.id}?version=1`), await k.get('projects?assoc=huda'), await k.get('projects/' + p.id), await k.post('projects', { ...p, id: id() }), await k.patch('projects/' + p.id, { name: 'x', version: 1 }), await k.del(`projects/${p.id}?version=1&works=0`), await k.get('tasks?month=2020-02'), await k.get('tasks/' + t.id), await k.post('tasks', { ...t, id: id() }), await k.patch('tasks/' + t.id, { done: true, version: 1 }), await k.del(`tasks/${t.id}?version=1`)]) { assert.ok([403, 404].includes(r.s), String(r.s)); assert.ok(!/سري/.test(JSON.stringify(r.b))); }
  assert.ok(!/سري/.test(JSON.stringify((await k.get('bell')).b))); await i.patch('works/' + w.id, { title: 'عمل سري ٢', version: 1 }); await i.patch('tasks/' + t.id, { title: 'مهمة سرية ٢', version: 1 }); await sleep(300); assert.ok(!k.saw('works:huda') && !k.saw('tasks') && !k.saw('projects:huda'));
  await s.db.query('BEGIN'); await s.db.query('SET LOCAL ROLE maktab_app'); await s.db.query("SELECT set_config('app.uid','4',true)"); for (const x of ['works', 'projects', 'private_tasks']) assert.equal((await s.db.query('SELECT 1 FROM ' + x)).rowCount, 0); await s.db.query('ROLLBACK');
  const old = { id: id(), assoc: 'youth', title: 'طلب المدير', content: 'ن', files: [] }; await i.post('designs', old); assert.equal((await k.get('designs/' + old.id)).s, 200);
  const D = 'designs/' + id(), f = await k.upload('م.pdf', Buffer.from('%PDF-1.4 x')); assert.equal((await k.post('designs', { id: D.slice(8), assoc: 'shifa', title: 'طلبي', content: '', files: [f.id] })).b.requester, 'خالد'); assert.ok((await a.get('bell')).b.list.some((n) => n.kind === 'design_new' && n.title === 'طلبي')); assert.equal((await k.post(D + '/receive')).s, 403);
  assert.equal((await k.patch(D, { due: '2027-05-05', version: 1 })).s, 200); await a.post(D + '/receive'); const g = await a.upload('ن.pdf', Buffer.from('%PDF-1.4 y')); assert.equal((await k.post(D + '/deliver', { id: id(), files: [f.id] })).s, 403); await a.post(D + '/deliver', { id: id(), files: [g.id] });
  assert.ok((await k.get('bell')).b.list.some((n) => n.kind === 'design_delivered')); assert.equal((await k.file(g.id)).s, 200); assert.equal((await k.post(D + '/revise', { id: id(), note: 'عدّل' })).b.status, 'revision'); assert.equal((await k.del(`${D}?version=${(await k.get(D)).b.version}`)).s, 200); assert.equal((await i.get(D)).s, 404);
  const all = (await a.get('designs')).b; assert.ok(all.length && all.every((d) => d.assoc)); assert.equal((await k.get('designs')).b.length, all.length);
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
  const h = (await s.db.query('SELECT password_hash FROM users')).rows.map((r) => r.password_hash); assert.equal(new Set(h).size, 4); assert.ok(h.every((x) => x.startsWith('scrypt$'))); assert.ok(!s.log().includes(PW));
});
