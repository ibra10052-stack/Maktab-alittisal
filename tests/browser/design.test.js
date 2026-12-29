import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { btn, dlg, launch, page, start } from './kit.js';
let s, b, i, y, a; const LOGO = path.join(import.meta.dirname, '../../public/img/icon-192.png'), PDF = { name: 'تقرير الأثر.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 test') };
before(async () => { s = await start(8112); b = await launch(); [i, y, a] = await Promise.all([page(b, s.base, 'احمد'), page(b, s.base, 'مصطفى'), page(b, s.base, 'سالم')]); });
after(async () => { await b.close(); await s.stop(); });
const state = (p, t) => p.locator('.design .dhead .chip').getByText(t, { exact: true }).waitFor(), bg = (p) => p.locator('.design .dhead .chip').first().evaluate((e) => getComputedStyle(e).backgroundColor);
const files = (p, f) => p.locator('input[type=file]').setInputFiles(f);

test('الدورة كاملة من ثلاث جلسات مع رفع متعثر وتعديلين', async () => {
  await i.goto(s.base + '/a/youth/designs'); await i.getByText('لا توجد طلبات').waitFor(); await btn(i, 'طلب تصميم').click(); await dlg(i).getByLabel('عنوان التصميم').fill('بطاقة العيد'); await btn(dlg(i), 'إرسال الطلب').click(); await dlg(i).getByText('أضف نصًا أو مرفقًا').waitFor();
  await dlg(i).getByLabel('المحتوى المكتوب').fill('السطر الأول\n\nالفقرة الثانية'); await files(dlg(i), [LOGO, PDF, { name: 'سيئ.exe', mimeType: 'x', buffer: Buffer.from('MZ') }].map((f) => (typeof f === 'string' ? { name: 'صورة.png', mimeType: 'image/png', buffer: fs.readFileSync(f) } : f)));
  await dlg(i).getByText('نوع الملف غير مدعوم').waitFor(); await btn(dlg(i), 'حذف سيئ.exe').click(); await dlg(i).locator('.files li.ok').nth(1).waitFor(); await btn(dlg(i), 'إرسال الطلب').dblclick(); await i.waitForURL(/designs\/[0-9a-f-]{36}/); await state(i, 'جديد');
  await a.locator('.badge').waitFor(); await a.getByRole('button', { name: /^الإشعارات/ }).click(); await a.locator('.pop').getByText('بطاقة العيد').click(); await state(a, 'جديد'); assert.equal(await a.locator('.content').innerText(), 'السطر الأول\n\nالفقرة الثانية'); await a.reload(); await state(a, 'جديد'); assert.equal(await bg(a), 'rgb(201, 55, 42)');
  assert.equal(await btn(i, 'استلام').count(), 0); assert.equal(await btn(i, 'تسليم').count(), 0); await btn(a, 'استلام').click(); await state(i, 'قيد التنفيذ'); assert.equal(await bg(i), 'rgb(255, 209, 138)');
  await a.route('**/storage/v1/**', (r) => r.abort()); await files(a, { name: 'ناتج ١.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 out') }); await a.getByText('تعذّر الرفع').waitFor(); await btn(a, 'تسليم').click(); await a.getByText('أعد رفع الملف المتعثر أو احذفه').waitFor(); await state(i, 'قيد التنفيذ'); await a.unroute('**/storage/v1/**'); await btn(a, 'إعادة المحاولة').click(); await a.locator('.files li.ok').waitFor(); await btn(a, 'تسليم').click();
  await y.goto(i.url());
  for (const n of [1, 2]) { const p = n === 1 ? i : y; await Promise.all([state(i, 'تم التسليم'), state(y, 'تم التسليم')]); assert.equal(await bg(i), 'rgb(191, 229, 195)'); await btn(p, 'طلب تعديل').click(); await dlg(p).getByLabel('التعديل المطلوب').fill('ملاحظة ' + n); await btn(dlg(p), 'إرسال').click(); await state(a, 'مطلوب تعديل'); await a.locator('.note').first().getByText('ملاحظة ' + n).waitFor(); await files(a, { name: `نسخة ${n + 1}.png`, mimeType: 'image/png', buffer: fs.readFileSync(LOGO) }); await a.locator('.files li.ok').waitFor(); await btn(a, 'تسليم').click(); }
  await state(i, 'تم التسليم'); await i.locator('.old summary').click(); await i.locator('.ver').nth(1).getByText('ناتج ١.pdf').waitFor(); await i.locator('.ver').getByText('ملاحظة 1').waitFor();
  for (const p of [i, y]) { const [d] = await Promise.all([p.waitForEvent('download'), btn(p, 'تنزيل نسخة 3.png').click()]); assert.equal(d.suggestedFilename(), 'نسخة 3.png'); assert.equal(fs.statSync(await d.path()).size, fs.statSync(LOGO).size); }
  await y.getByRole('button', { name: /^الإشعارات/ }).click(); await y.locator('.pop li').getByText('بطاقة العيد').first().waitFor();
});
test('سالم: البطاقات تفتح التصاميم وحدها، وقائمة وتقويم', async () => {
  await y.goto(s.base + '/a/huda/designs'); await btn(y, 'طلب تصميم').click(); await dlg(y).getByLabel('عنوان التصميم').fill('دعوة'); await dlg(y).getByLabel('المحتوى المكتوب').fill('ن'); await dlg(y).locator('.datebtn').click(); await dlg(y).locator('.md').nth(20).click(); await btn(dlg(y), 'إرسال الطلب').click(); await state(y, 'جديد');
  await a.goto(s.base + "/"); await a.locator('.cards a').nth(1).click(); await a.locator('.dlist').getByText('دعوة').waitFor(); assert.equal(await a.locator('.tabs').count(), 0); assert.equal(await btn(a, 'طلب تصميم').count(), 0); await btn(a, 'تقويم').click(); await a.locator('.grid .work').getByText('دعوة').waitFor(); await a.goto(s.base + '/a/huda'); await a.waitForURL(/huda\/designs/); await a.goto(s.base + '/a/huda/projects'); await a.waitForURL(/huda\/designs/);
  await btn(y, 'تعديل موعد التسليم').click(); await btn(dlg(y), 'إزالة الموعد').click(); await btn(dlg(y), 'حفظ').click(); await y.getByText('بلا موعد').waitFor(); await a.locator('.dlist').getByText('دعوة').waitFor(); assert.equal(await a.locator('.dlist .due .h').count(), 0); assert.deepEqual([...i.errs, ...y.errs, ...a.errs], []);
});

test('أيقونة حذف الطلب: بتأكيد، وتختفي عند سالم ويختفي الطلب من شاشته', async () => {
  await y.goto(s.base + '/a/huda/designs'); await y.locator('.dlist').getByText('دعوة').click(); await state(y, 'جديد'); await a.goto(y.url()); await state(a, 'جديد'); assert.equal(await btn(a, 'حذف الطلب').count(), 0);
  await btn(y, 'حذف الطلب').click(); if (process.env.SHOTS) await y.screenshot({ path: process.env.SHOTS + '/del.png' }); await btn(dlg(y), 'إلغاء').click(); await state(y, 'جديد'); await btn(y, 'حذف الطلب').click(); await btn(dlg(y), 'حذف').click(); await y.getByText('لا توجد طلبات').waitFor(); assert.ok(y.url().endsWith('/a/huda/designs')); await a.getByText('لم يعد هذا الطلب موجودًا').waitFor();
});
