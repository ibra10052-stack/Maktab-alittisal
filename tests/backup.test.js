import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { execFile } from 'node:child_process';
import pg from 'pg';
import { id, start, team } from './kit.js';
import { STUBS } from './platform.js';
const run = promisify(execFile);
test('نسخة كاملة تُستعاد إلى مشروع جديد، ولا تُكتب فوق مشروع قائم', async () => {
  const s = await start(8104), tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'bk-')), dir = tmp + '/b', name = 'maktab_t_restore_' + process.pid, url = s.url.replace(/\/[^/]*$/, '/' + name); let d;
  const env = (db) => ({ ...process.env, DATABASE_URL: db, SUPABASE_URL: s.sbUrl, SUPABASE_SECRET: s.sb.secret, NO_PROXY: 'localhost' }), bk = (m, db) => run('node', ['scripts/backup.js', m, dir], { env: env(db) });
  try {
    const { i } = await team(s), f = await i.upload('صورة.png', Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), Buffer.alloc(9000, 3)]));
    await i.post('tasks', { id: id(), assoc: 'huda', title: 'مهمة', details: '', date: '2027-01-05' }); assert.equal((await i.post('designs', { id: id(), assoc: 'youth', title: 'ط', content: 'ن', files: [f.id] })).s, 200);
    await bk('save', s.url); await assert.rejects(bk('restore', s.url), /ليست فارغة/);
    await s.db.query(`CREATE DATABASE ${name}`); d = new pg.Client(url); await d.connect(); await d.query(STUBS + 'CREATE SCHEMA extensions;');
    const old = s.sb.objects.get('maktab/' + f.id); s.sb.objects.clear(); const mig = 'supabase/migrations/20261229000002_platform.sql', real = fs.readFileSync(mig, 'utf8');
    // الإضافتان غير متاحتين محليًا، فتُجرَّب الاستعادة من نسخة من السكربت بلا سطريهما
    for (const x of ['scripts', 'supabase/migrations']) fs.mkdirSync(path.join(tmp, x), { recursive: true }); fs.copyFileSync('scripts/backup.js', tmp + '/scripts/backup.js'); fs.copyFileSync('package.json', tmp + '/package.json'); fs.symlinkSync(path.resolve('node_modules'), tmp + '/node_modules'); fs.writeFileSync(path.join(tmp, mig), real.replace(/CREATE EXTENSION.*;/g, ''));
    await run('node', [tmp + '/scripts/backup.js', 'restore', dir], { env: env(url) });
    for (const t of ['users', 'private_tasks', 'designs', 'files', 'associations']) { const q = `SELECT * FROM maktab.${t} ORDER BY 1`; assert.deepEqual((await d.query(q)).rows, (await s.db.query(q)).rows, t); }
    assert.ok(s.sb.objects.get('maktab/' + f.id).body.equals(old.body)); assert.equal((await d.query('SELECT 1 FROM cron.job')).rowCount, 1);
    await d.query('BEGIN'); await d.query("SET LOCAL ROLE maktab_app"); await d.query("SELECT set_config('app.uid','2',true)"); assert.equal((await d.query('SELECT 1 FROM maktab.private_tasks')).rowCount, 0); await d.query('ROLLBACK');
  } finally { await d?.end(); await s.db.query(`DROP DATABASE IF EXISTS ${name}`); await s.stop(); fs.rmSync(tmp, { recursive: true }); }
});
