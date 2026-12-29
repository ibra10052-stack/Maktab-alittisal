// التاريخ نص YYYY-MM-DD مستقل عن الساعة، ولا يمر أبدًا بتوقيت الجهاز.
import { FIRST_YEAR, FIRST_DAY, LENGTHS } from './ummalqura.js';

const DAY = 86400000;
const HM = ['محرم', 'صفر', 'ربيع الأول', 'ربيع الآخر', 'جمادى الأولى', 'جمادى الآخرة', 'رجب', 'شعبان', 'رمضان', 'شوال', 'ذو القعدة', 'ذو الحجة'];
export const GM = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
export const WD = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];

const starts = [];
let acc = FIRST_DAY;
for (let y = 0; y < LENGTHS.length / 3; y++) {
  const b = parseInt(LENGTHS.substr(y * 3, 3), 16);
  for (let m = 0; m < 12; m++) {
    starts.push(acc);
    acc += (b >> (11 - m)) & 1 ? 30 : 29;
  }
}

export const MIN_YEAR = 1980;
export const MAX_YEAR = 2076;
const p2 = (n) => String(n).padStart(2, '0');
export const ar = (v) => String(v).replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[d]);
export const dayNo = (iso) => Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) / DAY;
export const fromNo = (n) => new Date(n * DAY).toISOString().slice(0, 10);
export const addDays = (iso, n) => fromNo(dayNo(iso) + n);
export const weekday = (iso) => (((dayNo(iso) + 4) % 7) + 7) % 7;
export const isDate = (s) => typeof s === 'string' && /^\d{4}-\d\d-\d\d$/.test(s) &&
  +s.slice(0, 4) >= MIN_YEAR && +s.slice(0, 4) <= MAX_YEAR && fromNo(dayNo(s)) === s;
export const isMonth = (s) => typeof s === 'string' && isDate(s + '-01');
export const riyadhDay = (ms) => new Date(ms + 3 * 3600000).toISOString().slice(0, 10);
export const riyadhHour = (ms) => new Date(ms + 3 * 3600000).getUTCHours();
export const riyadhMs = (iso, hour) => dayNo(iso) * DAY + (hour - 3) * 3600000;

export function hijri(iso) {
  const n = dayNo(iso);
  let lo = 0, hi = starts.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (starts[mid] <= n) lo = mid; else hi = mid - 1;
  }
  return { y: FIRST_YEAR + Math.floor(lo / 12), m: (lo % 12) + 1, d: n - starts[lo] + 1, name: HM[lo % 12] };
}

export const daysIn = (ym) => new Date(Date.UTC(+ym.slice(0, 4), +ym.slice(5, 7), 0)).getUTCDate();
export const lastDay = (ym) => `${ym}-${p2(daysIn(ym))}`;
export function monthCells(ym) {
  const n = daysIn(ym), lead = weekday(ym + '-01');
  const out = Array(lead).fill(null);
  for (let d = 1; d <= n; d++) out.push(`${ym}-${p2(d)}`);
  while (out.length % 7) out.push(null);
  return out;
}
export function addMonths(ym, n) {
  const t = +ym.slice(0, 4) * 12 + +ym.slice(5, 7) - 1 + n;
  return `${Math.floor(t / 12)}-${p2((t % 12) + 1)}`;
}
export const monthTitle = (ym) => `${GM[+ym.slice(5, 7) - 1]} ${ar(ym.slice(0, 4))}`;
export function hijriRange(ym) {
  const a = hijri(ym + '-01'), b = hijri(lastDay(ym)), names = [];
  // الشهر الميلادي يغطي شهرين هجريين غالبًا، وثلاثة نادرًا
  let cur = null;
  for (const c of monthCells(ym)) {
    if (!c) continue;
    const h = hijri(c);
    if (h.name !== cur) { names.push(h); cur = h.name; }
  }
  if (a.y === b.y) return `${names.map((h) => h.name).join(' – ')} ${ar(b.y)} هـ`;
  return names.map((h) => `${h.name} ${ar(h.y)}`).join(' – ') + ' هـ';
}
export const longG = (iso) => `${ar(+iso.slice(8))} ${GM[+iso.slice(5, 7) - 1]} ${ar(iso.slice(0, 4))} م`;
export const longH = (iso) => { const h = hijri(iso); return `${ar(h.d)} ${h.name} ${ar(h.y)} هـ`; };
export const dayName = (iso) => WD[weekday(iso)];
