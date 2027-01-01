import crypto from 'node:crypto';
import { cfg, now } from './env.js';
import { sys, tx, hashPassword, checkPassword } from './db.js';
import { HttpError, uuid, date, month, text, line, assoc, int, body } from './http.js';
import { emit, hello, kick, notify, schedule, pushHostOk } from './live.js';
import { confirm, discard, dropObjects, link, reserve } from './files.js';
import { lastDay, riyadhDay } from '../web/src/dates.js';

const DIRECTOR = 1, ASSISTANT = 2, DESIGNER = 3, REQUESTER = 4, MANAGERS = [DIRECTOR, ASSISTANT], ASKERS = [...MANAGERS, REQUESTER], ALL = [...ASKERS, DESIGNER];
const ts = () => new Date(now());
const manager = (s) => { if (!['director', 'assistant'].includes(s.user.role)) throw new HttpError(403); };
const asker = (s) => { if (!['director', 'assistant', 'requester'].includes(s.user.role)) throw new HttpError(403); };
// التقويم الخاص: لكل من المدير والمساعد مهامه وحدها، والقاعدة تعزل بينهما
const keeper = (s) => { if (!['director', 'assistant'].includes(s.user.role)) throw new HttpError(404); };
const designer = (s) => { if (s.user.role !== 'designer') throw new HttpError(403); };

/* ---------- الجلسة ---------- */
const digest = (t) => crypto.createHash('sha256').update(t).digest();
const token = (req) => { const t = req.headers.get('x-session') || ''; return /^[\w-]{43}$/.test(t) ? t : null; };

export async function session(req) {
  const t = token(req);
  if (!t) return null;
  const [r] = await sys((c) => c.q(`SELECT s.id, s.expires_at, s.channel, u.id AS uid, u.display_name, u.role FROM sessions s JOIN users u ON u.id = s.user_id
    WHERE s.token_hash = $1 AND s.expires_at > $2`, [digest(t), ts()]));
  if (!r) return null;
  const life = cfg.sessionDays * 86400000;
  if (+r.expires_at - now() < life - 86400000) await sys((c) => c.q('UPDATE sessions SET expires_at = $2 WHERE id = $1', [r.id, new Date(now() + life)]));
  return { id: r.id, channel: r.channel, user: { id: r.uid, name: r.display_name, role: r.role } };
}
const clientIp = (req) => (req.headers.get('x-forwarded-for') || '').split(',')[0].trim();
let dummy;
async function login(req) {
  const b = await body(req);
  const name = String(b.username ?? '').normalize('NFC').trim().slice(0, 60), pw = String(b.password ?? '').slice(0, 200), ip = clientIp(req).slice(0, 64);
  const since = new Date(now() - 15 * 60000);
  // تُسجَّل المحاولة قبل التحقق كي لا تتجاوز الطلبات المتزامنة الحد
  const n = await sys(async (c) => {
    await c.q('SELECT pg_advisory_xact_lock(714401)');
    const [r] = await c.q(`SELECT count(*) FILTER (WHERE username = $1 AND ip = $2) AS pair, count(*) FILTER (WHERE username = $1) AS name,
      count(*) FILTER (WHERE ip = $2) AS ip FROM login_attempts WHERE at > $3`, [name, ip, since]);
    if (r.pair >= 8 || r.name >= 40 || r.ip >= 40) return null;
    return (await c.q('INSERT INTO login_attempts (username, ip, at) VALUES ($1,$2,$3) RETURNING id', [name, ip, ts()]))[0].id;
  });
  if (n === null) throw new HttpError(429, 'wait');
  const [u] = await sys((c) => c.q('SELECT id, display_name, role, password_hash FROM users WHERE username = $1', [name]));
  dummy ??= await hashPassword(crypto.randomUUID());
  const ok = await checkPassword(pw, u?.password_hash || dummy);
  if (!u || !ok) throw new HttpError(401, 'login');
  const t = crypto.randomBytes(32).toString('base64url'), old = token(req);
  await sys(async (c) => {
    await c.q('DELETE FROM login_attempts WHERE username = $1 AND ip = $2', [name, ip]);
    if (old) await c.q('DELETE FROM sessions WHERE token_hash = $1', [digest(old)]);
    await c.q('INSERT INTO sessions (token_hash, user_id, channel, created_at, expires_at) VALUES ($1,$2,$3,$4,$5)', [digest(t), u.id, crypto.randomBytes(32).toString('base64url'), ts(), new Date(now() + cfg.sessionDays * 86400000)]);
  });
  return { token: t };
}
async function logout(s) {
  await sys(async (c) => { await kick(c, [s.id]); await c.q('DELETE FROM sessions WHERE id = $1', [s.id]); });
  return {};
}
async function password(s, b) {
  // عدّاد في القاعدة لأن نسخ الدالة لا تتشارك الذاكرة
  const key = ' pw:' + s.user.id; // المسافة تمنع تطابقه مع اسم مستخدم
  const ok = await sys(async (c) => {
    await c.q('SELECT pg_advisory_xact_lock(714401)');
    const [r] = await c.q('SELECT count(*) AS n FROM login_attempts WHERE username = $1 AND at > $2', [key, new Date(now() - 15 * 60000)]);
    if (r.n >= 8) return false;
    await c.q("INSERT INTO login_attempts (username, ip, at) VALUES ($1, '', $2)", [key, ts()]);
    return true;
  });
  if (!ok) throw new HttpError(429, 'wait');
  const cur = String(b.current ?? ''), next = String(b.next ?? '');
  const [u] = await sys((c) => c.q('SELECT password_hash FROM users WHERE id = $1', [s.user.id]));
  if (!(await checkPassword(cur.slice(0, 200), u.password_hash))) throw new HttpError(422, 'current');
  if (next.length < 8 || next.length > 200) throw new HttpError(422, 'short');
  if (next === cur) throw new HttpError(422, 'same');
  const h = await hashPassword(next);
  await sys(async (c) => {
    await c.q('UPDATE users SET password_hash = $2, password_changed_at = $3 WHERE id = $1', [s.user.id, h, ts()]);
    const gone = await c.q('SELECT id FROM sessions WHERE user_id = $1 AND id <> $2', [s.user.id, s.id]);
    if (gone.length) { await kick(c, gone.map((x) => x.id)); await c.q('DELETE FROM sessions WHERE id = ANY($1)', [gone.map((x) => x.id)]); }
    await c.q('DELETE FROM login_attempts WHERE username = $1', [key]);
  });
  return {};
}

/* ---------- أدوات ---------- */
const WORK = `w.id, w.assoc, w.project_id, p.name AS project, w.title, w.date, w.done, w.version`;
const FROM_W = 'FROM works w LEFT JOIN projects p ON p.id = w.project_id';
const conflict = (cur) => new HttpError(409, 'conflict', cur);
const one = async (p) => { const [r] = await p; if (!r) throw new HttpError(404); return r; };
const range = (q) => {
  if (q.get('year')) { const y = q.get('year'); month(y + '-01'); return [y + '-01-01', y + '-12-31']; }
  const m = month(q.get('month')); return [m + '-01', lastDay(m)];
};

/* ---------- أعمال النشر ---------- */
const getWork = (c, id) => one(c.q(`SELECT ${WORK} ${FROM_W} WHERE w.id = $1`, [uuid(id)]));
const touchWork = (c, a) => emit(c, MANAGERS, [`works:${a}`]);
async function createWork(s, b) {
  const id = uuid(b.id), a = assoc(b.assoc), title = line(b.title, 300), d = date(b.date), pid = b.project ? uuid(b.project) : null;
  return tx(s.user, async (c) => {
    if (pid) await one(c.q('SELECT 1 FROM projects WHERE id = $1 AND assoc = $2 FOR SHARE', [pid, a]));
    const [r] = await c.q(`INSERT INTO works (id, assoc, project_id, title, date, created_by, created_at, updated_by, updated_at)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$6,$7) ON CONFLICT (id) DO NOTHING RETURNING id`, [id, a, pid, title, d, s.user.id, ts()]);
    if (r) {
      await schedule(c, 'work', id, d, MANAGERS);
      if (s.user.id === DIRECTOR) await notify(c, [ASSISTANT], 'work_added', 'work', id, s.user.id);
      await touchWork(c, a);
    }
    return getWork(c, id);
  });
}
const patchWork = (s, id, b) => tx(s.user, async (c) => {
  await one(c.q('SELECT id FROM works WHERE id = $1 FOR UPDATE', [uuid(id)]));
  const w = await getWork(c, id);
  if (w.version !== int(b.version)) throw conflict(w);
  const title = 'title' in b ? line(b.title, 300) : w.title, d = 'date' in b ? date(b.date) : w.date, done = 'done' in b ? b.done === true : w.done;
  if (title === w.title && d === w.date && done === w.done) return w;
  await c.q('UPDATE works SET title=$2, date=$3, done=$4, version=version+1, updated_by=$5, updated_at=$6 WHERE id=$1', [id, title, d, done, s.user.id, ts()]);
  if (d !== w.date || done !== w.done) await schedule(c, 'work', id, done ? null : d, MANAGERS);
  if (done && !w.done && s.user.id === ASSISTANT) await notify(c, [DIRECTOR], 'work_done', 'work', id, s.user.id);
  if (!done && w.done) await c.sys("DELETE FROM notifications WHERE item_id = $1 AND kind = 'work_done' AND read_at IS NULL", [id]);
  await touchWork(c, w.assoc); await emit(c, MANAGERS, ['bell']);
  return getWork(c, id);
});
const deleteWork = (s, id, q) => tx(s.user, async (c) => {
  await one(c.q('SELECT id FROM works WHERE id = $1 FOR UPDATE', [uuid(id)]));
  const w = await getWork(c, id);
  if (w.version !== +q.get('version')) throw conflict(w);
  await c.q('DELETE FROM works WHERE id = $1', [id]);
  await touchWork(c, w.assoc); await emit(c, MANAGERS, ['bell']);
  return {};
});

/* ---------- المشاريع ---------- */
const getProject = (c, id) => one(c.q('SELECT id, assoc, name, version, (SELECT count(*) FROM works WHERE project_id = p.id) AS works FROM projects p WHERE id = $1', [uuid(id)]));
const createProject = (s, b) => tx(s.user, async (c) => {
  const id = uuid(b.id), a = assoc(b.assoc), name = line(b.name, 120);
  const r = await c.q('INSERT INTO projects (id, assoc, name, created_by, created_at) VALUES ($1,$2,$3,$4,$5) ON CONFLICT (id) DO NOTHING RETURNING id', [id, a, name, s.user.id, ts()]);
  if (r.length) await emit(c, MANAGERS, [`projects:${a}`]);
  return getProject(c, id);
});
const patchProject = (s, id, b) => tx(s.user, async (c) => {
  await one(c.q('SELECT id FROM projects WHERE id = $1 FOR UPDATE', [uuid(id)]));
  const p = await getProject(c, id), name = line(b.name, 120);
  if (p.version !== int(b.version)) throw conflict(p);
  await c.q('UPDATE projects SET name = $2, version = version + 1 WHERE id = $1', [id, name]);
  await emit(c, MANAGERS, [`projects:${p.assoc}`, `works:${p.assoc}`]);
  return getProject(c, id);
});
const deleteProject = (s, id, q) => tx(s.user, async (c) => {
  await one(c.q('SELECT id FROM projects WHERE id = $1 FOR UPDATE', [uuid(id)]));
  const p = await getProject(c, id);
  // العدد المعروض عند التأكيد يجب أن يطابق الواقع
  if (p.version !== +q.get('version') || p.works !== +q.get('works')) throw conflict(p);
  await c.q('DELETE FROM works WHERE project_id = $1', [id]);
  await c.q('DELETE FROM projects WHERE id = $1', [id]);
  await emit(c, MANAGERS, [`projects:${p.assoc}`, `works:${p.assoc}`, 'bell']);
  return {};
});

/* ---------- المهام الخاصة ---------- */
const TASK = 'id, assoc, title, details, date, done, version';
const getTask = (c, id) => one(c.q(`SELECT ${TASK} FROM private_tasks WHERE id = $1`, [uuid(id)]));
const touchTask = (c) => emit(c, [c.user.id], ['tasks', 'bell']);
const createTask = (s, b) => tx(s.user, async (c) => {
  const id = uuid(b.id), d = date(b.date);
  const r = await c.q(`INSERT INTO private_tasks (id, owner_id, owner_role, assoc, title, details, date, created_at, updated_at)
    VALUES ($1,$2,$8,$3,$4,$5,$6,$7,$7) ON CONFLICT (id) DO NOTHING RETURNING id`, [id, s.user.id, assoc(b.assoc), line(b.title, 300), text(b.details, 20000, false), d, ts(), s.user.role]);
  if (r.length) { await schedule(c, 'task', id, d, [s.user.id]); await touchTask(c); }
  return getTask(c, id);
});
const patchTask = (s, id, b) => tx(s.user, async (c) => {
  await one(c.q('SELECT id FROM private_tasks WHERE id = $1 FOR UPDATE', [uuid(id)]));
  const t = await getTask(c, id);
  if (t.version !== int(b.version)) throw conflict(t);
  const n = {
    assoc: 'assoc' in b ? assoc(b.assoc) : t.assoc, title: 'title' in b ? line(b.title, 300) : t.title,
    details: 'details' in b ? text(b.details, 20000, false) : t.details, date: 'date' in b ? date(b.date) : t.date, done: 'done' in b ? b.done === true : t.done,
  };
  await c.q('UPDATE private_tasks SET assoc=$2, title=$3, details=$4, date=$5, done=$6, version=version+1, updated_at=$7 WHERE id=$1', [id, n.assoc, n.title, n.details, n.date, n.done, ts()]);
  if (n.date !== t.date || n.done !== t.done) await schedule(c, 'task', id, n.done ? null : n.date, [s.user.id]);
  await touchTask(c);
  return getTask(c, id);
});
const deleteTask = (s, id, q) => tx(s.user, async (c) => {
  await one(c.q('SELECT id FROM private_tasks WHERE id = $1 FOR UPDATE', [uuid(id)]));
  const t = await getTask(c, id);
  if (t.version !== +q.get('version')) throw conflict(t);
  await c.q('DELETE FROM private_tasks WHERE id = $1', [id]);
  await touchTask(c);
  return {};
});

/* ---------- التصاميم ---------- */
const DESIGN = 'd.id, d.number, d.assoc, d.title, d.due, d.status, d.version, d.requester_id, d.created_at, u.display_name AS requester';
const touchDesign = (c, a) => emit(c, ALL, [`designs:${a}`, 'bell']);
async function getDesign(c, id) {
  const d = await one(c.q(`SELECT ${DESIGN}, d.content, d.received_at FROM designs d JOIN users u ON u.id = d.requester_id WHERE d.id = $1`, [uuid(id)]));
  const files = await c.q('SELECT id, name, mime, size, delivery_id FROM files WHERE design_id = $1 ORDER BY position', [id]);
  const strip = ({ delivery_id, ...f }) => f;
  d.files = files.filter((f) => !f.delivery_id).map(strip);
  d.deliveries = (await c.q('SELECT id, seq, created_at FROM deliveries WHERE design_id = $1 ORDER BY seq DESC', [id]))
    .map((v) => ({ ...v, files: files.filter((f) => f.delivery_id === v.id).map(strip) }));
  d.revisions = await c.q('SELECT r.id, r.after_seq, r.note, r.created_at, u.display_name AS author FROM revisions r JOIN users u ON u.id = r.author_id WHERE design_id = $1 ORDER BY after_seq DESC', [id]);
  return d;
}
const lockDesign = async (c, id) => one(c.q('SELECT * FROM designs WHERE id = $1 FOR UPDATE', [uuid(id)]));
async function attach(c, s, ids, designId, deliveryId = null) {
  for (const [i, f] of ids.entries()) {
    const r = await c.q('UPDATE files SET design_id = $2, delivery_id = $3, position = $4 WHERE id = $1 AND uploader_id = $5 AND complete AND design_id IS NULL RETURNING id', [f, designId, deliveryId, i, s.user.id]);
    if (!r.length) throw new HttpError(422, 'files');
  }
}
const fileIds = (v) => {
  const l = Array.isArray(v) ? [...new Set(v.map(uuid))] : [];
  if (l.length > 50) throw new HttpError(422, 'files');
  return l;
};
const createDesign = (s, b) => tx(s.user, async (c) => {
  const id = uuid(b.id), a = assoc(b.assoc), title = line(b.title, 300), content = text(b.content, 100000, false), files = fileIds(b.files), due = b.due ? date(b.due) : null;
  if (!content.trim() && !files.length) throw new HttpError(422, 'empty');
  const r = await c.q(`INSERT INTO designs (id, assoc, title, content, due, requester_id, designer_id, created_at, updated_at)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$8) ON CONFLICT (id) DO NOTHING RETURNING id`, [id, a, title, content, due, s.user.id, DESIGNER, ts()]);
  if (r.length) {
    await attach(c, s, files, id);
    await schedule(c, 'design', id, due, [DESIGNER, s.user.id]);
    await notify(c, [DESIGNER], 'design_new', 'design', id, s.user.id);
    await touchDesign(c, a);
  }
  return getDesign(c, id);
});
const step = (s, id, fn) => tx(s.user, async (c) => {
  const d = await lockDesign(c, id);
  await fn(c, d);
  await touchDesign(c, d.assoc);
  return getDesign(c, id);
});
const setStatus = (c, id, st, extra = '') => c.q(`UPDATE designs SET status = $2, version = version + 1, updated_at = $3 ${extra} WHERE id = $1`, [id, st, ts()]);
const receive = (s, id) => step(s, id, async (c, d) => {
  if (d.status !== 'new') { if (d.status === 'progress') return; throw conflict(await getDesign(c, id)); }
  await setStatus(c, id, 'progress', ', received_at = $3');
  await notify(c, [d.requester_id], 'design_received', 'design', id, s.user.id);
});
const deliver = (s, id, b) => step(s, id, async (c, d) => {
  const did = uuid(b.id), files = fileIds(b.files);
  if ((await c.q('SELECT 1 FROM deliveries WHERE id = $1 AND design_id = $2', [did, id])).length) return; // إعادة إرسال للتسليم نفسه
  if (d.status !== 'progress' && d.status !== 'revision') throw conflict(await getDesign(c, id));
  if (!files.length) throw new HttpError(422, 'files');
  const [{ n }] = await c.q('SELECT coalesce(max(seq), 0) + 1 AS n FROM deliveries WHERE design_id = $1', [id]);
  await c.q('INSERT INTO deliveries (id, design_id, seq, designer_id, created_at) VALUES ($1,$2,$3,$4,$5)', [did, id, n, s.user.id, ts()]);
  await attach(c, s, files, id, did);
  await setStatus(c, id, 'delivered');
  await schedule(c, 'design', id, null, []);
  await notify(c, ASKERS, 'design_delivered', 'design', id, s.user.id);
});
const revise = (s, id, b) => step(s, id, async (c, d) => {
  const rid = uuid(b.id), note = text(b.note, 20000);
  if ((await c.q('SELECT 1 FROM revisions WHERE id = $1 AND design_id = $2', [rid, id])).length) return;
  if (d.status !== 'delivered') throw conflict(await getDesign(c, id));
  await c.q('INSERT INTO revisions (id, design_id, after_seq, note, author_id, created_at) SELECT $1, $2, max(seq), $3, $4, $5 FROM deliveries WHERE design_id = $2', [rid, id, note, s.user.id, ts()]);
  await setStatus(c, id, 'revision');
  await schedule(c, 'design', id, d.due, [d.designer_id, d.requester_id]);
  await notify(c, [d.designer_id], 'design_revision', 'design', id, s.user.id);
});
const setDue = (s, id, b) => step(s, id, async (c, d) => {
  const due = b.due ? date(b.due) : null;
  if (d.version !== int(b.version)) throw conflict(await getDesign(c, id));
  if (due === d.due) return;
  await c.q('UPDATE designs SET due = $2, version = version + 1, updated_at = $3 WHERE id = $1', [id, due, ts()]);
  await schedule(c, 'design', id, d.status === 'delivered' ? null : due, [d.designer_id, d.requester_id]);
  await notify(c, [d.designer_id], 'design_due', 'design', id, s.user.id);
});
// الصلاحية تفحصها القاعدة أيضًا، والملفات تُعطَّل فورًا ثم تُزال من المخزن، وما تعذّرت إزالته تزيله الصيانة الدورية
const deleteDesign = (s, id, q) => tx(s.user, async (c) => {
  const d = await lockDesign(c, id);
  if (d.version !== +q.get('version')) throw conflict(await getDesign(c, id));
  const gone = (await c.sys("UPDATE files SET design_id = NULL, delivery_id = NULL, complete = false, created_at = 'epoch' WHERE design_id = $1 AND can_ask() RETURNING id", [id])).map((f) => f.id);
  if (!(await c.sys('DELETE FROM designs WHERE id = $1 AND can_ask() RETURNING id', [id])).length) throw new HttpError(403);
  await c.sys('DELETE FROM notifications WHERE item_id = $1', [id]);
  await c.sys('DELETE FROM reminders WHERE item_id = $1', [id]);
  await touchDesign(c, d.assoc);
  if (gone.length) c.after.push(async () => { await dropObjects(gone); await sys((x) => x.q('DELETE FROM files WHERE id = ANY($1) AND design_id IS NULL', [gone])); });
  return {};
});

/* ---------- الجرس ---------- */
const bell = (s) => tx(s.user, async (c) => {
  const today = riyadhDay(now());
  const late = [
    ...await c.q("SELECT 'work' AS type, id, assoc, title, date FROM works WHERE NOT done AND date < $1 ORDER BY date LIMIT 100", [today]),
    ...await c.q("SELECT 'task' AS type, id, assoc, title, date FROM private_tasks WHERE NOT done AND date < $1 ORDER BY date LIMIT 100", [today]),
    ...await c.q("SELECT 'design' AS type, id, assoc, title, due AS date FROM designs WHERE status <> 'delivered' AND due < $1 ORDER BY due LIMIT 100", [today]),
  ].sort((a, b) => (a.date < b.date ? -1 : 1));
  const list = await c.q(`SELECT n.id, n.kind, n.item_type AS type, n.item_id, n.created_at, n.read_at IS NOT NULL AS read, u.display_name AS actor,
      coalesce(w.title, t.title, d.title) AS title, coalesce(w.assoc, t.assoc, d.assoc) AS assoc, coalesce(w.date, t.date, d.due) AS date
    FROM notifications n LEFT JOIN users u ON u.id = n.actor_id
    LEFT JOIN works w ON n.item_type = 'work' AND w.id = n.item_id
    LEFT JOIN private_tasks t ON n.item_type = 'task' AND t.id = n.item_id
    LEFT JOIN designs d ON n.item_type = 'design' AND d.id = n.item_id
    WHERE coalesce(w.id, t.id, d.id) IS NOT NULL
    ORDER BY n.read_at IS NOT NULL, n.created_at DESC LIMIT 60`);
  const [{ n }] = await c.q('SELECT count(*) AS n FROM notifications WHERE read_at IS NULL');
  return { late, list, unread: n };
});
const read = (s, b) => tx(s.user, async (c) => {
  if (b.all) await c.q('UPDATE notifications SET read_at = $1 WHERE read_at IS NULL AND id <= $2', [ts(), int(b.upto)]);
  else if (b.item) await c.q('UPDATE notifications SET read_at = $1 WHERE read_at IS NULL AND item_id = $2', [ts(), uuid(b.item)]);
  else await c.q('UPDATE notifications SET read_at = $1 WHERE read_at IS NULL AND id = $2', [ts(), int(b.id)]);
  await emit(c, [s.user.id], ['bell']);
  return {};
});

/* ---------- إشعارات الجوال ---------- */
async function subscribe(s, b) {
  const k = b.keys || {};
  if (!pushHostOk(b.endpoint) || b.endpoint.length > 2000 || !/^[\w-]{80,100}$/.test(k.p256dh) || !/^[\w-]{16,32}$/.test(k.auth)) throw new HttpError(422, 'push');
  await sys((c) => c.q(`INSERT INTO push_subscriptions VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT (endpoint) DO UPDATE
    SET session_id = excluded.session_id, user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth`, [b.endpoint, s.id, s.user.id, k.p256dh, k.auth, ts()]));
  return { on: true, ...(b.hello === true ? { sent: await hello({ endpoint: b.endpoint, p256dh: k.p256dh, auth: k.auth }) } : {}) };
}

/* ---------- المسارات ---------- */
export async function api(req, s, parts, q, conf) {
  const [r, id, act] = parts, M = req.method, key = `${M} ${r}${id ? '/:id' : ''}${act ? '/' + act : ''}`;
  if (key === 'POST login') return login(req);
  if (!s) throw new HttpError(401, 'session');
  const b = M === 'POST' || M === 'PATCH' ? await body(req) : null;
  switch (key) {
    case 'GET me': return { user: s.user, now: now(), live: { url: cfg.url, key: cfg.publicKey, channel: 'maktab:' + s.channel } };
    case 'POST logout': return logout(s);
    case 'POST password': return password(s, b);
    case 'GET bell': return bell(s);
    case 'POST read': return read(s, b);
    case 'GET push': return { key: conf.vapid_public };
    case 'POST push': return subscribe(s, b);
    case 'POST pushoff': await sys((c) => c.q('DELETE FROM push_subscriptions WHERE session_id = $1', [s.id])); return { on: false };

    case 'GET works': {
      manager(s); const [f, t] = range(q), a = assoc(q.get('assoc')), p = q.get('project') ? uuid(q.get('project')) : null;
      return tx(s.user, (c) => c.q(`SELECT ${WORK} ${FROM_W} WHERE w.assoc = $1 AND w.date BETWEEN $2 AND $3 AND ($4::uuid IS NULL OR w.project_id = $4) ORDER BY w.date, w.created_at, w.id`, [a, f, t, p]));
    }
    case 'POST works': manager(s); return createWork(s, b);
    case 'GET works/:id': manager(s); return tx(s.user, (c) => getWork(c, id));
    case 'PATCH works/:id': manager(s); return patchWork(s, id, b);
    case 'DELETE works/:id': manager(s); return deleteWork(s, id, q);

    case 'GET projects': manager(s); return tx(s.user, (c) => c.q('SELECT id, name FROM projects WHERE assoc = $1 ORDER BY created_at DESC, id', [assoc(q.get('assoc'))]));
    case 'POST projects': manager(s); return createProject(s, b);
    case 'GET projects/:id': manager(s); return tx(s.user, (c) => getProject(c, id));
    case 'PATCH projects/:id': manager(s); return patchProject(s, id, b);
    case 'DELETE projects/:id': manager(s); return deleteProject(s, id, q);

    case 'GET tasks': { keeper(s); const [f, t] = range(q); return tx(s.user, (c) => c.q(`SELECT ${TASK} FROM private_tasks WHERE date BETWEEN $1 AND $2 ORDER BY date, created_at, id`, [f, t])); }
    case 'POST tasks': keeper(s); return createTask(s, b);
    case 'GET tasks/:id': keeper(s); return tx(s.user, (c) => getTask(c, id));
    case 'PATCH tasks/:id': keeper(s); return patchTask(s, id, b);
    case 'DELETE tasks/:id': keeper(s); return deleteTask(s, id, q);

    case 'GET designs': return tx(s.user, (c) => c.q(`SELECT ${DESIGN} FROM designs d JOIN users u ON u.id = d.requester_id WHERE ($1::text IS NULL OR d.assoc = $1)
      ORDER BY d.status = 'delivered', CASE WHEN d.status <> 'delivered' THEN d.due END NULLS LAST, CASE WHEN d.status = 'delivered' THEN d.updated_at END DESC, d.created_at`, [q.has('assoc') ? assoc(q.get('assoc')) : null]));
    case 'POST designs': asker(s); return createDesign(s, b);
    case 'GET designs/:id': return tx(s.user, (c) => getDesign(c, id));
    case 'PATCH designs/:id': asker(s); return setDue(s, id, b);
    case 'DELETE designs/:id': asker(s); return deleteDesign(s, id, q);
    case 'POST designs/:id/receive': designer(s); return receive(s, id);
    case 'POST designs/:id/deliver': designer(s); return deliver(s, id, b);
    case 'POST designs/:id/revise': asker(s); return revise(s, id, b);
    case 'POST uploads/:id': return reserve(s, id, b);
    case 'POST uploads/:id/done': return confirm(s, id);
    case 'DELETE uploads/:id': return discard(s, id);
    case 'GET files/:id': return link(s, id, q.get('view') === '1');
    default: throw new HttpError(404);
  }
}
