import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { id, sleep, start, team, until, Client } from './kit.js';
let s, i, y, a;
const PNG = Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), Buffer.alloc(3000, 7)]);
before(async () => { s = await start(8102); ({ i, y, a } = await team(s)); });
after(async () => { y.close(); await s.stop(); });
const plan = async (c, m, x = 'youth', p) => (await c.get(`works?assoc=${x}&month=${m}${p ? '&project=' + p : ''}`)).b;

test('مثال بارع: سجل واحد في عرضين، والنقل عبر نهاية السنة', async () => {
  const p = { id: id(), assoc: 'youth', name: 'بارع' }, twin = { id: id(), assoc: 'huda', name: 'بارع' };
  await i.post('projects', p); await y.post('projects', twin); await y.listen();
  const q = (await i.post('works', { id: id(), assoc: 'youth', project: p.id, title: 'قصة أثر', date: '2026-12-31' })).b;
  await i.post('works', { id: id(), assoc: 'youth', title: 'منشور الجمعة', date: '2026-12-31' });
  await until(() => y.saw('works:youth'));
  assert.deepEqual((await plan(y, '2026-12')).map((w) => [w.title, w.project]), [['قصة أثر', 'بارع'], ['منشور الجمعة', null]]);
  assert.deepEqual((await plan(y, '2026-12', 'youth', p.id)).map((w) => w.title), ['قصة أثر']);
  const m = await y.patch('works/' + q.id, { date: '2027-01-02', version: q.version }); assert.equal(m.s, 200);
  assert.equal((await plan(i, '2026-12')).length, 1); assert.equal((await plan(i, '2027-01')).length, 1); assert.equal((await plan(i, '2027-01', 'youth', p.id)).length, 1);
  assert.equal((await plan(i, '2027-01', 'huda')).length, 0); assert.equal((await plan(i, '2027-01', 'huda', twin.id)).length, 0);
  assert.equal((await i.post('works', { id: id(), assoc: 'huda', project: p.id, title: 'خلط', date: '2027-01-01' })).s, 404);
  await i.patch('projects/' + p.id, { name: 'بارع الجديد', version: 1 }); assert.equal((await plan(y, '2027-01'))[0].project, 'بارع الجديد'); assert.equal((await y.get('projects/' + twin.id)).b.name, 'بارع');
  const stale = await i.del(`projects/${p.id}?version=2&works=0`); assert.equal(stale.s, 409); assert.equal(stale.b.data.works, 1);
  assert.equal((await i.del(`projects/${p.id}?version=2&works=1`)).s, 200); assert.equal((await plan(y, '2027-01')).length, 0);
});
test('تعارض النسخ والنقر المزدوج والحفظ المتزامن', async () => {
  const w = { id: id(), assoc: 'shifa', title: 'عمل', date: '2027-03-01' };
  const r = await Promise.all([i.post('works', w), i.post('works', w), i.post('works', w)]); assert.ok(r.every((x) => x.s === 200)); assert.equal((await plan(i, '2027-03', 'shifa')).length, 1);
  assert.equal((await y.get('bell')).b.list.filter((n) => n.item_id === w.id).length, 1);
  const e = await Promise.all([i.patch('works/' + w.id, { title: 'أ', version: 1 }), y.patch('works/' + w.id, { title: 'ب', version: 1 })]);
  assert.deepEqual(e.map((x) => x.s).sort(), [200, 409]); const lost = e.find((x) => x.s === 409); assert.equal(lost.b.data.version, 2); assert.ok(['أ', 'ب'].includes(lost.b.data.title));
  assert.equal((await i.del(`works/${w.id}?version=1`)).s, 409);
  for (const bad of [{ title: '  ' }, { title: 'س', date: '2027-02-29' }, { title: 'س', date: 'x' }]) assert.equal((await i.post('works', { ...w, id: id(), ...bad })).s, 422);
});
test('دورة التصميم كاملة بملفاتها ونسختين معدلتين', async () => {
  const f1 = await i.upload('صورة ١.png', PNG), f2 = await i.upload('تقرير.pdf', Buffer.from('%PDF-1.7\n' + 'x'.repeat(2500000))); assert.equal(f1.s, 200); assert.equal(f2.s, 200);
  assert.equal((await i.upload('خبيث.png', Buffer.from('<html>'))).s, 415); assert.equal((await i.upload('a.exe', Buffer.from('MZ'))).s, 415); assert.equal((await i.upload('a.html', Buffer.from('<b>'))).s, 415);
  assert.equal((await y.get('files/' + f1.id)).s, 404, 'مسودة الرفع لصاحبها وحده');
  assert.equal((await i.post('designs', { id: id(), assoc: 'youth', title: 'فارغ', content: ' ', files: [] })).s, 422);
  assert.equal((await y.post('designs', { id: id(), assoc: 'youth', title: 'سرقة', content: '', files: [f1.id] })).s, 422);
  const body = { id: id(), assoc: 'youth', title: 'بطاقة', content: 'سطر\n\nفقرة', files: [f1.id, f2.id] };
  const two = await Promise.all([i.post('designs', body), i.post('designs', body)]); assert.ok(two.every((x) => x.s === 200)); assert.equal((await i.get('designs?assoc=youth')).b.length, 1);
  const D = 'designs/' + body.id, st = async (c = i) => (await c.get(D)).b.status;
  await a.get(D); await a.file(f1.id); await a.post('read', { item: body.id }); let d = (await a.get(D)).b; assert.equal(d.status, 'new'); assert.equal(d.content, body.content); assert.deepEqual(d.files.map((f) => f.name), ['صورة ١.png', 'تقرير.pdf']);
  const g = await a.file(f2.id); assert.equal(g.buf.length, 2500009); assert.match(g.h.get('content-disposition'), /^attachment/);
  for (const c of [i, y]) { assert.equal((await c.post(D + '/receive')).s, 403); assert.equal((await c.post(D + '/deliver', { id: id(), files: [] })).s, 403); }
  const early = await a.upload('ناتج.png', PNG); assert.equal((await a.post(D + '/deliver', { id: id(), files: [early.id] })).s, 409); assert.equal(await st(), 'new');
  assert.equal((await a.post(D + '/receive')).s, 200); assert.equal(await st(y), 'progress'); assert.ok((await i.get('bell')).b.list.some((n) => n.kind === 'design_received'));
  assert.equal((await a.post(D + '/deliver', { id: id(), files: [] })).s, 422); assert.equal((await a.post(D + '/deliver', { id: id(), files: [id()] })).s, 422); assert.equal(await st(), 'progress');
  assert.ok(!(await y.get('bell')).b.list.some((n) => n.kind === 'design_delivered'), 'لا إشعار لتسليم فاشل');
  assert.equal((await i.post(D + '/revise', { id: id(), note: 'مبكر' })).s, 409);
  const names = [];
  for (const n of [1, 2, 3]) {
    const f = n === 1 ? early : await a.upload(`ناتج ${n}.png`, PNG), did = id(); names.push(f.id);
    const r = await Promise.all([a.post(D + '/deliver', { id: did, files: [f.id] }), a.post(D + '/deliver', { id: did, files: [f.id] })]); assert.ok(r.every((x) => x.s === 200)); assert.equal(await st(), 'delivered');
    for (const c of [i, y]) assert.equal((await c.file(f.id)).buf.length, PNG.length);
    if (n < 3) { assert.equal((await a.post(D + '/revise', { id: id(), note: 'x' })).s, 403); assert.equal((await (n === 1 ? i : y).post(D + '/revise', { id: id(), note: 'كبّر الشعار ' + n })).s, 200); d = (await a.get(D)).b; assert.equal(d.status, 'revision'); assert.equal(d.revisions[0].author, n === 1 ? 'أحمد' : 'مصطفى'); }
  }
  d = (await i.get(D)).b; assert.deepEqual(d.deliveries.map((x) => x.seq), [3, 2, 1]); assert.equal(d.revisions.length, 2); assert.equal(d.number, two[0].b.number); assert.equal(d.files.length, 2);
  assert.equal((await a.del('uploads/' + names[0])).s, 200); assert.equal((await i.file(names[0])).s, 200, 'التسليم السابق لا يُحذف');
  assert.equal((await i.del('uploads/' + f1.id)).s, 200); assert.equal((await a.file(f1.id)).s, 200, 'مرفق الطلب لا يُحذف بعد الإرسال');
});
test('الروابط قصيرة، والرفع المبتور أو المبدّل لا يُقبل', async () => {
  const f = await i.upload('x.png', PNG), g = await i.file(f.id); assert.equal(g.s, 200);
  assert.equal((await y.get('files/' + f.id)).s, 404); assert.equal((await new Client(s).get('files/' + f.id)).s, 401);
  assert.equal((await fetch(g.url.replace(/token=.{6}/, 'token=AAAAAA'))).status, 400); assert.equal((await fetch(g.url.split('?')[0])).status, 400);
  assert.equal((await fetch(f.url, { method: 'PUT', body: 'بديل', headers: { 'content-type': 'image/png' } })).status, 409, 'لا يُستبدل بعد اعتماده');
  assert.match((await i.file(f.id)).h.get('content-disposition'), /attachment/); assert.equal((await i.file(f.id, '?view=1')).h.get('content-disposition'), null);
  const fid = id(), big = Buffer.concat([PNG, PNG]); let r = await i.upload('a.png', big, fid, PNG); assert.equal(r.s, 422); assert.equal(r.b.error, 'partial'); assert.equal((await i.get('files/' + fid)).s, 404); assert.ok(!s.sb.objects.has('maktab/' + fid));
  assert.equal((await i.post(`uploads/${fid}/done`)).s, 404); assert.equal((await i.upload('a.png', PNG, fid)).s, 200, 'إعادة المحاولة بالمعرّف نفسه'); assert.equal((await i.upload('a.png', PNG, fid)).s, 200, 'تكرار بلا أثر');
  assert.equal((await y.upload('a.png', PNG, fid)).s, 409, 'معرّف لصاحبه وحده');
  const none = id(); await i.post('uploads/' + none, { name: 'n.png', size: 9 }); assert.equal((await i.post(`uploads/${none}/done`)).b.error, 'partial'); assert.equal((await i.get('files/' + none)).s, 404);
  assert.equal((await i.post('uploads/' + id(), { name: 'n.png', size: 51 * 1024 * 1024 })).s, 413);
  assert.equal((await i.del('uploads/' + fid)).s, 200); assert.ok(!s.sb.objects.has('maktab/' + fid));
  s.setNow(new Date(Date.now() + 26 * 3600000).toISOString()); await until(() => !s.sb.objects.has('maktab/' + f.id)); s.setNow(new Date().toISOString());
});
test('تعديل الموعد يُبلغ سالم ولا يغيّر الحالة، وسالم لا يعدّله', async () => {
  const d = (await y.post('designs', { id: id(), assoc: 'huda', title: 'دعوة', content: 'ن', due: '2027-05-01', files: [] })).b;
  assert.equal((await a.patch('designs/' + d.id, { due: null, version: 1 })).s, 403);
  const r = await i.patch('designs/' + d.id, { due: '2027-05-03', version: 1 }); assert.equal(r.b.status, 'new'); assert.equal(r.b.due, '2027-05-03'); assert.equal((await i.patch('designs/' + d.id, { due: null, version: 1 })).s, 409);
  assert.ok((await a.get('bell')).b.list.some((n) => n.kind === 'design_due' && n.item_id === d.id)); assert.equal((await i.get('works?assoc=huda&month=2027-05')).b.length, 0);
});
test('الإشعارات: إضافة أحمد تصل مصطفى، وإنجاز مصطفى يصل أحمد، ولا يُشعر المنفذ', async () => {
  const w = (await i.post('works', { id: id(), assoc: 'huda', title: 'تقرير', date: '2027-06-01' })).b, has = async (c, k) => (await c.get('bell')).b.list.filter((n) => n.item_id === w.id && n.kind === k).length;
  assert.equal(await has(y, 'work_added'), 1); assert.equal(await has(i, 'work_added'), 0); assert.equal(await has(a, 'work_added'), 0);
  let v = 1; for (const done of [true, false, true]) v = (await y.patch('works/' + w.id, { done, version: v })).b.version; assert.equal(await has(i, 'work_done'), 1); assert.equal(await has(y, 'work_done'), 0);
  const n = (await i.get('bell')).b; await i.post('read', { all: true, upto: Math.max(...n.list.map((x) => x.id)) }); assert.equal((await i.get('bell')).b.unread, 0); assert.ok((await y.get('bell')).b.unread > 0); assert.equal((await plan(i, '2027-06', 'huda'))[0].done, true);
});

test('حذف طلب التصميم: للمديرين وحدهما، ويزيل ملفاته وتنبيهاته، ويرفض النسخة القديمة', async () => {
  const f = await i.upload('مرفق.png', PNG), d = { id: id(), assoc: 'huda', title: 'للحذف', content: 'ن', due: '2027-12-05', files: [f.id] }, D = 'designs/' + d.id; await i.post('designs', d); await a.post(D + '/receive');
  const out = await a.upload('ناتج.png', PNG); await a.post(D + '/deliver', { id: id(), files: [out.id] }); const v = (await i.get(D)).b.version, rows = async (q) => (await s.db.query(q)).rowCount;
  assert.equal((await a.del(`${D}?version=${v}`)).s, 403); assert.equal((await y.del(`${D}?version=${v - 1}`)).s, 409); assert.equal((await i.get(D)).b.files.length, 1); assert.equal((await i.file(f.id)).s, 200);
  y.events.length = 0; assert.equal((await y.del(`${D}?version=${v}`)).s, 200); for (const c of [i, y, a]) { assert.equal((await c.get(D)).s, 404); for (const x of [f.id, out.id]) assert.equal((await c.get('files/' + x)).s, 404); assert.ok(!(await c.get('bell')).b.list.some((n) => n.item_id === d.id)); }
  await until(() => y.saw('designs:huda')); await until(async () => !(await rows(`SELECT 1 FROM maktab.files WHERE id IN ('${f.id}','${out.id}')`)));
  for (const q of ['deliveries WHERE design_id', 'notifications WHERE item_id', 'reminders WHERE item_id']) assert.equal(await rows(`SELECT 1 FROM maktab.${q} = '${d.id}'`), 0); assert.equal((await y.del(`${D}?version=${v}`)).s, 404);
});
