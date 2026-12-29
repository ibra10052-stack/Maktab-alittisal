import { useEffect, useState } from 'preact/hooks';
import { ar, dayName, isMonth, longG, longH } from './dates.js';
import { api, at, assocOf, invalidate, message, navigate, setQuery, today, useData, useNarrow, useRoute, uuid, click } from './lib.js';
import { Chip, Clash, Confirm, DateField, DayLabel, ErrorLine, Failed, Icon, isLate, Late, Loading, Modal, MonthGrid, MonthNav, StatusBtn, useSave } from './ui.jsx';

const planName = (w) => (w.project_id ? w.project : 'خطة النشر');
const source = (w) => (w.project_id ? w.project : 'شهرية');

export function WorkForm({ work, init, assoc, project, onClose, toast }) {
  const [cur, setCur] = useState(work), [title, setTitle] = useState(work?.title || ''), [date, setDate] = useState(work?.date || init || null), [del, setDel] = useState(false);
  const [id] = useState(uuid);
  const s = useSave(async (version) => {
    if (cur) await api('PATCH', `works/${cur.id}`, { title, date, version: version ?? cur.version });
    else await api('POST', 'works', { id, assoc, project: project?.id, title, date });
    invalidate([`works:${assoc}`]);
    onClose();
  });
  const toggle = useSave(async () => { setCur(await api('PATCH', `works/${cur.id}`, { done: !cur.done, version: cur.version })); invalidate([`works:${assoc}`]); });
  const clash = s.clash || toggle.clash;
  const submit = (e) => {
    e.preventDefault();
    if (!title.trim()) return s.fail('اكتب عنوان العمل');
    if (!date) return s.fail('اختر تاريخ النشر');
    return s.save();
  };
  if (del) {
    return <Confirm title={`حذف «${cur.title}»؟`} onClose={() => setDel(false)} onYes={async () => {
      try { await api('DELETE', `works/${cur.id}?version=${cur.version}`); } catch (e) { if (e.status === 409) { setDel(false); toast('عُدّل العمل، راجعه ثم احذفه'); setCur(e.data); setTitle(e.data.title); setDate(e.data.date); return; } if (e.status !== 404) throw e; }
      invalidate([`works:${assoc}`]); onClose();
    }} />;
  }
  return (
    <Modal title={cur ? planName(cur) : project?.name || 'خطة النشر'} sub={<p class="muted">{assocOf(assoc).name}</p>} onClose={onClose}>
      <form onSubmit={submit} noValidate>
        <div class="modal-body">
          {cur && <div class="line"><StatusBtn big done={cur.done} onToggle={() => toggle.save()} />{isLate(cur.date, cur.done) && <Late />}</div>}
          <label class="field"><span class="label">عنوان العمل</span><input class="input" dir="auto" maxLength={300} value={title} autoFocus={!cur} onInput={(e) => setTitle(e.target.value)} /></label>
          <DateField label="تاريخ النشر" value={date} onChange={setDate} startOpen={!cur && !init} />
          <Clash cur={clash} onTake={() => { setCur(clash); setTitle(clash.title); setDate(clash.date); s.clear(); toggle.clear(); }} onForce={() => { setCur(clash); toggle.clear(); s.save(clash.version); }} />
          <ErrorLine>{s.err || toggle.err}</ErrorLine>
        </div>
        <footer class="modal-foot">
          <button class="btn primary" disabled={s.busy}>حفظ</button><button type="button" class="btn ghost" onClick={onClose}>إلغاء</button>
          {cur && <button type="button" class="btn ghost del" onClick={() => setDel(true)}><Icon n="trash" />حذف</button>}
        </footer>
      </form>
    </Modal>
  );
}

const WorkItem = ({ w, open, toggle }) => (
  <article class={`work${w.done ? ' is-done' : ''}`}>
    <button type="button" class="work-title" dir="auto" onClick={open}>{w.title}</button>
    <div class="work-meta"><Chip kind={w.project_id ? 'proj' : 'monthly'}><bdi>{source(w)}</bdi></Chip><StatusBtn done={w.done} onToggle={toggle} />{isLate(w.date, w.done) && <Late />}</div>
  </article>
);

export function Plan({ assoc, project, title, actions, toast }) {
  const { q } = useRoute(), narrow = useNarrow();
  const ym = isMonth(q.get('m')) ? q.get('m') : today().slice(0, 7), table = q.get('v') === 'table', wid = q.get('w');
  const { data, error, loading, reload } = useData(`works?assoc=${assoc}&month=${ym}${project ? `&project=${project.id}` : ''}`, [`works:${assoc}`, `projects:${assoc}`]);
  const [form, setForm] = useState(null), [day, setDay] = useState(null);
  useEffect(() => {
    if (!wid) return;
    api('GET', `works/${wid}`).then((w) => { if (w.assoc === assoc) setForm({ work: w }); }, (e) => toast(message(e))).finally(() => setQuery({ w: null }));
  }, [wid]);
  const toggle = async (w) => {
    try { await api('PATCH', `works/${w.id}`, { done: !w.done, version: w.version }); } catch (e) { toast(e.status === 409 ? 'تغيّر العمل، راجعه' : message(e)); }
    invalidate([`works:${assoc}`]);
  };
  const list = data || [], open = (w) => setForm({ work: w }), row = (w) => <WorkItem key={w.id} w={w} open={() => open(w)} toggle={() => toggle(w)} />;
  return (
    <section class="panel">
      <div class="tools">
        <h1 dir="auto">{title}</h1>
        <MonthNav ym={ym} onMonth={(m) => { setDay(null); setQuery({ m }); }} />
        <div class="seg" role="group" aria-label="طريقة العرض"><button type="button" aria-pressed={!table} onClick={() => setQuery({ v: null })}>تقويم</button><button type="button" aria-pressed={table} onClick={() => setQuery({ v: 'table' })}>جدول</button></div>
        <button type="button" class="btn primary" onClick={() => setForm({ init: null })}><Icon n="plus" />إضافة عمل</button>
        {actions}
      </div>
      {loading && <Loading />}
      {error && <Failed retry={reload} />}
      {table ? (!loading && !error && (list.length ? (
        <table class="table"><thead><tr><th>التاريخ</th><th>العمل</th><th>الخطة</th><th>الحالة</th></tr></thead><tbody>
          {list.map((w) => (
            <tr key={w.id}><td class="c-date"><strong>{dayName(w.date)}</strong><span>{longG(w.date)}</span><span class="h">{longH(w.date)}</span></td>
              <td class="c-title"><button type="button" class="link" dir="auto" onClick={() => open(w)}>{w.title}</button></td>
              <td><Chip kind={w.project_id ? 'proj' : 'monthly'}><bdi>{source(w)}</bdi></Chip></td>
              <td class="c-st"><StatusBtn done={w.done} onToggle={() => toggle(w)} />{isLate(w.date, w.done) && <Late />}</td></tr>
          ))}</tbody></table>
      ) : <p class="empty">لا توجد أعمال</p>)) : (
        <MonthGrid ym={ym} items={list} narrow={narrow} selected={day} dot={(w) => (w.done ? 'd-done' : isLate(w.date, w.done) ? 'd-late' : 'd-todo')}
          renderItem={row} onDay={(d) => setForm({ init: d })} onMore={setDay} />
      )}
      {day && (
        <Modal title={dayName(day)} sub={<DayLabel iso={day} name={false} />} onClose={() => setDay(null)}>
          <div class="modal-body daylist">{list.filter((w) => w.date === day).map(row)}</div>
          <footer class="modal-foot"><button type="button" class="btn primary" onClick={() => setForm({ init: day })}><Icon n="plus" />إضافة عمل</button></footer>
        </Modal>
      )}
      {form && <WorkForm key={form.work?.id || 'new'} work={form.work} init={form.init} assoc={assoc} project={project} toast={toast} onClose={() => setForm(null)} />}
    </section>
  );
}

export function ProjectForm({ assoc, project, onClose }) {
  const [name, setName] = useState(project?.name || ''), [id] = useState(uuid);
  const s = useSave(async (version) => {
    if (project) { await api('PATCH', `projects/${project.id}`, { name, version: version ?? project.version }); invalidate([`projects:${assoc}`, `works:${assoc}`]); onClose(); } else {
      const p = await api('POST', 'projects', { id, assoc, name });
      onClose(); navigate(`/a/${assoc}/projects/${p.id}`);
    }
  });
  const c = s.clash;
  return (
    <Modal title={project ? 'تعديل المشروع' : 'إضافة مشروع'} sub={<p class="muted">{assocOf(assoc).name}</p>} onClose={onClose}>
      <form noValidate onSubmit={(e) => { e.preventDefault(); if (name.trim()) s.save(); else s.fail('اكتب اسم المشروع'); }}>
        <div class="modal-body"><label class="field"><span class="label">اسم المشروع</span><input class="input" dir="auto" maxLength={120} autoFocus value={name} onInput={(e) => setName(e.target.value)} /></label>
          {c && <div class="clash" role="alert"><strong>عُدّل من جهاز آخر</strong><p dir="auto">{c.name}</p><div><button type="button" class="btn small" onClick={onClose}>اعتماد الأحدث</button><button type="button" class="btn small ghost" onClick={() => s.save(c.version)}>حفظ تعديلي</button></div></div>}
          <ErrorLine>{s.err}</ErrorLine></div>
        <footer class="modal-foot"><button class="btn primary" disabled={s.busy}>حفظ</button><button type="button" class="btn ghost" onClick={onClose}>إلغاء</button></footer>
      </form>
    </Modal>
  );
}

export function Projects({ assoc }) {
  const { data, error, loading, reload } = useData(`projects?assoc=${assoc}`, [`projects:${assoc}`]);
  return (
    <section class="panel">
      <div class="tools"><h1>خطط المشاريع</h1></div>
      {loading && <Loading />}{error && <Failed retry={reload} />}
      {data && (data.length ? <ul class="names">{data.map((p) => { const h = `/a/${assoc}/projects/${p.id}`; return <li key={p.id}><a href={at(h)} onClick={click(h)}><bdi>{p.name}</bdi></a></li>; })}</ul> : <p class="empty">لا توجد مشاريع</p>)}
    </section>
  );
}

const affected = (n) => (n === 1 ? 'سيُحذف معه عمل واحد' : n === 2 ? 'سيُحذف معه عملان' : `سيُحذف معه ${ar(n)} ${n <= 10 ? 'أعمال' : 'عملًا'}`);
export function Project({ assoc, id, toast }) {
  const { data: p, error, loading, reload } = useData(`projects/${id}`, [`projects:${assoc}`, `works:${assoc}`]);
  const [mode, setMode] = useState(null);
  const wrong = p && p.assoc !== assoc;
  if (error || wrong) return <section class="panel"><Failed text={wrong || error.status === 404 ? 'لم يعد هذا المشروع موجودًا' : 'تعذّر التحميل'} retry={!wrong && error.status !== 404 && reload} /></section>;
  if (loading) return <section class="panel"><Loading /></section>;
  return (
    <>
      <Plan key={id} assoc={assoc} project={p} title={p.name} toast={toast} actions={<div class="acts">
        <button type="button" class="icon-btn" aria-label="تعديل اسم المشروع" onClick={() => setMode('edit')}><Icon n="edit" /></button>
        <button type="button" class="icon-btn" aria-label="حذف المشروع" onClick={() => setMode('del')}><Icon n="trash" /></button></div>} />
      {mode === 'edit' && <ProjectForm assoc={assoc} project={p} onClose={() => setMode(null)} />}
      {mode === 'del' && <Confirm title={`حذف مشروع «${p.name}»؟`} text={p.works > 0 && affected(p.works)} onClose={() => setMode(null)} onYes={async () => {
        try { await api('DELETE', `projects/${id}?version=${p.version}&works=${p.works}`); } catch (e) { if (e.status === 409) { reload(); setMode(null); toast('تغيّر المشروع، راجعه ثم احذفه'); return; } throw e; }
        navigate(`/a/${assoc}/projects`, { replace: true, stay: false });
      }} />}
    </>
  );
}
