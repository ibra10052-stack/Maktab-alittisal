import process from 'node:process';
import fs from 'node:fs';
const e = process.env;
export const TEST = e.MAKTAB_TEST === '1';
const pick = (many, one) => { try { const o = JSON.parse(e[many]); return o.default || Object.values(o)[0]; } catch { return e[one]; } };
export const cfg = {
  db: e.SUPABASE_DB_URL,
  url: e.SUPABASE_URL,
  secret: pick('SUPABASE_SECRET_KEYS', 'SUPABASE_SERVICE_ROLE_KEY'),
  publicKey: pick('SUPABASE_PUBLISHABLE_KEYS', 'SUPABASE_ANON_KEY'),
  maxFile: 50 * 1024 * 1024,
  sessionDays: 90,
};
// ساعة الاختبار تعمل في بيئة الاختبار وحدها
export const now = () => {
  if (TEST && e.TEST_CLOCK_FILE) { try { return Date.now() + Number(fs.readFileSync(e.TEST_CLOCK_FILE, 'utf8') || 0); } catch { /* بلا إزاحة */ } }
  return Date.now();
};
