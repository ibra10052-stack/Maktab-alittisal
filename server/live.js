// بث التحديثات + تنبيهات + تذكيرات + دفع للأجهزة
import { now, TEST } from './env.js';
import { settings, sys } from './db.js';
import { sendPush } from './webpush.js';
import { dropObjects } from './files.js';
import { riyadhDay, riyadhHour, riyadhMs, addDays } from '../web/src/dates.js';

/** بث داخل المعاملة نفسها: يصل بعد نجاح الحفظ فقط، وفيه أسماء ما تغيّر لا محتواه. */
const SEND = "SELECT realtime.send($1::jsonb, 'x', 'maktab:' || channel, false) FROM sessions WHERE expires_at > $2 AND ";
export const emit = (c, to, topics) => c.sys(SEND + 'user_id = ANY($3)', [JSON.stringify({ topics }), new Date(now()), to]);
export const kick = (c, ids) => c.sys(SEND + 'id = ANY($3)', ['{"out":true}', new Date(now()), ids]);

const PUSH = {
  work_added: 'عمل جديد', work_done: 'تم الإنجاز', design_new: 'طلب تصميم جديد', design_received: 'قيد التنفيذ',
  design_delivered: 'تم التسليم', design_revision: 'مطلوب تعديل', design_due: 'تغيّر موعد التسليم', remind_eve: 'باقٍ له يوم', remind_day: 'موعده اليوم',
};
const TABLE = { work: 'works', task: 'private_tasks', design: 'designs' };

export async function notify(c, users, kind, type, id, actor = null) {
  const to = users.filter((u) => u !== actor);
  if (!to.length) return;
  await c.sys(`INSERT INTO notifications (user_id, kind, item_type, item_id, actor_id, created_at)
    SELECT id, $2, $3, $4, $5, $6 FROM users WHERE id = ANY($1)
    ON CONFLICT (user_id, kind, item_id) WHERE read_at IS NULL DO UPDATE SET created_at = excluded.created_at, actor_id = excluded.actor_id`,
  [to, kind, type, id, actor, new Date(now())]);
  await emit(c, to, ['bell']);
  c.after.push(() => push(to, kind, type, id));
}

async function push(users, kind, type, id) {
  const { subs, item } = await sys(async (c) => ({
    subs: await c.q('SELECT p.* FROM push_subscriptions p JOIN sessions s ON s.id = p.session_id WHERE p.user_id = ANY($1) AND s.expires_at > $2', [users, new Date(now())]),
    item: (await c.q(`SELECT t.title, a.name FROM ${TABLE[type]} t JOIN associations a ON a.id = t.assoc WHERE t.id = $1`, [id]))[0],
  }));
  if (!item) return;
  // المهمة الخاصة: لا عنوان ولا جمعية على شاشة القفل
  const body = type === 'task' ? { title: 'مكتب الاتصال', body: kind === 'remind_eve' ? 'مهمتك باقٍ لها يوم' : 'مهمتك موعدها اليوم' } : { title: `${PUSH[kind]}: ${item.title}`, body: item.name };
  const payload = JSON.stringify({ ...body, url: `/go/${type}/${id}`, tag: `${kind}-${id}` });
  const conf = await settings(), keys = { publicKey: conf.vapid_public, privateKey: conf.vapid_private, contact: conf.push_contact || conf.site_origin };
  await Promise.all(subs.map(async (s) => {
    try {
      const st = await sendPush(s, payload, keys);
      if (st === 404 || st === 410) await sys((c) => c.q('DELETE FROM push_subscriptions WHERE endpoint = $1', [s.endpoint]));
      else if (st >= 300) console.error('push', st);
    } catch (e) { console.error('push', e.name, e.message); }
  }));
}

/** إشعار يؤكد للجهاز نفسه أن التفعيل يعمل حتى النهاية. */
export async function hello(sub) {
  const conf = await settings();
  try {
    const st = await sendPush(sub, JSON.stringify({ title: 'مكتب الاتصال', body: 'الإشعارات مفعّلة', url: '/', tag: 'hello' }), { publicKey: conf.vapid_public, privateKey: conf.vapid_private, contact: conf.push_contact || conf.site_origin });
    if (st >= 300) console.error('push', st);
    return st < 300;
  } catch (e) { console.error('push', e.name, e.message); return false; }
}

const HOSTS = [/^fcm\.googleapis\.com$/, /(^|\.)push\.services\.mozilla\.com$/, /(^|\.)push\.apple\.com$/, /(^|\.)notify\.windows\.com$/];
if (TEST) HOSTS.push(/^localhost$/);
export const pushHostOk = (u) => { try { const x = new URL(u); return x.protocol === 'https:' && HOSTS.some((h) => h.test(x.hostname)); } catch { return false; } };

/** يعيد بناء تذكيرات العنصر: القادمة فقط، ولا شيء بأثر رجعي. */
export async function schedule(c, type, id, date, users) {
  await c.sys('DELETE FROM reminders WHERE item_id = $1 AND sent_at IS NULL', [id]);
  await c.sys("DELETE FROM notifications WHERE item_id = $1 AND read_at IS NULL AND kind LIKE 'remind%'", [id]);
  if (!date) return;
  const hour = +(await settings()).reminder_hour;
  for (const [kind, on] of [['eve', addDays(date, -1)], ['day', date]]) {
    if (riyadhMs(on, hour) <= now()) continue;
    await c.sys('INSERT INTO reminders (item_type, item_id, user_id, kind, remind_on) SELECT $1, $2, unnest($3::smallint[]), $4, $5 ON CONFLICT DO NOTHING',
      [type, id, [...new Set(users)], kind, on]);
  }
}

export async function tick() {
  const t = now(), today = riyadhDay(t);
  if (riyadhHour(t) < +(await settings()).reminder_hour) return;
  const after = [];
  await sys(async (c) => {
    c.after = after;
    const due = await c.q(`UPDATE reminders SET sent_at = $1 WHERE (item_id, user_id, kind, remind_on) IN (
      SELECT item_id, user_id, kind, remind_on FROM reminders WHERE sent_at IS NULL AND remind_on = $2 FOR UPDATE SKIP LOCKED) RETURNING *`, [new Date(t), today]);
    for (const r of due) await notify(c, [r.user_id], `remind_${r.kind}`, r.item_type, r.item_id);
  });
  for (const f of after) await f().catch((e) => console.error('push', e.message));
}

export async function sweep() {
  const t = new Date(now());
  const old = await sys(async (c) => {
    await c.q('DELETE FROM sessions WHERE expires_at < $1', [t]);
    await c.q("DELETE FROM login_attempts WHERE at < $1::timestamptz - interval '1 day'", [t]);
    await c.q('DELETE FROM reminders WHERE remind_on < $1::date - 7', [riyadhDay(+t)]);
    return c.q("SELECT id FROM files WHERE design_id IS NULL AND created_at < $1::timestamptz - interval '1 day' LIMIT 100", [t]);
  });
  if (!old.length) return;
  const ids = old.map((f) => f.id);
  await dropObjects(ids);
  await sys((c) => c.q('DELETE FROM files WHERE id = ANY($1) AND design_id IS NULL', [ids]));
}
