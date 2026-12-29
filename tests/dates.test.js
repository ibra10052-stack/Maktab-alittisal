import test from 'node:test';
import assert from 'node:assert/strict';
import * as D from '../web/src/dates.js';

// بعد ٢٠٢٨ تحيد جداول ICU عن قاعدة أم القرى الفلكية (٣٦٨ من ٥٦٤ شهرًا)، أما الجدول المستخدم فيطابقها في ٥٦٣ من ٥٦٤.
test('يطابق ICU يومًا بيوم من ٢٠٠٠ إلى ٢٠٢٨', () => {
  const f = new Intl.DateTimeFormat('en-u-ca-islamic-umalqura', { day: 'numeric', month: 'numeric', year: 'numeric', timeZone: 'UTC' });
  let diff = 0, n = 0, first;
  for (let i = D.dayNo('2000-01-01'); i <= D.dayNo('2028-12-31'); i++, n++) {
    const p = Object.fromEntries(f.formatToParts(new Date(i * 86400000)).map((x) => [x.type, x.value]));
    const h = D.hijri(D.fromNo(i));
    if (+p.day !== h.d || +p.month !== h.m || parseInt(p.year) !== h.y) { diff++; first ??= [D.fromNo(i), p, h]; }
  }
  assert.equal(diff, 0, JSON.stringify([n, first]));
});
test('تواريخ مرجعية من أم القرى', () => {
  for (const [g, h] of [['1997-12-30', [1418, 9, 1]], ['2024-07-07', [1446, 1, 1]], ['2025-03-01', [1446, 9, 1]], ['2025-06-26', [1447, 1, 1]], ['2026-02-18', [1447, 9, 1]]]) {
    const r = D.hijri(g); assert.deepEqual([r.y, r.m, r.d], h, g);
  }
});
test('الأشهر والسنة الكبيسة والصفوف الستة', () => {
  assert.equal(D.daysIn('2028-02'), 29); assert.equal(D.daysIn('2027-02'), 28);
  assert.equal(D.monthCells('2027-01').length, 42);
  assert.equal(D.monthCells('2026-02').length, 28);
  assert.equal(D.addMonths('2026-12', 1), '2027-01'); assert.equal(D.addMonths('2027-01', -1), '2026-12');
  assert.equal(D.dayName('2026-12-29'), 'الثلاثاء');
  assert.ok(!D.isDate('2027-02-29') && D.isDate('2028-02-29') && !D.isDate('2027-13-01'));
  assert.match(D.hijriRange('2026-06'), /١٤٤٧.*١٤٤٨/);
});
test('يوم الرياض ينقلب عند ٢١:٠٠ عالمي', () => {
  assert.equal(D.riyadhDay(Date.parse('2026-12-31T20:59:59Z')), '2026-12-31');
  assert.equal(D.riyadhDay(Date.parse('2026-12-31T21:00:00Z')), '2027-01-01');
});
