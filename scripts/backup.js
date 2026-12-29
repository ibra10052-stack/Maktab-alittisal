// نسخة كاملة (البيانات والحسابات والملفات) إلى مجلد خاص، واستعادتها إلى مشروع Supabase جديد فارغ.
//   DATABASE_URL=… SUPABASE_URL=… SUPABASE_SECRET=… node scripts/backup.js save <مجلد جديد>
//   المتغيرات نفسها للمشروع الجديد، ثم: node scripts/backup.js restore <المجلد>
// يحتاج أداتي pg_dump وpg_restore بإصدار القاعدة أو أحدث. المجلد يحوي كل شيء، فاحفظه في مكان خاص.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import pg from 'pg';
const [mode, dir] = process.argv.slice(2), { DATABASE_URL: db, SUPABASE_URL: url, SUPABASE_SECRET: key } = process.env;
if (!['save', 'restore'].includes(mode) || !dir || !db || !url || !key) { console.error('راجع التعليمات أعلى الملف'); process.exit(1); }
const H = { apikey: key, Authorization: `Bearer ${key}` }, obj = (id) => `${url}/storage/v1/object/maktab/${id}`, files = path.join(dir, 'files'), dump = path.join(dir, 'data.dump');
const c = new pg.Client(db); await c.connect();
try {
  if (mode === 'save') {
    if (fs.existsSync(dir)) throw new Error('المجلد موجود مسبقًا');
    fs.mkdirSync(files, { recursive: true, mode: 0o700 });
    execFileSync('pg_dump', ['--format=custom', '--schema=maktab', '--no-owner', '--file=' + dump, db], { stdio: 'inherit' });
    const list = (await c.query('SELECT id, size FROM maktab.files WHERE complete')).rows;
    for (const f of list) {
      const r = await fetch(obj(f.id), { headers: H }), b = Buffer.from(await r.arrayBuffer());
      if (!r.ok || b.length !== Number(f.size)) throw new Error('ملف ناقص: ' + f.id);
      fs.writeFileSync(path.join(files, f.id), b, { mode: 0o600 });
    }
    console.log(`حُفظت البيانات و${list.length} ملف`);
  } else {
    if ((await c.query("SELECT 1 FROM pg_namespace WHERE nspname = 'maktab'")).rowCount) throw new Error('القاعدة ليست فارغة من بيانات التطبيق، فلا تُمس');
    await c.query("DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'maktab_app') THEN CREATE ROLE maktab_app NOLOGIN NOINHERIT; END IF; END $$; GRANT maktab_app TO CURRENT_USER");
    execFileSync('pg_restore', ['--exit-on-error', '--single-transaction', '--no-owner', '--dbname=' + db, dump], { stdio: 'inherit' });
    await c.query("DELETE FROM maktab.settings WHERE key = 'function_url'; DROP FUNCTION IF EXISTS maktab.wake()");
    await c.query(fs.readFileSync(new URL('../supabase/migrations/20261229000002_platform.sql', import.meta.url), 'utf8'));
    await c.query("INSERT INTO maktab.settings VALUES ('function_url', $1)", [url + '/functions/v1/api']);
    const list = (await c.query('SELECT id, mime FROM maktab.files WHERE complete')).rows;
    for (const f of list) {
      const r = await fetch(obj(f.id), { method: 'POST', headers: { ...H, 'Content-Type': f.mime }, body: fs.readFileSync(path.join(files, f.id)) });
      if (!r.ok) throw new Error('تعذر رفع ' + f.id);
    }
    console.log(`استُعيدت البيانات و${list.length} ملف`);
  }
} catch (e) { console.error(e.message); process.exitCode = 1; } finally { await c.end(); }
