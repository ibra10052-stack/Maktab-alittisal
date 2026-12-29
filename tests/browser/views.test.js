import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { btn, dlg, enter, id, launch, noX, page, PW, sleep, start, team } from './kit.js';
let s, b, api, proj, des; const LONG = 'عنوان طويل جدًا يصف حملة التبرع السنوية وفعالياتها المصاحبة في أحياء المدينة كلها '.repeat(3).trim();
before(async () => {
  s = await start(8113); s.setNow('2027-01-15T12:00:00+03:00'); b = await launch(); api = await team(s); proj = id(); des = id(); await api.i.post('projects', { id: proj, assoc: 'huda', name: LONG.slice(0, 110) });
  const l = []; for (let n = 0; n < 9; n++) l.push(api.i.post('works', { id: id(), assoc: 'huda', project: n % 2 ? proj : undefined, title: n ? 'عمل ' + n : LONG, date: '2027-01-14' }), api.i.post('tasks', { id: id(), assoc: ['youth', 'huda', 'shifa'][n % 3], title: n ? 'مهمة ' + n : LONG, details: '', date: '2027-01-14' }));
  l.push(api.y.post('designs', { id: des, assoc: 'huda', title: LONG, content: LONG + '\n' + 'x'.repeat(300), due: '2027-01-14', files: [] })); await Promise.all(l);
});
after(async () => { await b.close(); await s.stop(); });
const clipped = (p) => p.evaluate(() => [...document.querySelectorAll('.wd,.dual b,.dual i,.mtitle span,.mtitle strong,.btn,.tab,.status,.label,.h,.seg button,.navbtn')].filter((e) => { const r = e.getBoundingClientRect(); if (!r.width || (innerWidth < 800 && e.matches('.top:not(.home) .navbtn'))) return false; const g = document.createRange(); g.selectNodeContents(e); const t = g.getBoundingClientRect(); const box = e.closest('.cell,.md') || e; const q = box.getBoundingClientRect(); return t.width > q.width + 1.5 || t.left < -1 || t.right > innerWidth + 1; }).map((e) => e.className + ':' + e.innerText).slice(0, 5));

for (const [w, h] of [[360, 740], [390, 844], [820, 1180], [1280, 800], [1920, 1080]]) test(`العرض ${w}: بلا تمرير أفقي ولا قص`, { concurrency: true }, async () => {
  const m = w < 800, opt = { viewport: { width: w, height: h }, isMobile: m, hasTouch: m, deviceScaleFactor: 1 }, [i, a] = await Promise.all([page(b, s.base, 'احمد', opt), page(b, s.base, 'سالم', opt)]);
  const check = async (p, n) => { await sleep(150); assert.ok(await noX(p), n); assert.deepEqual(await clipped(p), [], n); };
  await check(i, 'home'); const c = await Promise.all([0, 1, 2].map((k) => i.locator('.cards a').nth(k).boundingBox())); assert.ok(c[0].x > c[1].x && c[1].x > c[2].x && c[0].y === c[2].y && c[0].height === c[1].height); assert.ok((await i.locator('#mycal').boundingBox()).y < h, 'بداية التقويم ظاهرة'); assert.equal(await i.locator('#mycal [data-day]').count(), 31);
  for (const u of ['/a/huda', '/a/huda/projects', '/a/huda/projects/' + proj, '/a/huda/designs', '/a/huda/designs/' + des, '/?m=2027-01']) { await i.goto(s.base + u); await i.locator('.panel').waitFor(); await i.locator('.loading').waitFor({ state: 'detached' }); await check(i, u); }
  assert.equal(await i.locator('.grid .cell').count(), 42, 'ستة صفوف'); const cell = i.locator('[data-day="2027-01-14"]'); if (m) await cell.locator('.cell-bg').click({ position: { x: 12, y: 14 } }); else await cell.locator('.more').click(); assert.equal(await dlg(i).locator('.work').count(), 9); await check(i, 'day'); await btn(dlg(i), 'إضافة مهمة').click(); await check(i, 'form'); const f = await btn(dlg(i), 'حفظ').boundingBox(); assert.ok(f.y + f.height <= h, 'زر الحفظ ظاهر');
  await a.goto(s.base + '/a/huda/designs?v=cal'); await a.locator('.grid').waitFor(); await check(a, 'acal'); await a.goto(s.base + '/a/huda/designs/' + des); await a.locator('.design').waitFor(); await check(a, 'adesign'); assert.deepEqual([...i.errs, ...a.errs], []); await i.context().close(); await a.context().close();
});
test('تاريخ الرياض ثابت على جهازين بتوقيتين متباعدين، والمنتصف يحدّث الشاشة المفتوحة', async () => {
  s.setNow('2027-01-31T23:59:50+03:00'); const [p, q] = await Promise.all(['America/Los_Angeles', 'Pacific/Auckland'].map((timezoneId) => page(b, s.base, 'مصطفى', { timezoneId })));
  for (const x of [p, q]) { await x.locator('.cards a').first().click(); await x.locator('.cell.now[data-day="2027-01-31"]').waitFor(); assert.match(await x.locator('.cell.now').innerText(), /٣١/); }
  for (const x of [p, q]) { await x.locator('.cell.now[data-day="2027-02-01"]').waitFor({ timeout: 40000 }); } s.setNow('2027-01-15T12:00:00+03:00');
});
test('رفض الإذن وعدم الدعم يبقيان الجرس، والتنبيه يظهر من عامل الخدمة', async () => {
  const p = await page(b, s.base, 'احمد'); await p.locator('.user').click(); const sw = p.getByRole('switch'); assert.equal(await sw.getAttribute('aria-checked'), 'false'); await sw.click(); await sleep(600); assert.equal(await sw.getAttribute('aria-checked'), 'false'); await p.getByRole('button', { name: /^الإشعارات/ }).first().click(); await p.locator('.pop li').first().waitFor();
  const c = await b.newContext({ permissions: ['notifications'] }), g = await c.newPage(); await g.goto(s.base + "/"); await g.evaluate(() => navigator.serviceWorker.register('/maktab/sw.js', { scope: '/maktab/' }).then(() => navigator.serviceWorker.ready).then(() => 1)); await sleep(500);
  const cdp = await g.context().newCDPSession(g); let rid; cdp.on('ServiceWorker.workerRegistrationUpdated', (e) => { rid = e.registrations.at(-1)?.registrationId ?? rid; }); await cdp.send('ServiceWorker.enable'); await sleep(300);
  await cdp.send('ServiceWorker.deliverPushMessage', { origin: new URL(s.base).origin, registrationId: rid, data: JSON.stringify({ title: 'مكتب الاتصال', body: 'لديك تذكير', url: '/go/task/x', tag: 't' }) }); let n = []; for (let k = 0; k < 30 && !n.length; k++) { await sleep(100); n = await g.evaluate(async () => (await (await navigator.serviceWorker.ready).getNotifications()).map((x) => [x.title, x.body])); } assert.deepEqual(n, [['مكتب الاتصال', 'لديك تذكير']]);
});
test('النوافذ كاملة والكتابة واسعة، ولوحة المفاتيح لا تغطي زر الحفظ', async () => {
  for (const [width, height] of [[1180, 700], [820, 1100], [390, 780]]) {
    const p = await page(b, s.base, 'احمد', { viewport: { width, height } }); await p.goto(s.base + '/a/youth/projects'); await btn(p, 'إضافة مشروع').click();
    const whole = async (n) => { const r = await dlg(p).evaluate((d) => { const q = d.getBoundingClientRect(), f = d.querySelector('.modal-foot .btn').getBoundingClientRect(), i = d.querySelector('.input').getBoundingClientRect(); return { fit: d.scrollHeight <= d.clientHeight + 1, foot: f.top > i.bottom && f.bottom <= q.bottom, input: i.height, display: getComputedStyle(d).display, bottom: q.bottom }; }); assert.ok(r.foot, n); assert.ok(r.input >= 56, n); assert.equal(r.display, 'block'); return r; };
    assert.ok((await whole('مشروع')).fit); await dlg(p).evaluate((d) => d.style.setProperty('--kb', '320px')); assert.ok((await whole('مع لوحة المفاتيح')).bottom <= height - 319);
    await p.goto(s.base + '/a/youth/designs'); await btn(p, 'طلب تصميم').click(); assert.ok((await dlg(p).locator('textarea').boundingBox()).height >= 220); await p.context().close();
  }
});
test('الآيباد مع لوحة المفاتيح: الخانة الحالية كاملة، والانتقال بين الخانات، وزر الإرسال ظاهر', async () => {
  for (const [width, height, kb] of [[1180, 820, 420], [820, 1180, 380], [390, 780, 330]]) {
    const c = await b.newContext({ locale: 'ar-SA', viewport: { width, height }, hasTouch: true, isMobile: true }); await c.addInitScript(() => { const v = Object.assign(new EventTarget(), { scale: 1, offsetTop: 0, height: innerHeight }); Object.defineProperty(window, 'visualViewport', { value: v }); window.kb = (n) => { v.height = innerHeight - n; v.dispatchEvent(new Event('resize')); }; });
    const p = await c.newPage(); await p.goto(s.base + '/'); await enter(p, 'احمد'); await p.locator('.cards').waitFor(); await p.goto(s.base + '/a/youth/designs'); await btn(p, 'طلب تصميم').click(); const d = dlg(p); await d.locator('.hops button').nth(2).waitFor();
    assert.equal(await p.evaluate(() => document.activeElement.maxLength), 300, 'الخانة الأولى جاهزة للكتابة'); await p.evaluate((n) => window.kb(n), kb); await sleep(150);
    const seen = async (sel) => { await sleep(120); const [x, h, f] = await Promise.all([d.locator(sel).boundingBox(), d.locator('.modal-head').boundingBox(), d.locator('.modal-foot').boundingBox()]); assert.ok(x.y >= h.y + h.height && x.y + x.height <= f.y + 1 && f.y + f.height <= height - kb + 1, JSON.stringify({ sel, width, x, h, f })); };
    await seen('input.input'); await p.keyboard.type('عنوان'); await p.keyboard.press('Enter'); assert.equal(await p.evaluate(() => document.activeElement.tagName), 'TEXTAREA'); await p.keyboard.type('سطر '.repeat(12)); for (let n = 0; n < 14; n++) await p.keyboard.press('Enter'); await seen('textarea');
    if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/kb-${width}.png` });
    await btn(d, 'الخانة السابقة').tap(); assert.equal(await p.evaluate(() => document.activeElement.value), 'عنوان'); await seen('input.input'); await btn(d, 'الخانة التالية').tap(); await btn(d, 'الخانة التالية').tap(); await d.locator('.picker').waitFor(); await p.evaluate(() => window.kb(0)); await sleep(150); assert.equal(await p.evaluate(() => document.activeElement.matches('input,textarea')), false, 'تنغلق لوحة المفاتيح مع التقويم');
    if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/date-${width}.png` });
    await d.locator('.md').nth(20).tap(); assert.ok(await d.locator('.datebtn:not(.none)').count()); await btn(d, 'إلغاء').tap(); await d.waitFor({ state: 'hidden' }); await c.close();
  }
});
test('الآيباد: زر التفعيل يدل على الشاشة الرئيسية، ويختفي بعد إخفائه', async () => {
  const c = await b.newContext({ locale: 'ar-SA', viewport: { width: 1180, height: 820 } }); await c.addInitScript(() => { delete window.PushManager; Object.defineProperty(navigator, 'platform', { get: () => 'MacIntel' }); Object.defineProperty(navigator, 'maxTouchPoints', { get: () => 5 }); });
  const p = await c.newPage(); await p.goto(s.base + '/'); await enter(p, 'مصطفى'); await btn(p, 'تفعيل الإشعارات').click(); assert.equal(await dlg(p).locator('.steps li').count(), 4); await btn(dlg(p), 'إغلاق').click(); await btn(p, 'إخفاء').click(); assert.equal(await btn(p, 'تفعيل الإشعارات').count(), 0); await p.reload(); await p.locator('.cards').waitFor(); await sleep(300); assert.equal(await btn(p, 'تفعيل الإشعارات').count(), 0); await c.close();
});
test('كلمة المرور من قائمة الحساب، ولا نصوص دخيلة أو أزرار بلا صلاحية', async () => {
  const p = await page(b, s.base); const t = await p.locator('body').innerText(); for (const w of ['احمد', 'مصطفى', 'سالم', 'تسجيل جديد']) assert.ok(!t.includes(w)); assert.equal(await p.locator('html').getAttribute('lang'), 'ar-SA'); await p.getByLabel('اسم المستخدم').fill('سالم'); await p.locator('#pw').fill('x'); await btn(p, 'تسجيل الدخول').click(); await p.getByText('تحقق من اسم المستخدم وكلمة المرور').waitFor();
  const a = await page(b, s.base, 'سالم'); await a.locator('.user').click(); await btn(a, 'تغيير كلمة المرور').click(); await dlg(a).getByLabel('كلمة المرور الحالية').fill(PW); await dlg(a).getByLabel('كلمة المرور الجديدة').fill('ammar-new-1'); await dlg(a).getByLabel('تأكيد كلمة المرور').fill('ammar-new-1'); await btn(dlg(a), 'حفظ').click(); await a.getByText('تغيّرت كلمة المرور').waitFor();
  assert.ok(await a.evaluate(() => document.fonts.check('20px Zain'))); const js = await (await fetch(new URL(await a.locator('script[src]').getAttribute('src'), s.base))).text(); for (const w of ['بارع', 'قصة أثر', 'خاص بالمدير', 'اضغط هنا', 'INITIAL_PASSWORD', 'service_role']) assert.ok(!js.includes(w), w);
});
