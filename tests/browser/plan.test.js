import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { btn, dlg, enter, id, launch, page, sleep, start, team } from './kit.js';
let s, b, i, y, api; const M = '2026-12';
before(async () => { s = await start(8111); s.setNow('2026-12-10T10:00:00+03:00'); b = await launch(); api = await team(s); [i, y] = await Promise.all([page(b, s.base, 'احمد'), page(b, s.base, 'مصطفى')]); });
after(async () => { await b.close(); await s.stop(); });
const card = (p, n) => p.locator('.cards a').nth(n), cell = (p, d) => p.locator(`[data-day="${d}"]`);
async function addWork(p, d, t) { await cell(p, d).locator('.cell-bg').click({ position: { x: 12, y: 14 } }); await dlg(p).getByLabel('عنوان العمل').fill(t); await btn(dlg(p), 'حفظ').click(); await dlg(p).waitFor({ state: 'hidden' }); }

test('البطاقة تفتح الشهر الحالي مباشرة وفوقه الزران، والإضافة داخل خطط المشاريع', async () => {
  for (const p of [i, y]) for (const [n, a] of [[0, 'youth'], [1, 'huda'], [2, 'shifa']]) {
    await p.goto(s.base + "/"); await card(p, n).click(); await p.locator('.grid').waitFor(); assert.equal(new URL(p.url()).pathname, '/maktab/a/' + a);
    assert.deepEqual((await p.locator('.tabs .tab').allInnerTexts()).map((t) => t.trim()), ['التصاميم', 'خطط المشاريع']); assert.equal(await btn(p, 'إضافة مشروع').count(), 0); assert.match(await p.locator('.mtitle strong').innerText(), /ديسمبر ٢٠٢٦/);
    const bb = await Promise.all([0, 1].map((k) => p.locator('.tabs .tab').nth(k).boundingBox())); assert.ok(bb[0].x > bb[1].x);
  }
});
test('مثال بارع من حسابين بتحديث فوري', async () => {
  await i.goto(s.base + '/a/youth/projects'); await y.goto(s.base + '/a/youth'); await btn(i, 'إضافة مشروع').click(); await dlg(i).getByLabel('اسم المشروع').fill('بارع'); await btn(dlg(i), 'حفظ').click();
  await i.waitForURL(/projects\/[0-9a-f-]{36}/); const proj = i.url(); await addWork(i, '2026-12-15', 'قصة أثر');
  await cell(y, '2026-12-15').getByText('قصة أثر').waitFor(); assert.match(await cell(y, '2026-12-15').innerText(), /بارع/);
  await addWork(y, '2026-12-15', 'منشور الجمعة'); await sleep(300); assert.equal(await cell(i, '2026-12-15').locator('.work').count(), 1);
  await cell(y, '2026-12-15').getByText('قصة أثر').click(); await dlg(y).locator('.datebtn').click(); await btn(dlg(y), 'الشهر التالي').click(); await dlg(y).locator('.md').nth(4).click(); await btn(dlg(y), 'حفظ').click();
  await cell(i, '2026-12-15').getByText('قصة أثر').waitFor({ state: 'detached' }); await btn(i, 'الشهر التالي').click(); await i.locator('.work').getByText('قصة أثر').waitFor(); assert.equal(await i.locator('.work').count(), 1);
  await btn(y, 'الشهر التالي').click(); await y.locator('.work .status').click(); await i.locator('.work .status.done').waitFor(); assert.equal(i.url().split('?')[0], proj);
  assert.equal(await btn(y, 'جدول').count(), 0); await y.locator('.work .status.done').waitFor(); await y.reload(); await y.locator('.work .status.done').waitFor();
  await y.locator('.work-title').click(); await btn(dlg(y), 'حذف').click(); await btn(dlg(y), 'إلغاء').click(); assert.equal(await y.locator('.work').count(), 1); await btn(dlg(y), 'حذف').click(); await btn(dlg(y), 'حذف').click(); await i.locator('.work').waitFor({ state: 'detached' });
});
test('الرجوع يستعيد الشهر وموضع التمرير', async () => {
  const w = []; for (let n = 0; n < 24; n++) w.push(api.i.post('works', { id: id(), assoc: 'huda', title: 'عمل ' + n, date: `2027-02-${String(n + 1).padStart(2, '0')}` })); await Promise.all(w);
  await i.goto(s.base + '/a/huda'); await btn(i, 'الشهر التالي').click(); await btn(i, 'الشهر التالي').click(); await i.locator('.work').nth(23).waitFor(); await i.setViewportSize({ width: 1280, height: 600 }); await i.evaluate(() => scrollTo(0, 400)); await sleep(250); const at = await i.evaluate(() => scrollY); assert.ok(at > 250);
  await i.evaluate(() => document.querySelector('.tabs a').click()); await i.getByRole('heading', { name: 'التصاميم' }).waitFor(); await i.goBack(); await i.locator('.work').nth(23).waitFor(); await sleep(400);
  assert.match(i.url(), /m=2027-02/); assert.ok(Math.abs((await i.evaluate(() => scrollY)) - at) < 5);
});
test('التعارض يحفظ إدخال المستخدم ويعرض الأحدث', async () => {
  await i.goto(s.base + '/a/shifa'); await addWork(i, '2026-12-20', 'أصل'); await y.goto(s.base + '/a/shifa'); await y.getByText('أصل').click(); await i.getByText('أصل').click();
  await dlg(i).getByLabel('عنوان العمل').fill('من أحمد'); await btn(dlg(i), 'حفظ').click(); await i.getByText('من أحمد').waitFor(); await dlg(y).getByLabel('عنوان العمل').fill('من مصطفى'); await btn(dlg(y), 'حفظ').click();
  await dlg(y).locator('.clash').getByText('من أحمد').waitFor(); assert.equal(await dlg(y).getByLabel('عنوان العمل').inputValue(), 'من مصطفى'); await btn(dlg(y), 'حفظ تعديلي').click(); await i.getByText('من مصطفى').waitFor();
});
test('انقطاع الشبكة لا يفقد الكتابة، والعودة تجلب ما فات', async () => {
  await i.goto(s.base + '/a/shifa'); await cell(i, '2026-12-22').locator('.cell-bg').click({ position: { x: 12, y: 14 } }); await dlg(i).getByLabel('عنوان العمل').fill('أثناء الانقطاع'); await i.context().setOffline(true); await btn(dlg(i), 'حفظ').click(); await dlg(i).getByText('تعذّر الاتصال').waitFor(); assert.equal(await dlg(i).getByLabel('عنوان العمل').inputValue(), 'أثناء الانقطاع');
  await api.y.post('works', { id: id(), assoc: 'shifa', title: 'فات أحمد', date: '2026-12-23' }); await i.context().setOffline(false); await btn(dlg(i), 'حفظ').dblclick(); await i.getByText('فات أحمد').waitFor(); await i.getByText('أثناء الانقطاع').waitFor(); assert.equal(await i.getByText('أثناء الانقطاع').count(), 1);
});
test('تقويمي في الرئيسية: الشهر الحالي وحده، والتنقل، ومهام بألوانها، وجهاز ثانٍ', async () => {
  const j = await page(b, s.base, 'احمد'); await i.goto(s.base + '/'); const cal = i.locator('#mycal'); assert.ok((await cal.boundingBox()).y < 560); assert.equal(await i.locator('.grid').count(), 1); assert.match(await cal.locator('.mtitle strong').innerText(), /ديسمبر ٢٠٢٦/); assert.equal(await i.locator('[data-day]').count(), 31);
  await btn(i, 'الشهر التالي').click(); await cell(i, '2027-01-31').waitFor(); assert.match(await cal.locator('.mtitle strong').innerText(), /يناير ٢٠٢٧/); await i.reload(); await cell(i, '2027-01-31').waitFor(); await btn(i, 'الشهر السابق').click(); await btn(i, 'الشهر السابق').click(); await cell(i, '2026-11-30').waitFor(); await btn(i, 'اليوم').click(); await cell(i, '2026-12-31').waitFor(); assert.equal(await i.locator('.cards a').count(), 3);
  await cell(i, '2026-12-18').locator('.cell-bg').click({ position: { x: 12, y: 14 } });
  for (const [n, t] of [[0, 'مهمة أ'], [1, 'مهمة ب'], [2, 'مهمة ج']]) { if (n) { await dlg(i).waitFor({ state: 'hidden' }); await cell(i, '2026-12-18').locator('.tile').first().click(); await btn(dlg(i), 'إضافة مهمة').click(); } await dlg(i).getByLabel('عنوان المهمة').fill(t); await dlg(i).locator('.pick label').nth(n).click(); await btn(dlg(i), 'حفظ').click(); await dlg(i).getByLabel('عنوان المهمة').waitFor({ state: 'hidden' }); await cell(i, '2026-12-18').locator('.tile').nth(n).waitFor(); }
  await cell(j, '2026-12-18').locator('.tile').nth(2).waitFor(); for (const x of ['youth', 'huda', 'shifa']) assert.equal(await cell(j, '2026-12-18').locator('.tile.a-' + x).count(), 1, 'الجهاز الثاني'); assert.ok(!(await cell(j, '2026-12-18').innerText()).includes('مهمة'), 'لا كتابة في المربع');
  await cell(i, '2026-12-18').locator('.tile.a-youth').click(); assert.deepEqual((await dlg(i).locator('.opt').allInnerTexts()).map((x) => x.trim()), ['تم', 'حذف', 'تأجيل']); await btn(dlg(i), 'تعديل').click(); await dlg(i).locator('.pick label').nth(2).click(); await dlg(i).locator('.datebtn').click(); await dlg(i).locator('.md').nth(27).click(); await btn(dlg(i), 'حفظ').click();
  await cell(i, '2026-12-28').locator('.tile.a-shifa').click(); await btn(dlg(i), 'تم').click(); await cell(j, '2026-12-28').locator('.tile.a-shifa.is-done').waitFor(); assert.equal(await i.locator('dialog[open]').count(), 0);
  assert.equal((await api.i.get('works?assoc=shifa&month=2026-12')).b.some((w) => w.title.startsWith('مهمة')), false);
  const tid = (await api.i.get('tasks?month=2026-12')).b[0].id; await j.goto(s.base + '/go/task/' + tid); await dlg(j).locator('.opts').waitFor(); assert.match(j.url(), /m=2026-12/);
});
test('بطاقة المهمة: تأجيل وحذف وتصفية، ومربع يزيد بزيادة المهام', async () => {
  const add = (date, assoc, title) => api.i.post('tasks', { id: id(), assoc, title, details: '', date }); await add('2027-03-05', 'huda', 'مؤجلة'); await add('2027-03-05', 'huda', 'محذوفة'); for (let n = 0; n < 5; n++) await add('2027-03-20', n % 2 ? 'youth' : 'shifa', 'كثيرة ' + n);
  await i.goto(s.base + '/?m=2027-03'); const tiles = (d) => cell(i, d).locator('.tile'); await tiles('2027-03-05').nth(1).waitFor(); assert.equal(await tiles('2027-03-05').count(), 2, 'الجمعية نفسها مرتين قطعتان');
  const w = await Promise.all([0, 1].map((n) => tiles('2027-03-05').nth(n).boundingBox())); assert.ok(Math.abs(w[0].width - w[1].width) < 1 && w[0].y === w[1].y);
  await btn(i, /مؤجلة/, false).click(); await btn(dlg(i), 'تأجيل').click(); await btn(dlg(i), 'بعد أسبوع').click(); await tiles('2027-03-12').waitFor(); await tiles('2027-03-12').click(); await btn(dlg(i), 'تأجيل').click(); await btn(dlg(i), 'الشهر التالي').click(); await dlg(i).locator('.md').nth(1).click(); await tiles('2027-03-12').waitFor({ state: 'detached' }); assert.equal((await api.i.get('tasks?month=2027-04')).b[0].date, '2027-04-02');
  await tiles('2027-03-05').click(); await btn(dlg(i), 'حذف').click(); await btn(dlg(i), 'إلغاء').click(); assert.equal(await tiles('2027-03-05').count(), 1); await btn(dlg(i), 'حذف').click(); await btn(dlg(i), 'حذف').click(); await tiles('2027-03-05').waitFor({ state: 'detached' });
  assert.equal(await tiles('2027-03-20').count(), 5); await cell(i, '2027-03-20').locator('.cell-bg').click(); assert.equal(await dlg(i).locator('.work').count(), 5); await btn(dlg(i), 'إغلاق').click(); await i.locator('.legend button').nth(0).click(); assert.equal(await tiles('2027-03-20').count(), 2); await i.locator('.legend button').nth(0).click(); assert.equal(await tiles('2027-03-20').count(), 5);
  await cell(i, '2027-03-22').locator('.cell-bg').click(); await dlg(i).getByLabel('الشرح').fill('نص طويل'); await btn(dlg(i), 'إغلاق').click(); await btn(dlg(i), 'متابعة الكتابة').click(); assert.equal(await dlg(i).getByLabel('الشرح').inputValue(), 'نص طويل'); await btn(dlg(i), 'إغلاق').click(); await dlg(i).getByText('إغلاق دون حفظ؟').waitFor(); await dlg(i).locator('.danger').click(); await i.locator('dialog[open]').first().waitFor({ state: 'detached' });
});
test('الحذف متاح في خطة النشر وفي خطة المشروع', async () => {
  const p = id(); await api.i.post('projects', { id: p, assoc: 'huda', name: 'للحذف' }); await api.i.post('works', { id: id(), assoc: 'huda', project: p, title: 'عمل مشروع', date: '2027-05-05' }); await api.i.post('works', { id: id(), assoc: 'huda', title: 'عمل شهري', date: '2027-05-06' });
  for (const [u, n] of [[`/a/huda/projects/${p}?m=2027-05`, 'عمل مشروع'], ['/a/huda?m=2027-05', 'عمل شهري']]) { await i.goto(s.base + u); await i.locator('.work').getByText(n).click(); await btn(dlg(i), 'حذف').click(); await btn(dlg(i), 'حذف').click(); await i.locator('.work').getByText(n).waitFor({ state: 'detached' }); } assert.equal((await api.i.get('works?assoc=huda&month=2027-05')).b.length, 0);
});
test('النسخة الجديدة تُلتقط عند العودة إلى الموقع، ولا تقطع نافذة مفتوحة', async () => {
  const p = await page(b, s.base, 'مصطفى'); await p.goto(s.base + '/a/youth/projects'); const back = () => p.evaluate(() => { const set = (v) => { Object.defineProperty(document, 'hidden', { value: v, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); }; set(true); const now = Date.now; Date.now = () => now() + 30000; set(false); Date.now = now; });
  await p.evaluate(() => { window.old = 1; }); await back(); await sleep(600); assert.equal(await p.evaluate(() => window.old), 1, 'النسخة نفسها لا تعيد التحميل');
  await p.route((u) => u.pathname === '/maktab/', (r) => r.fulfill({ contentType: 'text/html', body: '<script src="/maktab/assets/app-NEWHASH1.js"></script>' })); await btn(p, 'إضافة مشروع').click(); await back(); await sleep(600); assert.equal(await p.evaluate(() => window.old), 1); await btn(dlg(p), 'إلغاء').click(); await back(); await p.waitForFunction(() => !window.old); await p.locator('.tools h1').waitFor(); assert.deepEqual(p.errs, []); await p.context().close();
});
test('تبديل الحساب على الجهاز نفسه لا يترك أثرًا للتقويم الخاص', async () => {
  const other = await i.context().newPage(); await other.goto(s.base + '/?m=2026-12'); await other.locator('.tile[aria-label*="مهمة ب"]').waitFor(); await i.goto(s.base + '/?m=2026-12'); await i.locator('.tile[aria-label*="مهمة ب"]').waitFor(); await i.locator('.user').click(); await btn(i, 'تسجيل الخروج').click(); await i.locator('#pw').waitFor(); await other.locator('#pw').waitFor(); assert.ok(!(await other.content()).includes('مهمة ب'));
  await i.goto(s.base + "/"); await enter(i, 'مصطفى'); await i.locator('#mycal .grid').waitFor(); await sleep(400); assert.equal(await i.locator('.tile').count(), 0, 'تقويم مصطفى بلا مهام المدير');
  for (let n = 0; n < 3; n++) { await i.goBack().catch(() => {}); await sleep(250); const h = await i.content(); assert.ok(!/مهمة [أبج]/.test(h)); }
  const tid = (await api.i.get('tasks?month=2026-12')).b[0].id; await i.goto(s.base + '/go/task/' + tid); await i.getByText('لم يعد هذا العنصر موجودًا').waitFor(); await i.goto(s.base + '/?m=2026-12'); await i.locator('#mycal .grid').waitFor(); await sleep(300); assert.equal(await i.locator('.tile').count(), 0); await cell(i, '2026-12-09').locator('.cell-bg').click(); await dlg(i).locator('.pick label').nth(1).click(); await dlg(i).getByLabel('عنوان المهمة').fill('موعد مصطفى'); await btn(dlg(i), 'حفظ').click(); await cell(i, '2026-12-09').locator('.tile.a-huda').waitFor(); assert.ok(!(await api.i.get('tasks?month=2026-12')).b.some((x) => x.title === 'موعد مصطفى'));
  const store = await i.evaluate(async () => JSON.stringify([localStorage, sessionStorage, await caches.keys()])); assert.ok(!store.includes('مهمة')); assert.deepEqual([...i.errs, ...y.errs], []);
});
