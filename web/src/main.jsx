import { render } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { ar, dayName, longG, longH, addDays, riyadhDay } from './dates.js';
import { api, at, ASSOCS, assocOf, click, connect, invalidate, login, logout, message, navigate, place, pushOff, pushOn, pushState, setMe, setNow, today, useData, useOnline, useRoute } from './lib.js';
import { ErrorLine, Failed, Icon, Loading, Modal, useSave } from './ui.jsx';
import { Plan, Project, Projects } from './plan.jsx';
import { Month } from './tasks.jsx';
import { Design, Designs } from './designs.jsx';

function Login() {
  const [f, setF] = useState({ username: '', password: '' }), [show, setShow] = useState(false), [err, setErr] = useState(''), [busy, setBusy] = useState(false);
  const go = async (e) => {
    e.preventDefault(); if (busy) return; setBusy(true); setErr('');
    try { await login(f); } catch (x) { setErr(x.status === 401 ? 'تحقق من اسم المستخدم وكلمة المرور' : x.status === 429 || x.code === 'net' ? message(x) : 'تعذّر الدخول'); setBusy(false); }
  };
  return (
    <main class="login"><form class="panel" onSubmit={go}><h1>مكتب الاتصال</h1>
      <label class="field"><span class="label">اسم المستخدم</span><input class="input" name="username" autoComplete="username" autoCapitalize="none" autoCorrect="off" spellCheck={false} required value={f.username} onInput={(e) => setF({ ...f, username: e.target.value })} /></label>
      <div class="field"><label class="label" for="pw">كلمة المرور</label><div class="pw"><input class="input" id="pw" name="password" dir="ltr" type={show ? 'text' : 'password'} autoComplete="current-password" required value={f.password} onInput={(e) => setF({ ...f, password: e.target.value })} />
        <button type="button" class="icon-btn" aria-label={show ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'} aria-pressed={show} onClick={() => setShow(!show)}><Icon n="eye" /></button></div></div>
      <ErrorLine>{err}</ErrorLine><button class="btn primary full" disabled={busy}>تسجيل الدخول</button></form></main>
  );
}

const KIND = {
  work_added: () => 'عمل جديد', work_done: (n) => `أنجزه ${n.actor}`, design_new: () => 'طلب تصميم جديد', design_received: () => 'قيد التنفيذ', design_delivered: () => 'تم التسليم',
  design_revision: () => 'مطلوب تعديل', design_due: () => 'تغيّر موعد التسليم',
};
const kindText = (n) => (KIND[n.kind] ? KIND[n.kind](n) : n.date === today() ? 'موعده اليوم' : n.date === addDays(today(), 1) ? 'موعده غدًا' : 'تذكير');
function Pop({ onClose, label, children }) {
  const ref = useRef();
  useEffect(() => {
    const out = (e) => { if (!ref.current?.parentNode.contains(e.target)) onClose(); }, esc = (e) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('pointerdown', out); document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('pointerdown', out); document.removeEventListener('keydown', esc); };
  }, []);
  return <div class="pop" ref={ref} role="dialog" aria-label={label}>{children}</div>;
}
function Bell() {
  const [open, setOpen] = useState(false), { data, error, reload } = useData('bell', ['bell', 'tasks']);
  const n = data?.unread || 0, go = (type, id, nid) => { setOpen(false); if (nid) api('POST', 'read', { id: nid }).then(() => invalidate(['bell'])).catch(() => {}); navigate(`/go/${type}/${id}`); };
  const all = () => api('POST', 'read', { all: true, upto: Math.max(...data.list.map((x) => x.id)) }).then(() => invalidate(['bell']), () => {});
  return (
    <div class="holder"><button type="button" class="icon-btn" aria-label={n ? `الإشعارات، ${ar(n)} غير مقروء` : 'الإشعارات'} aria-expanded={open} onClick={() => setOpen(!open)}><Icon n="bell" s={24} />{n > 0 && <span class="badge">{n > 99 ? '+٩٩' : ar(n)}</span>}</button>
      {open && <Pop label="الإشعارات" onClose={() => setOpen(false)}>
        {!data && (error ? <Failed retry={reload} /> : <Loading />)}
        {data && !data.late.length && !data.list.length && <p class="empty">لا توجد إشعارات</p>}
        {data?.late.length > 0 && <><h2>متأخر</h2><ul>{data.late.map((x) => <li key={x.type + x.id}><button type="button" onClick={() => go(x.type, x.id)}><i class={`a-${x.assoc}`} /><strong dir="auto">{x.title}</strong><span>{assocOf(x.assoc).name}</span><span>{dayName(x.date)} {longG(x.date)}، {longH(x.date)}</span></button></li>)}</ul></>}
        {data?.list.length > 0 && <><div class="bh"><h2>الإشعارات</h2>{n > 0 && <button type="button" class="link" onClick={all}>قراءة الكل</button>}</div><ul>{data.list.map((x) => <li key={x.id} class={x.read ? 'read' : 'unread'}><button type="button" onClick={() => go(x.type, x.item_id, x.read ? 0 : x.id)}><i class={`a-${x.assoc}`} /><strong dir="auto">{x.title}</strong><span>{kindText(x)} · {assocOf(x.assoc).name}</span><span>{longG(riyadhDay(Date.parse(x.created_at)))}</span></button></li>)}</ul></>}
      </Pop>}</div>
  );
}
function Password({ onClose, toast }) {
  const [f, setF] = useState({ current: '', next: '', again: '' }), s = useSave(async () => { await api('POST', 'password', { current: f.current, next: f.next }); toast('تغيّرت كلمة المرور'); onClose(); });
  const F = ({ k, label, ac }) => <label class="field"><span class="label">{label}</span><input class="input" dir="ltr" type="password" autoComplete={ac} value={f[k]} onInput={(e) => setF({ ...f, [k]: e.target.value })} /></label>;
  return <Modal title="تغيير كلمة المرور" onClose={onClose}><form noValidate onSubmit={(e) => { e.preventDefault(); if (f.next !== f.again) s.fail('الكلمتان غير متطابقتين'); else s.save(); }}><div class="modal-body">{F({ k: 'current', label: 'كلمة المرور الحالية', ac: 'current-password' })}{F({ k: 'next', label: 'كلمة المرور الجديدة', ac: 'new-password' })}{F({ k: 'again', label: 'تأكيد كلمة المرور', ac: 'new-password' })}<ErrorLine>{s.err}</ErrorLine></div>
    <footer class="modal-foot"><button class="btn primary" disabled={s.busy}>حفظ</button><button type="button" class="btn ghost" onClick={onClose}>إلغاء</button></footer></form></Modal>;
}
const PUSH = { install: 'من الشاشة الرئيسية', on: 'مفعّلة', off: 'غير مفعّلة', denied: 'محظورة من الجهاز', none: 'غير مدعومة' };
const pushWatch = new Set();
function usePush(toast) {
  const [push, set] = useState(null), [busy, setBusy] = useState(false), [steps, setSteps] = useState(false);
  const share = (v) => pushWatch.forEach((f) => f(v));
  useEffect(() => { pushWatch.add(set); pushState().then(set, () => {}); return () => pushWatch.delete(set); }, []);
  const flip = async () => {
    if (push === 'install') { setSteps(true); return; }
    if (busy || push === null) return; setBusy(true);
    try { share(await (push === 'on' ? pushOff() : pushOn())); } catch (e) { pushState().then(share, () => {}); toast(e.code === 'hello' ? 'فُعّلت، ولم يصل الإشعار التجريبي' : 'تعذّر التفعيل'); }
    setBusy(false);
  };
  const guide = steps && <Modal title="تفعيل الإشعارات" onClose={() => setSteps(false)}><div class="modal-body"><ol class="steps"><li>زر المشاركة في Safari</li><li>إضافة إلى الشاشة الرئيسية</li><li>فتح الموقع من أيقونته</li><li>تفعيل الإشعارات</li></ol></div></Modal>;
  return { push, busy, flip, guide };
}
function AskPush({ me, toast }) {
  const key = 'later-' + me.id, [hide, setHide] = useState(Boolean(localStorage.getItem(key))), { push, busy, flip, guide } = usePush(toast);
  if (hide || (push !== 'off' && push !== 'install')) return null;
  return <div class="askpush"><button type="button" class="btn primary" disabled={busy} onClick={flip}><Icon n="bell" />تفعيل الإشعارات</button><button type="button" class="icon-btn" aria-label="إخفاء" onClick={() => { localStorage.setItem(key, '1'); setHide(true); }}><Icon n="x" /></button>{guide}</div>;
}
function Account({ me, toast }) {
  const [open, setOpen] = useState(false), [pw, setPw] = useState(false), { push, busy, flip, guide } = usePush(toast);
  return (
    <div class="holder"><button type="button" class="user" aria-expanded={open} onClick={() => setOpen(!open)}>{me.name}<Icon n="down" s={16} /></button>
      {open && <Pop label="الحساب" onClose={() => setOpen(false)}><ul class="menu">
        <li><button type="button" onClick={() => { setOpen(false); setPw(true); }}>تغيير كلمة المرور</button></li>
        <li><button type="button" role="switch" aria-checked={push === 'on'} disabled={busy} onClick={flip}>إشعارات الجوال<small>{PUSH[push] || ''}</small></button></li>
        <li><button type="button" onClick={() => logout().catch(() => toast('تعذّر الاتصال'))}>تسجيل الخروج</button></li></ul></Pop>}
      {pw && <Password toast={toast} onClose={() => setPw(false)} />}{guide}</div>
  );
}

const toCal = () => { if (place().path !== '/') navigate('/'); setTimeout(() => document.getElementById('mycal')?.scrollIntoView(), 30); };
function Top({ me, assoc, home, toast }) {
  const online = useOnline();
  return (
    <header class={home ? 'top home' : 'top'}>
      {!home && <div class="brand"><strong>مكتب الاتصال</strong>{assoc && <span>{assoc.name}</span>}</div>}
      {!online && <span class="offline" role="status">لا يوجد اتصال</span>}
      <nav>{!home && <a class="navbtn" href={at('/')} onClick={click('/')}><Icon n="home" s={22} /><span>الرئيسية</span></a>}
        {me.role === 'director' && <button type="button" class="navbtn frame" onClick={toCal}><Icon n="cal" s={22} /><span>تقويمي</span></button>}
        <Bell /><Account me={me} toast={toast} /></nav>
    </header>
  );
}
const isManager = (me) => me.role === 'director' || me.role === 'assistant';
const Home = ({ me, toast }) => (
  <><div class="homehead"><h1 class="big">مكتب الاتصال</h1><AskPush me={me} toast={toast} /></div>
    {me.role === 'designer' ? <Designs me={me} toast={toast} /> : <div class="cards">{ASSOCS.map((a) => { const h = isManager(me) ? `/a/${a.id}` : `/a/${a.id}/designs`; return <a key={a.id} class={`card a-${a.id}`} href={at(h)} aria-label={a.name} onClick={click(h)}><img src={at(`/img/${a.id}-w.png`)} alt="" /></a>; })}</div>}
    {me.role === 'director' && <div class="mine"><Month toast={toast} /></div>}</>
);

const lastPlan = {};
function Assoc({ a, rest, me, toast }) {
  const base = `/a/${a.id}`, page = rest[0], r = useRoute(), manager = isManager(me);
  if (manager && !page) lastPlan[a.id] = base + (r.q.size ? '?' + r.q : '');
  const L = ({ to, icon, children, on }) => <a class={`tab${on ? ' on' : ''}`} href={at(to)} aria-current={on ? 'page' : undefined} onClick={click(to)}><Icon n={icon} s={22} />{children}</a>;
  const plan = lastPlan[a.id] || base;
  return (
    <div class={`assoc a-${a.id}`}>
      {manager && <div class="tabs"><L to={`${base}/designs`} icon="pen" on={page === 'designs'}>التصاميم</L><L to={`${base}/projects`} icon="folder" on={page === 'projects'}>خطط المشاريع</L></div>}
      {(page && (manager || rest[1])) && (me.role === 'designer' ? <p class="crumbs"><a href={at('/')} onClick={click('/')}><Icon n="prev" s={16} />التصاميم</a></p> : <p class="crumbs">{manager && <a href={at(plan)} onClick={click(plan)}><Icon n="prev" s={16} />خطة النشر</a>}{rest[1] && <a href={at(`${base}/${page}`)} onClick={click(`${base}/${page}`)}><Icon n="prev" s={16} />{page === 'projects' ? 'خطط المشاريع' : 'التصاميم'}</a>}</p>)}
      {!page && <Plan assoc={a.id} title="خطة النشر" toast={toast} />}
      {page === 'projects' && (rest[1] ? <Project key={rest[1]} assoc={a.id} id={rest[1]} toast={toast} /> : <Projects assoc={a.id} />)}
      {page === 'designs' && (rest[1] ? <Design key={rest[1]} assoc={a.id} id={rest[1]} me={me} toast={toast} /> : <Designs assoc={a.id} me={me} />)}
    </div>
  );
}
function Go({ type, id }) {
  const [err, setErr] = useState(null);
  useEffect(() => {
    const url = { work: 'works', task: 'tasks', design: 'designs' }[type];
    if (!url) { setErr({ status: 404 }); return; }
    api('GET', `${url}/${id}`).then((x) => {
      api('POST', 'read', { item: id }).then(() => invalidate(['bell'])).catch(() => {});
      navigate(type === 'work' ? `/a/${x.assoc}?m=${x.date.slice(0, 7)}&w=${id}` : type === 'task' ? `/?m=${x.date.slice(0, 7)}&d=${x.date}&t=${id}` : `/a/${x.assoc}/designs/${id}`, { replace: true, stay: false });
    }, setErr);
  }, [type, id]);
  return err ? <section class="panel"><Failed text={err.status === 0 ? 'تعذّر الاتصال' : 'لم يعد هذا العنصر موجودًا'} /></section> : <Loading />;
}
function Bounce({ to }) { useEffect(() => navigate(to, { replace: true }), []); return null; }

function App({ me }) {
  const { path } = useRoute(), p = path.split('/').filter(Boolean), [msg, setMsg] = useState(''), timer = useRef();
  const toast = (t) => { setMsg(t); clearTimeout(timer.current); timer.current = setTimeout(() => setMsg(''), 4000); };
  const a = p[0] === 'a' && assocOf(p[1]);
  let page = null, back = false;
  if (!p.length) page = <Home me={me} toast={toast} />;
  else if (a && me.role === 'designer' && !(p[2] === 'designs' && p[3])) page = <Bounce key={path} to="/" />;
  else if (a && !isManager(me) && p[2] !== 'designs') page = <Bounce key={path} to={`/a/${a.id}/designs`} />;
  else if (a && (!p[2] || p[2] === 'projects' || p[2] === 'designs')) page = <Assoc key={a.id} a={a} rest={p.slice(2)} me={me} toast={toast} />;
  else if (p[0] === 'go') page = <Go key={path} type={p[1]} id={p[2]} />;
  else { page = <Bounce key={path} to="/" />; back = true; }
  return <><Top me={me} assoc={a} home={!p.length && !back} toast={toast} /><main>{page}</main><div class="toast" role="status" hidden={!msg}>{msg}</div></>;
}
function Root() {
  const [st, set] = useState(null);
  const load = () => { set(null); api('GET', 'me').then((r) => { setMe(r.user); setNow(r.now); connect(r.live); set(r.user); }, (e) => set(e.status === 401 ? 'login' : 'err')); };
  useEffect(load, []);
  return st === null ? <Loading /> : st === 'login' ? <Login /> : st === 'err' ? <Failed text="تعذّر الاتصال" retry={load} /> : <App me={st} />;
}
// لا يعمل الموقع داخل إطار موقع آخر
if (top === self) render(<Root />, document.getElementById('app'));
