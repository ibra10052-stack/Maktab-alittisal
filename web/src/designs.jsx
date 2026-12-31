import { useEffect, useRef, useState } from 'preact/hooks';
import { ar, isMonth, longG, longH, riyadhDay } from './dates.js';
import { api, at, ASSOCS, assocOf, invalidate, message, navigate, setQuery, today, useData, useNarrow, useRoute, uuid, click } from './lib.js';
import { Confirm, Chip, DateField, DayLabel, ErrorLine, Failed, Icon, isLate, Late, Legend, Loading, Modal, MonthGrid, MonthNav, useSave } from './ui.jsx';
import { dayName } from './dates.js';

const ST = { new: 'جديد', progress: 'قيد التنفيذ', delivered: 'تم التسليم', revision: 'مطلوب تعديل' };
const State = ({ d }) => <Chip kind={`st-${d.status}`}>{ST[d.status]}</Chip>;
const late = (d) => isLate(d.due, d.status === 'delivered');
const Due = ({ iso }) => <span class="due"><span>{dayName(iso)} {longG(iso)}</span><span class="h">{longH(iso)}</span></span>;
const size = (n) => ar(n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} ك.ب` : `${(n / 1048576).toFixed(1).replace('.', '٫')} م.ب`);
const when = (t) => { const ms = Date.parse(t), d = riyadhDay(ms), h = new Date(ms + 3 * 3600000); return `${longG(d)} · ${ar(`${String(h.getUTCHours()).padStart(2, '0')}:${String(h.getUTCMinutes()).padStart(2, '0')}`)}`; };
const isImg = (m) => /^image\/(png|jpeg|gif|webp|avif)$/.test(m);

/* ---------- الرفع ---------- */
const put = (it, to, tick) => new Promise((ok, no) => {
  const x = new XMLHttpRequest();
  it.xhr = x;
  x.open('PUT', to.url);
  x.setRequestHeader('Content-Type', to.mime);
  x.upload.onprogress = (e) => { it.pct = e.total ? Math.round((e.loaded / e.total) * 100) : 0; tick(); };
  x.onload = ok; x.onerror = () => no({ code: 'net' }); x.onabort = () => no({ code: 'gone' });
  x.send(it.file);
});
const gone = (it) => { if (it.gone) throw { code: 'gone' }; };
async function send(it, tick) {
  const to = await api('POST', `uploads/${it.id}`, { name: it.file.name, size: it.file.size });
  gone(it);
  if (!to.done) await put(it, to, tick);
  // الخادم هو من يحكم باكتمال الملف وسلامته، لا رد المخزن
  await api('POST', `uploads/${it.id}/done`);
  gone(it);
}
function useFiles() {
  const [, draw] = useState(0), ref = useRef([]), alive = useRef(true), tick = () => alive.current && draw((n) => n + 1);
  const pump = () => {
    const l = ref.current, run = l.filter((i) => i.st === 'up').length;
    l.filter((i) => i.st === 'wait').slice(0, Math.max(0, 2 - run)).forEach(async (it) => {
      it.st = 'up'; it.pct = 0;
      try { await send(it, tick); it.st = 'ok'; } catch (e) { if (e.code !== 'gone') { it.st = 'bad'; it.err = e.code === 'type' || e.code === 'size' ? message(e) : 'تعذّر الرفع'; it.fatal = e.code === 'type' || e.code === 'size'; } }
      tick(); pump();
    });
    tick();
  };
  useEffect(() => () => { alive.current = false; for (const i of ref.current) { i.gone = true; if (i.st === 'up') i.xhr?.abort(); if (i.url) URL.revokeObjectURL(i.url); } }, []);
  return {
    list: ref.current,
    add: (files) => { ref.current.push(...[...files].map((file) => ({ id: uuid(), file, st: 'wait', pct: 0, url: isImg(file.type) ? URL.createObjectURL(file) : null }))); pump(); },
    remove: (it) => { it.gone = true; if (it.st === 'up') it.xhr?.abort(); ref.current = ref.current.filter((x) => x !== it); if (it.url) URL.revokeObjectURL(it.url); if (it.st === 'ok' || it.st === 'up') api('DELETE', `uploads/${it.id}`).catch(() => {}); pump(); },
    retry: (it) => { it.st = 'wait'; it.err = ''; pump(); },
    clear: () => { ref.current = []; tick(); },
    busy: ref.current.some((i) => i.st === 'wait' || i.st === 'up'), bad: ref.current.some((i) => i.st === 'bad'), ids: ref.current.filter((i) => i.st === 'ok').map((i) => i.id),
  };
}
function Files({ up, label }) {
  const pick = useRef();
  return (
    <div class="field"><span class="label">{label}</span>
      <ul class="files">{up.list.map((it) => (
        <li key={it.id} class={it.st}>{it.url ? <img src={it.url} alt="" /> : <span class="ficon"><Icon n="file" /></span>}
          <div class="fname"><bdi>{it.file.name}</bdi><small class={it.st === 'bad' ? 'bad' : ''}>{it.st === 'bad' ? it.err : it.st === 'ok' ? size(it.file.size) : `${ar(it.pct)}٪`}</small>{it.st === 'up' && <progress max="100" value={it.pct} />}</div>
          {it.st === 'bad' && !it.fatal && <button type="button" class="icon-btn" aria-label="إعادة المحاولة" onClick={() => up.retry(it)}><Icon n="again" /></button>}
          <button type="button" class="icon-btn" aria-label={`حذف ${it.file.name}`} onClick={() => up.remove(it)}><Icon n="x" /></button></li>))}</ul>
      <input ref={pick} type="file" multiple hidden onChange={(e) => { up.add(e.target.files); e.target.value = ''; }} />
      <button type="button" class="btn ghost" onClick={() => pick.current.click()}><Icon n="plus" />إضافة ملفات</button>
    </div>
  );
}

function Request({ assoc, onClose }) {
  const [f, setF] = useState({ title: '', content: '', due: null }), [id] = useState(uuid), up = useFiles();
  const s = useSave(async () => { const d = await api('POST', 'designs', { ...f, id, assoc, files: up.ids }); up.clear(); invalidate([`designs:${assoc}`]); onClose(); navigate(`/a/${assoc}/designs/${d.id}`); });
  const submit = (e) => {
    e.preventDefault();
    if (!f.title.trim()) return s.fail('اكتب عنوان التصميم');
    if (up.busy) return s.fail('انتظر اكتمال الرفع');
    if (up.bad) return s.fail('أعد رفع الملف المتعثر أو احذفه');
    if (!f.content.trim() && !up.ids.length) return s.fail('أضف نصًا أو مرفقًا');
    return s.save();
  };
  return (
    <Modal wide title="طلب تصميم" sub={<p class="muted">{assocOf(assoc).name}</p>} onClose={onClose}>
      <form onSubmit={submit} noValidate><div class="modal-body">
        <label class="field"><span class="label">عنوان التصميم</span><input class="input" dir="auto" maxLength={300} autoFocus value={f.title} onInput={(e) => setF({ ...f, title: e.target.value })} /></label>
        <label class="field"><span class="label">المحتوى المكتوب</span><textarea class="input" dir="auto" rows={7} maxLength={100000} value={f.content} onInput={(e) => setF({ ...f, content: e.target.value })} /></label>
        <Files up={up} label="المرفقات" />
        <DateField optional label="موعد التسليم" value={f.due} onChange={(due) => setF({ ...f, due })} />
        <ErrorLine>{s.err}</ErrorLine></div>
      <footer class="modal-foot"><button class="btn primary" disabled={s.busy || up.busy}>إرسال الطلب</button><button type="button" class="btn ghost" onClick={onClose}>إلغاء</button></footer></form>
    </Modal>
  );
}

export function Designs({ assoc, me }) {
  const { q } = useRoute(), narrow = useNarrow(), designer = me.role === 'designer';
  const cal = designer && q.get('v') === 'cal', ym = isMonth(q.get('m')) ? q.get('m') : today().slice(0, 7);
  const { data, error, loading, reload } = useData(assoc ? `designs?assoc=${assoc}` : 'designs', assoc ? [`designs:${assoc}`] : ASSOCS.map((a) => `designs:${a.id}`)), [only, setOnly] = useState(null), all = (data || []).filter((d) => !only || d.assoc === only);
  const [form, setForm] = useState(false), [day, setDay] = useState(null);
  const items = all.filter((d) => d.due).map((d) => ({ ...d, date: d.due, done: d.status === 'delivered' }));
  const row = (d) => { const h = `/a/${d.assoc}/designs/${d.id}`; return (
    <article key={d.id} class={`work task a-${d.assoc} b-${d.status}`}><a class="work-title" href={at(h)} onClick={click(h)} dir="auto">{d.title}</a><div class="work-meta"><State d={d} />{late(d) && <Late />}</div></article>); };
  return (
    <section class="panel">
      <div class="tools"><h1>التصاميم</h1>
        {designer && <div class="seg" role="group" aria-label="طريقة العرض"><button type="button" aria-pressed={!cal} onClick={() => setQuery({ v: null })}>قائمة</button><button type="button" aria-pressed={cal} onClick={() => setQuery({ v: 'cal' })}>تقويم</button></div>}
        {cal && <MonthNav ym={ym} onMonth={(m) => setQuery({ m })} />}
        {!designer && <button type="button" class="btn primary" onClick={() => setForm(true)}><Icon n="plus" />طلب تصميم</button>}</div>
      {!assoc && <Legend only={only} onOnly={setOnly} />}
      {loading && <Loading />}{error && <Failed retry={reload} />}
      {cal ? <MonthGrid ym={ym} items={items} narrow={narrow} selected={day} dot={(d) => `s-${d.status}`} renderItem={row} onMore={setDay} /> : data && (all.length ? (
        <ul class="dlist">{all.map((d) => { const h = `/a/${d.assoc}/designs/${d.id}`; return (
          <li key={d.id} class={`a-${d.assoc} b-${d.status}`}><a href={at(h)} onClick={click(h)}><span class="dname"><strong dir="auto">{d.title}</strong>{!assoc && <small>{assocOf(d.assoc).name}</small>}</span><span class="who">{d.requester}</span><span class="stt"><State d={d} />{late(d) && <Late />}</span>{d.due ? <Due iso={d.due} /> : <span class="due" />}</a></li>); })}</ul>
      ) : <p class="empty">لا توجد طلبات</p>)}
      {day && <Modal title={dayName(day)} sub={<DayLabel iso={day} name={false} />} onClose={() => setDay(null)}><div class="modal-body daylist">{items.filter((d) => d.date === day).map(row)}</div></Modal>}
      {form && <Request assoc={assoc} onClose={() => setForm(false)} />}
    </section>
  );
}

function FileRow({ f, toast }) {
  const [src, setSrc] = useState(null), [big, setBig] = useState(false);
  const view = () => api('GET', `files/${f.id}?view=1`).then((r) => { setSrc(r.url); return r.url; });
  useEffect(() => { if (isImg(f.mime)) view().catch(() => {}); }, [f.id]);
  const get = async () => {
    try { const { url } = await api('GET', `files/${f.id}`), a = document.createElement('a'); a.href = url; a.download = f.name; document.body.append(a); a.click(); a.remove(); } catch (e) { toast(e.code === 'net' ? message(e) : 'تعذّر التنزيل'); }
  };
  return (
    <li>{isImg(f.mime) ? <button type="button" class="thumb" aria-label={`عرض ${f.name}`} onClick={() => view().then(() => setBig(true), () => toast('تعذّر العرض'))}>{src && <img src={src} alt="" />}</button> : <span class="ficon"><Icon n="file" /></span>}
      <div class="fname"><bdi>{f.name}</bdi><small>{size(f.size)}</small></div>
      <button type="button" class="btn small" onClick={get} aria-label={`تنزيل ${f.name}`}><Icon n="get" s={16} />تنزيل</button>
      {big && <Modal wide title={f.name} onClose={() => setBig(false)}><div class="modal-body view"><img src={src} alt={f.name} /></div></Modal>}</li>
  );
}
const FileList = ({ files, toast }) => <ul class="files">{files.map((f) => <FileRow key={f.id} f={f} toast={toast} />)}</ul>;
const Note = ({ r }) => <blockquote class="note"><p class="pre" dir="auto">{r.note}</p><footer>{r.author} · {when(r.created_at)}</footer></blockquote>;

function Deliver({ d, refresh }) {
  const up = useFiles(), [id, setId] = useState(uuid);
  const s = useSave(async () => { await api('POST', `designs/${d.id}/deliver`, { id, files: up.ids }); up.clear(); setId(uuid()); refresh(); });
  const go = () => (up.busy ? s.fail('انتظر اكتمال الرفع') : up.bad ? s.fail('أعد رفع الملف المتعثر أو احذفه') : !up.ids.length ? s.fail('أضف ملف التسليم') : s.save());
  return <div class="deliver"><Files up={up} label="ملفات التسليم" /><ErrorLine>{s.err || (s.clash && 'تغيّرت حالة الطلب')}</ErrorLine><button type="button" class="btn primary" disabled={s.busy || up.busy || !up.list.length} onClick={go}>تسليم</button></div>;
}
function Revise({ d, onClose, refresh }) {
  const [note, setNote] = useState(''), [id] = useState(uuid);
  const s = useSave(async () => { await api('POST', `designs/${d.id}/revise`, { id, note }); refresh(); onClose(); });
  return <Modal title="طلب تعديل" sub={<p class="muted" dir="auto">{d.title}</p>} onClose={onClose}><form noValidate onSubmit={(e) => { e.preventDefault(); if (note.trim()) s.save(); else s.fail('اكتب التعديل المطلوب'); }}>
    <div class="modal-body"><label class="field"><span class="label">التعديل المطلوب</span><textarea class="input" dir="auto" rows={6} autoFocus maxLength={20000} value={note} onInput={(e) => setNote(e.target.value)} /></label><ErrorLine>{s.err || (s.clash && 'تغيّرت حالة الطلب')}</ErrorLine></div>
    <footer class="modal-foot"><button class="btn primary" disabled={s.busy}>إرسال</button><button type="button" class="btn ghost" onClick={onClose}>إلغاء</button></footer></form></Modal>;
}
function DueForm({ d, onClose, refresh }) {
  const [due, setDue] = useState(d.due), s = useSave(async (v) => { await api('PATCH', `designs/${d.id}`, { due, version: v ?? d.version }); refresh(); onClose(); });
  return <Modal title="موعد التسليم" sub={<p class="muted" dir="auto">{d.title}</p>} onClose={onClose}>
    <div class="modal-body"><DateField optional startOpen={!d.due} label="الموعد" value={due} onChange={setDue} />
      {s.clash && <div class="clash" role="alert"><strong>عُدّل من جهاز آخر</strong><p>{ST[s.clash.status]}</p>{s.clash.due ? <DayLabel iso={s.clash.due} /> : <p>بلا موعد</p>}<div><button type="button" class="btn small" onClick={() => { refresh(); onClose(); }}>اعتماد الأحدث</button><button type="button" class="btn small ghost" onClick={() => s.save(s.clash.version)}>حفظ تعديلي</button></div></div>}
      <ErrorLine>{s.err}</ErrorLine></div>
    <footer class="modal-foot"><button type="button" class="btn primary" disabled={s.busy} onClick={() => s.save()}>حفظ</button><button type="button" class="btn ghost" onClick={onClose}>إلغاء</button></footer></Modal>;
}

export function Design({ assoc, id, me, toast }) {
  const { data: d, error, loading, reload } = useData(`designs/${id}`, [`designs:${assoc}`]);
  const [mode, setMode] = useState(null), designer = me.role === 'designer';
  const refresh = () => invalidate([`designs:${assoc}`]);
  const take = useSave(async () => { await api('POST', `designs/${id}/receive`); refresh(); });
  useEffect(() => { api('POST', 'read', { item: id }).catch(() => {}); }, [id]);
  if (error || (d && d.assoc !== assoc)) return <section class="panel"><Failed text={error && error.status !== 404 ? 'تعذّر التحميل' : 'لم يعد هذا الطلب موجودًا'} retry={error && error.status !== 404 && reload} /></section>;
  if (loading) return <section class="panel"><Loading /></section>;
  const [last, ...old] = d.deliveries, pend = d.status === 'revision' ? d.revisions[0] : null, copy = () => navigator.clipboard.writeText(d.content).then(() => toast('نُسخ النص'), () => toast('تعذّر النسخ'));
  const noteAfter = (seq) => d.revisions.find((r) => r.after_seq === seq);
  return (
    <section class={`panel design b-${d.status}`}>
      <header class="dhead"><div class="line"><State d={d} />{late(d) && <Late />}<span class="muted">طلب {ar(d.number)}</span>{!designer && <button type="button" class="icon-btn del" aria-label="حذف الطلب" onClick={() => setMode('del')}><Icon n="trash" /></button>}</div><h1 dir="auto">{d.title}</h1>
        <dl class="facts"><div><dt>الجمعية</dt><dd>{assocOf(d.assoc).name}</dd></div><div><dt>صاحب الطلب</dt><dd>{d.requester}</dd></div>
          {(d.due || !designer) && <div><dt>موعد التسليم</dt><dd>{d.due ? <Due iso={d.due} /> : <span class="muted">بلا موعد</span>}{!designer && <button type="button" class="icon-btn" aria-label="تعديل موعد التسليم" onClick={() => setMode('due')}><Icon n="edit" s={18} /></button>}</dd></div>}</dl>
        {designer && d.status === 'new' && <><ErrorLine>{take.err}</ErrorLine><button type="button" class="btn primary" disabled={take.busy} onClick={() => take.save()}>استلام</button></>}
      </header>
      {pend && <section class="block"><h2>التعديل المطلوب</h2><Note r={pend} /></section>}
      {designer && (d.status === 'progress' || d.status === 'revision') && <section class="block"><Deliver d={d} refresh={refresh} /></section>}
      {last && <section class="block"><h2>{designer && d.status === 'revision' ? 'التسليم السابق' : 'ملفات التسليم'}</h2><p class="muted">النسخة {ar(last.seq)} · {when(last.created_at)}</p><FileList files={last.files} toast={toast} />
        {!designer && d.status === 'delivered' && <button type="button" class="btn" onClick={() => setMode('revise')}><Icon n="edit" s={18} />طلب تعديل</button>}
        {old.length > 0 && <details class="old"><summary>النسخ السابقة</summary>{old.map((v) => <div key={v.id} class="ver"><h3>النسخة {ar(v.seq)}</h3><p class="muted">{when(v.created_at)}</p><FileList files={v.files} toast={toast} />{noteAfter(v.seq) && <Note r={noteAfter(v.seq)} />}</div>)}</details>}</section>}
      {d.content.trim() && <section class="block"><div class="bh"><h2>المحتوى المكتوب</h2><button type="button" class="btn small ghost" onClick={copy}><Icon n="copy" s={16} />نسخ</button></div><p class="pre content" dir="auto">{d.content}</p></section>}
      {d.files.length > 0 && <section class="block"><h2>مرفقات الطلب</h2><FileList files={d.files} toast={toast} /></section>}
      {mode === 'due' && <DueForm d={d} refresh={refresh} onClose={() => setMode(null)} />}
      {mode === 'del' && <Confirm title={`حذف طلب «${d.title}»؟`} text={d.files.length || d.deliveries.length ? 'ستُحذف معه ملفاته' : null} onClose={() => setMode(null)} onYes={async () => {
        try { await api('DELETE', `designs/${id}?version=${d.version}`); } catch (e) { if (e.status === 409) { reload(); setMode(null); toast('تغيّر الطلب، راجعه ثم احذفه'); return; } throw e; }
        navigate(`/a/${assoc}/designs`, { replace: true, stay: false }); refresh();
      }} />}
      {mode === 'revise' && <Revise d={d} refresh={refresh} onClose={() => setMode(null)} />}
    </section>
  );
}
