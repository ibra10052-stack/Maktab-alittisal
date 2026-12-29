import { useEffect, useState } from 'preact/hooks';
import { ar, dayName, hijri, hijriRange, isDate, GM, MAX_YEAR, MIN_YEAR } from './dates.js';
import { api, assocOf, invalidate, message, navigate, setQuery, today, useData, useNarrow, useRoute, uuid } from './lib.js';
import { AssocPick, Clash, Confirm, DateField, DayLabel, ErrorLine, Failed, Icon, isLate, Late, Loading, MiniMonth, Modal, MonthGrid, MonthNav, StatusBtn, useSave } from './ui.jsx';

export function Year() {
  const { q } = useRoute(), y = /^\d{4}$/.test(q.get('y')) && +q.get('y') >= MIN_YEAR && +q.get('y') <= MAX_YEAR ? q.get('y') : today().slice(0, 4), at = q.get('at');
  const { data, error, reload } = useData(`tasks?year=${y}`, ['tasks']);
  const marks = {};
  for (const t of data || []) { const l = (marks[t.date] ||= []); if (!l.includes(t.assoc)) l.push(t.assoc); }
  const show = (ym) => setTimeout(() => document.getElementById('m-' + ym)?.scrollIntoView({ block: 'center' }), 0);
  useEffect(() => { if (at) { show(at); setQuery({ at: null }); } }, [at]);
  const go = (n) => { const v = +y + n; if (v >= MIN_YEAR && v <= MAX_YEAR) setQuery({ y: v }); };
  const h1 = hijri(`${y}-01-01`).y, h2 = hijri(`${y}-12-31`).y;
  const open = (iso) => navigate(`/calendar/${iso.slice(0, 7)}?d=${iso}&o=1`);
  return (
    <section class="year" id="mycal" aria-label="تقويمي">
      <div class="tools"><h2>تقويمي</h2>
        <div class="monthnav">
          <button type="button" class="icon-btn glass" aria-label="السنة السابقة" onClick={() => go(-1)}><Icon n="prev" /></button>
          <div class="mtitle" aria-live="polite"><strong>{ar(y)} م</strong><span>{h1 === h2 ? ar(h1) : `${ar(h1)} – ${ar(h2)}`} هـ</span></div>
          <button type="button" class="icon-btn glass" aria-label="السنة التالية" onClick={() => go(1)}><Icon n="next" /></button>
          <button type="button" class="btn small" onClick={() => { setQuery({ y: null }); show(today().slice(0, 7)); }}>اليوم</button>
        </div></div>
      {error && <Failed retry={reload} />}
      <div class="months">{GM.map((name, i) => { const ym = `${y}-${String(i + 1).padStart(2, '0')}`; return (
        <div class="mcard" key={ym} id={'m-' + ym}>
          <button type="button" class="mhead" onClick={() => navigate(`/calendar/${ym}`)}><strong>{name}</strong><span>{hijriRange(ym)}</span></button>
          <MiniMonth ym={ym} marks={marks} onDay={open} tab={-1} />
        </div>); })}</div>
    </section>
  );
}

function TaskForm({ task, init, onClose, toast }) {
  const [cur, setCur] = useState(task), [f, setF] = useState({ title: task?.title || '', assoc: task?.assoc || null, details: task?.details || '', date: task?.date || init }), [del, setDel] = useState(false), [id] = useState(uuid);
  const set = (o) => setF((x) => ({ ...x, ...o }));
  const s = useSave(async (version) => {
    if (cur) await api('PATCH', `tasks/${cur.id}`, { ...f, version: version ?? cur.version }); else await api('POST', 'tasks', { ...f, id });
    invalidate(['tasks']); onClose();
  });
  const toggle = useSave(async () => { setCur(await api('PATCH', `tasks/${cur.id}`, { done: !cur.done, version: cur.version })); invalidate(['tasks']); });
  const clash = s.clash || toggle.clash, take = (c) => { setCur(c); set({ title: c.title, assoc: c.assoc, details: c.details, date: c.date }); s.clear(); toggle.clear(); };
  const submit = (e) => { e.preventDefault(); if (!f.title.trim()) return s.fail('اكتب عنوان المهمة'); if (!f.assoc) return s.fail('اختر الجمعية'); return s.save(); };
  if (del) return <Confirm title={`حذف «${cur.title}»؟`} onClose={() => setDel(false)} onYes={async () => { try { await api('DELETE', `tasks/${cur.id}?version=${cur.version}`); } catch (e) { if (e.status === 409) { setDel(false); take(e.data); toast('عُدّلت المهمة، راجعها ثم احذفها'); return; } if (e.status !== 404) throw e; } invalidate(['tasks']); onClose(); }} />;
  return (
    <Modal title={cur ? cur.title : 'إضافة مهمة'} sub={cur ? <p class={`tag a-${cur.assoc}`}><i />{assocOf(cur.assoc).name}</p> : <DayLabel iso={f.date} />} onClose={onClose}>
      <form onSubmit={submit} noValidate>
        <div class="modal-body">
          {cur && <div class="line"><StatusBtn big done={cur.done} onToggle={() => toggle.save()} />{isLate(cur.date, cur.done) && <Late />}</div>}
          <label class="field"><span class="label">عنوان المهمة</span><input class="input" dir="auto" maxLength={300} autoFocus={!cur} value={f.title} onInput={(e) => set({ title: e.target.value })} /></label>
          <AssocPick value={f.assoc} onChange={(assoc) => set({ assoc })} />
          <label class="field"><span class="label">الشرح</span><textarea class="input" dir="auto" rows={4} maxLength={20000} value={f.details} onInput={(e) => set({ details: e.target.value })} /></label>
          {cur && <DateField label="اليوم" value={f.date} onChange={(date) => set({ date })} />}
          <Clash cur={clash} onTake={() => take(clash)} onForce={() => { setCur(clash); toggle.clear(); s.save(clash.version); }} />
          <ErrorLine>{s.err || toggle.err}</ErrorLine>
        </div>
        <footer class="modal-foot"><button class="btn primary" disabled={s.busy}>حفظ</button><button type="button" class="btn ghost" onClick={onClose}>إلغاء</button>
          {cur && <button type="button" class="btn ghost del" onClick={() => setDel(true)}><Icon n="trash" />حذف</button>}</footer>
      </form>
    </Modal>
  );
}

export function Month({ ym, toast }) {
  const { q } = useRoute(), narrow = useNarrow(), d = isDate(q.get('d')) && q.get('d').startsWith(ym) ? q.get('d') : null, o = q.get('o'), tid = q.get('t');
  const { data, error, loading, reload } = useData(`tasks?month=${ym}`, ['tasks']);
  const [form, setForm] = useState(null), [day, setDay] = useState(null);
  const list = data || [], on = (iso) => list.filter((t) => t.date === iso);
  const pick = (iso) => { setQuery({ d: iso }); if (on(iso).length) setDay(iso); else setForm({ init: iso }); };
  useEffect(() => { if (o && d && data) { setQuery({ o: null }); if (on(d).length) setDay(d); else setForm({ init: d }); } }, [o, d, Boolean(data)]);
  useEffect(() => { if (tid) api('GET', `tasks/${tid}`).then((task) => setForm({ task }), (e) => toast(message(e))).finally(() => setQuery({ t: null })); }, [tid]);
  const toggle = async (t) => { try { await api('PATCH', `tasks/${t.id}`, { done: !t.done, version: t.version }); } catch (e) { toast(e.status === 409 ? 'تغيّرت المهمة، راجعها' : message(e)); } invalidate(['tasks']); };
  const row = (t) => (
    <article key={t.id} class={`work task a-${t.assoc}${t.done ? ' is-done' : ''}`}>
      <button type="button" class="work-title" dir="auto" aria-label={`${t.title}، ${assocOf(t.assoc).name}`} onClick={() => setForm({ task: t })}>{t.title}</button>
      <div class="work-meta">{day && <span class="muted">{assocOf(t.assoc).name}</span>}<StatusBtn done={t.done} onToggle={() => toggle(t)} />{isLate(t.date, t.done) && <Late />}</div>
    </article>
  );
  return (
    <section class="panel">
      <div class="tools"><h1>تقويمي</h1>
        <MonthNav ym={ym} onMonth={(m, now) => { setDay(null); navigate(`/calendar/${m}${now ? `?d=${today()}` : ''}`, { replace: true }); }} />
        <button type="button" class="btn ghost" onClick={() => navigate(`/?y=${ym.slice(0, 4)}&at=${ym}`)}>السنة {ar(ym.slice(0, 4))}</button></div>
      {loading && <Loading />}{error && <Failed retry={reload} />}
      <MonthGrid ym={ym} items={list} narrow={narrow} selected={d} dot={(t) => `a-${t.assoc}`} renderItem={row} onDay={pick} onMore={(iso) => { setQuery({ d: iso }); setDay(iso); }} />
      {day && <Modal title={dayName(day)} sub={<DayLabel iso={day} name={false} />} onClose={() => setDay(null)}>
        <div class="modal-body daylist">{on(day).map(row)}</div>
        <footer class="modal-foot"><button type="button" class="btn primary" onClick={() => setForm({ init: day })}><Icon n="plus" />إضافة مهمة</button></footer></Modal>}
      {form && <TaskForm key={form.task?.id || 'new'} task={form.task} init={form.init} toast={toast} onClose={() => setForm(null)} />}
    </section>
  );
}
