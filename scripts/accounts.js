// يطبع أوامر SQL تُنفَّذ مرة واحدة في Supabase. لا تُحفظ مخرجاته في المستودع.
//   TEAM='[["اسم المستخدم","الاسم الظاهر","director"],[…,"assistant"],[…,"designer"]]' INITIAL_PASSWORD=… node scripts/accounts.js setup
//   NEW_PASSWORD=… node scripts/accounts.js reset <اسم المستخدم>
//   INITIAL_PASSWORD=… node scripts/accounts.js add <اسم المستخدم> <الاسم الظاهر>   (حساب طلب التصاميم)
import fs from 'node:fs';
import { hashPassword } from '../server/db.js';
const q = (v) => `'${String(v).replaceAll("'", "''")}'`, [mode, name, shown] = process.argv.slice(2);
export async function setup({ team, password, origin, fn }) {
  const rows = [];
  for (const [n, [user, shown, role]] of team.entries()) rows.push(`(${n + 1}, ${q(user)}, ${q(shown)}, ${q(role)}, ${q(await hashPassword(password))})`);
  return `INSERT INTO maktab.users (id, username, display_name, role, password_hash)
SELECT * FROM (VALUES ${rows.join(',\n')}) v (id, username, display_name, role, password_hash) WHERE NOT EXISTS (SELECT 1 FROM maktab.users);
INSERT INTO maktab.settings VALUES ('site_origin', ${q(origin)}), ('function_url', ${q(fn)}) ON CONFLICT (key) DO UPDATE SET value = excluded.value;\n`;
}
export const add = async (user, shown, password) => `INSERT INTO maktab.users (id, username, display_name, role, password_hash) VALUES (4, ${q(user)}, ${q(shown)}, 'requester', ${q(await hashPassword(password))}) ON CONFLICT DO NOTHING;\n`;
if (import.meta.main) {
  const e = process.env;
  if (mode === 'setup' && e.TEAM && e.INITIAL_PASSWORD && e.SITE_ORIGIN) {
    const c = JSON.parse(fs.readFileSync(new URL('../site.config.json', import.meta.url), 'utf8'));
    process.stdout.write(await setup({ team: JSON.parse(e.TEAM), password: e.INITIAL_PASSWORD, origin: e.SITE_ORIGIN, fn: c.supabase + '/functions/v1/api' }));
  } else if (mode === 'reset' && name && (e.NEW_PASSWORD || '').length >= 8) {
    process.stdout.write(`UPDATE maktab.users SET password_hash = ${q(await hashPassword(e.NEW_PASSWORD))}, password_changed_at = now() WHERE username = ${q(name)};
DELETE FROM maktab.sessions WHERE user_id = (SELECT id FROM maktab.users WHERE username = ${q(name)});\n`);
  } else if (mode === 'add' && name && shown && e.INITIAL_PASSWORD) { process.stdout.write(await add(name, shown, e.INITIAL_PASSWORD));
  } else { console.error('راجع التعليمات أعلى الملف'); process.exitCode = 1; }
}
