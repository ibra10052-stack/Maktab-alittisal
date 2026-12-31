import { useEffect, useReducer, useRef, useState } from 'preact/hooks';
import { RealtimeClient } from '@supabase/realtime-js';
import { riyadhDay } from './dates.js';

const meta = (n) => document.querySelector(`meta[name="${n}"]`).content;
// الموقع منشور تحت مسار المستودع، والخادم على نطاق آخر
const BASE = meta('base').replace(/\/$/, ''), API = meta('api') + '/';
// الخادم يعمل بجوار القاعدة لا بجوار المتصفح، فلا يعبر كل استعلام المسافة بينهما
const REGION = 'forceFunctionRegion=' + meta('region');
export const at = (path) => BASE + path;

export const ASSOCS = [
  { id: 'youth', name: 'جمعية آفاق الخير الشبابية', short: 'آفاق الخير الشبابية' },
  { id: 'huda', name: 'جمعية آفاق الهدى للعناية بالمساجد', short: 'آفاق الهدى' },
  { id: 'shifa', name: 'جمعية شفا للتنمية الصحية المستدامة', short: 'شفا' },
];
export const assocOf = (id) => ASSOCS.find((a) => a.id === id);
export const uuid = () => crypto.randomUUID();

/* ---------- الخادم ---------- */
const KEY = 'session', token = () => localStorage.getItem(KEY);
let me = null, skew = 0;
export const setMe = (u) => { me = u; };
export const setNow = (n) => { skew = n - Date.now(); };
export const today = () => riyadhDay(Date.now() + skew);

const auth = 'BroadcastChannel' in window ? new BroadcastChannel('auth') : null;
let leaving = false;
export function leave(tell = true) {
  if (leaving) return;
  leaving = true;
  cache.clear();
  document.getElementById('app').style.visibility = 'hidden';
  if (tell) auth?.postMessage('changed');
  location.reload();
}
if (auth) auth.onmessage = () => leave(false);
addEventListener('pageshow', (e) => { if (e.persisted) location.reload(); });

export class ApiError extends Error { constructor(status, code, data) { super(code); this.status = status; this.code = code; this.data = data; } }
export async function api(method, path, body) {
  let r; const t = token();
  try {
    r = await fetch(API + path + (path.includes('?') ? '&' : '?') + REGION, {
      method, cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer',
      headers: { ...(t ? { 'X-Session': t } : {}), ...(method === 'POST' || method === 'PATCH' ? { 'Content-Type': 'application/json' } : {}) },
      body: method === 'POST' || method === 'PATCH' ? JSON.stringify(body || {}) : undefined,
    });
  } catch { throw new ApiError(0, 'net'); }
  if (r.headers.get('X-Now')) setNow(+r.headers.get('X-Now'));
  if (r.status === 401 && t && token() === t && path !== 'login') localStorage.removeItem(KEY);
  // تبدّل الحساب في نافذة أخرى: لا يُعرض شيء من الجلسة السابقة
  const who = r.headers.get('X-User');
  if (me && (r.status === 401 || (who && +who !== me.id))) { leave(); await new Promise(() => {}); }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new ApiError(r.status, j.error, j.data);
  return j;
}
export async function login(f) { const r = await api('POST', 'login', f); localStorage.setItem(KEY, r.token); leave(); }
export const message = (e) => ({
  net: 'تعذّر الاتصال', required: 'أكمل الحقول المطلوبة', long: 'النص أطول من المسموح', empty: 'أضف نصًا أو مرفقًا', files: 'تعذّر ربط الملفات',
  type: 'نوع الملف غير مدعوم', size: 'حجم الملف أكبر من المسموح', wait: 'محاولات كثيرة، حاول لاحقًا', date: 'التاريخ غير صحيح',
  current: 'كلمة المرور الحالية غير صحيحة', short: 'ثمانية أحرف أو أكثر', same: 'اختر كلمة مرور مختلفة',
}[e.code] || (e.status === 404 ? 'لم يعد هذا العنصر موجودًا' : 'تعذّر الحفظ'));

/* ---------- البيانات الحية ---------- */
const cache = new Map(), watchers = new Set();
export function invalidate(topics) {
  const hit = (t) => topics.includes('*') || topics.includes(t);
  for (const [k, v] of cache) if (v.topics.some(hit)) v.stale = true;
  for (const w of watchers) if (w.topics.some(hit)) w.run();
}
export function useData(path, topics) {
  const [, draw] = useReducer((x) => x + 1, 0);
  const st = useRef({ err: null, seq: 0 }).current;
  const load = async () => {
    if (!path) return;
    const n = ++st.seq;
    try {
      const data = await api('GET', path);
      if (n !== st.seq) return;
      cache.set(path, { data, topics }); st.err = null;
    } catch (e) {
      if (n !== st.seq) return;
      st.err = { path, e };
      if (e.status === 404 || e.status === 403) cache.delete(path);
    }
    draw();
  };
  useEffect(() => {
    if (!path) return undefined;
    const w = { topics, run: load };
    watchers.add(w); load();
    return () => { watchers.delete(w); st.seq++; };
  }, [path]);
  const data = path ? cache.get(path)?.data : undefined;
  const err = st.err?.path === path ? st.err.e : null;
  return { data, error: err, loading: !data && !err, reload: () => { st.err = null; draw(); load(); } };
}

const netWatch = new Set();
let online = true;
const setOnline = (v) => { if (v !== online) { online = v; netWatch.forEach((f) => f(v)); } };
export function useOnline() { const [v, s] = useState(online); useEffect(() => { netWatch.add(s); return () => netWatch.delete(s); }, []); return v; }
let live, rt, timer;
/** قناة الجلسة: تصل منها أسماء ما تغيّر فقط، ثم تُقرأ البيانات من الخادم بصلاحية صاحبها. */
export function connect(to = live) {
  live = to;
  rt?.disconnect();
  const mine = rt = new RealtimeClient(live.url.replace(/^http/, 'ws') + '/realtime/v1', { params: { apikey: live.key }, heartbeatIntervalMs: 15000 });
  const lost = (ms) => { clearTimeout(timer); timer = setTimeout(() => setOnline(false), ms); };
  lost(8000);
  mine.channel(live.channel).on('broadcast', { event: 'x' }, ({ payload }) => {
    if (mine !== rt) return;
    if (payload.out) leave(); else if (payload.topics) invalidate(payload.topics);
  }).subscribe((st) => {
    if (mine !== rt) return;
    // ما فات قبل الاتصال أو أثناء انقطاعه يُجلب كاملًا
    if (st === 'SUBSCRIBED') { clearTimeout(timer); setOnline(true); invalidate(['*']); } else lost(3000);
  });
}
// عند منتصف ليل الرياض تتبدل علامة اليوم والمتأخر في الشاشات المفتوحة
let day = today();
setInterval(() => { if (me && today() !== day) { day = today(); invalidate(['*']); } }, 5000);
let hiddenAt = 0;
/** الموقع المثبّت على الشاشة الرئيسية لا زر تحديث فيه، فيلتقط النسخة الجديدة عند العودة إليه، ولا يقطع نافذة مفتوحة أو رفعًا. */
async function fresh() {
  const file = (h) => h.match(/assets\/app-[\w-]+\.js/)?.[0];
  try {
    const next = file(await (await fetch(at('/'), { cache: 'no-store' })).text());
    if (next && next !== file(document.querySelector('script[src]').src) && !document.querySelector('dialog[open], .files li')) location.reload();
  } catch { /* يُعاد في العودة التالية */ }
}
document.addEventListener('visibilitychange', () => {
  if (!me) return;
  if (document.hidden) hiddenAt = Date.now();
  else if (Date.now() - hiddenAt > 20000) { connect(); fresh(); }
});
addEventListener('online', () => { if (me) connect(); });
addEventListener('offline', () => { if (me) setOnline(false); });

/* ---------- المسارات وموضع التمرير ---------- */
history.scrollRestoration = 'manual';
const routeWatch = new Set();
export const place = () => ({ path: location.pathname.slice(BASE.length) || '/', q: new URLSearchParams(location.search) });
const keep = () => history.replaceState({ ...history.state, y: scrollY }, '');
let settle;
addEventListener('scroll', () => { clearTimeout(settle); settle = setTimeout(keep, 120); }, { passive: true });
let restoring = 0;
function restore(y) {
  const until = Date.now() + 2500, n = ++restoring;
  const go = () => {
    if (n !== restoring) return;
    scrollTo(0, y);
    if (Math.abs(scrollY - y) > 2 && Date.now() < until) requestAnimationFrame(go);
  };
  requestAnimationFrame(go);
}
['wheel', 'touchstart', 'keydown'].forEach((t) => addEventListener(t, () => { restoring++; }, { passive: true }));
export function navigate(url, { replace = false, stay = replace } = {}) {
  clearTimeout(settle);
  if (replace) history.replaceState({ ...history.state }, '', at(url));
  else { keep(); history.pushState({}, '', at(url)); }
  if (!stay) { restoring++; scrollTo(0, 0); }
  routeWatch.forEach((f) => f());
}
addEventListener('popstate', (e) => { clearTimeout(settle); routeWatch.forEach((f) => f()); restore(e.state?.y || 0); });
export function useRoute() {
  const [r, set] = useState(place);
  useEffect(() => { const f = () => set(place()); routeWatch.add(f); f(); return () => routeWatch.delete(f); }, []);
  return r;
}
export const setQuery = (o) => {
  const q = new URLSearchParams(location.search);
  for (const [k, v] of Object.entries(o)) if (v == null) q.delete(k); else q.set(k, v);
  navigate(place().path + (q.size ? '?' + q : ''), { replace: true });
};
export const click = (href, before) => (e) => {
  if (e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey) return;
  e.preventDefault(); before?.(); navigate(href);
};
export function useNarrow(px = 760) {
  const m = useRef(matchMedia(`(max-width:${px}px)`)).current;
  const [v, s] = useState(m.matches);
  useEffect(() => { const f = () => s(m.matches); m.addEventListener('change', f); return () => m.removeEventListener('change', f); }, []);
  return v;
}

/* ---------- إشعارات الجوال ---------- */
const canPush = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
// iPadOS يعرّف نفسه كجهاز ماك، ويميزه تعدد نقاط اللمس
const needsInstall = () => (/iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) && !navigator.standalone;
const keyBytes = (k) => Uint8Array.from(atob(k.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
export async function pushState() {
  if (!canPush()) return needsInstall() ? 'install' : 'none';
  if (Notification.permission === 'denied') return 'denied';
  const reg = await navigator.serviceWorker.getRegistration(at('/'));
  const sub = await reg?.pushManager.getSubscription();
  if (!sub) return 'off';
  // اشتراك باقٍ من حساب آخر على الجهاز يُلغى
  if (localStorage.getItem('push') !== String(me.id)) { await sub.unsubscribe(); return 'off'; }
  try { await api('POST', 'push', sub.toJSON()); return 'on'; } catch { return 'off'; }
}
export async function pushOn() {
  if (!canPush()) return 'none';
  if ((await Notification.requestPermission()) !== 'granted') return Notification.permission === 'denied' ? 'denied' : 'off';
  await navigator.serviceWorker.register(at('/sw.js'), { scope: at('/') });
  const reg = await navigator.serviceWorker.ready, { key } = await api('GET', 'push');
  await (await reg.pushManager.getSubscription())?.unsubscribe();
  const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(key) });
  let r;
  try { r = await api('POST', 'push', { ...sub.toJSON(), hello: true }); } catch (e) { await sub.unsubscribe(); throw e; }
  localStorage.setItem('push', String(me.id));
  if (r.sent === false) throw new ApiError(502, 'hello');
  return 'on';
}
export async function pushOff() {
  localStorage.removeItem('push');
  if (canPush()) {
    const reg = await navigator.serviceWorker.getRegistration(at('/'));
    await (await reg?.pushManager.getSubscription())?.unsubscribe();
    for (const n of (await reg?.getNotifications?.()) || []) n.close();
  }
  await api('POST', 'pushoff');
  return 'off';
}
export async function logout() {
  await pushOff().catch(() => {});
  await api('POST', 'logout');
  localStorage.removeItem(KEY);
  sessionStorage.clear();
  leave();
}
navigator.serviceWorker?.addEventListener('message', (e) => { if (e.data?.go?.startsWith(BASE + '/')) navigate(e.data.go.slice(BASE.length)); });
