import { chromium } from 'playwright';
import { PW } from '../kit.js';
export * from '../kit.js';
export const launch = () => chromium.launch({ executablePath: process.env.CHROME || undefined });
export async function page(b, base, name, opt = {}) {
  const c = await b.newContext({ viewport: { width: 1280, height: 900 }, locale: 'ar-SA', ...opt }), p = await c.newPage(); p.errs = [];
  p.setDefaultTimeout(7000);
  p.on('pageerror', (e) => p.errs.push(e.message)); await p.goto(base + '/'); if (name) await enter(p, name); return p;
}
export async function enter(p, name) { await p.getByLabel('اسم المستخدم').fill(name); await p.locator('#pw').fill(PW); await p.getByRole('button', { name: 'تسجيل الدخول' }).click(); await p.locator('.homehead').waitFor(); }
export const btn = (p, name, exact = true) => p.getByRole('button', { name, exact });
export const dlg = (p) => p.locator('dialog[open]').last();
export const noX = (p) => p.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
