import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { ar, addMonths, dayName, hijri, hijriRange, isDate, longG, longH, monthCells, monthTitle, WD, MIN_YEAR, MAX_YEAR } from './dates.js';
import { ASSOCS, assocOf, message, today } from './lib.js';

const P = {
  pen: 'M12 3 7.5 9.5 10 18h4l2.5-8.5L12 3Zm0 0v8M8 21h8', folder: 'M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7Z', plus: 'M12 5v14M5 12h14',
  bell: 'M6 16V11a6 6 0 1 1 12 0v5l1.5 2h-15L6 16ZM10 21h4', cal: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4', home: 'M4 11 12 4l8 7v9h-5v-6H9v6H4v-9Z', down: 'm6 9 6 6 6-6', up: 'm6 15 6-6 6 6',
  next: 'm15 5-7 7 7 7', prev: 'm9 5 7 7-7 7', x: 'M6 6l12 12M18 6 6 18', check: 'm5 12 5 5 9-10', edit: 'M4 20h4L19 9l-4-4L4 16v4Z', trash: 'M5 7h14M9 7V4h6v3M7 7l1 13h8l1-13', eye: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12Zm10 3a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z',
  file: 'M6 3h8l4 4v14H6zM14 3v4h4', get: 'M12 4v11m-5-4 5 5 5-5M5 20h14', copy: 'M9 9h11v11H9zM5 15H4V4h11v1', user: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-7 9a7 7 0 0 1 14 0', later: 'M12 7v5l3.5 2M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z', again: 'M4 12a8 8 0 1 0 3-6.2M4 4v5h5',
};
export const Icon = ({ n, s = 20 }) => <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d={P[n]} /></svg>;

const fieldsOf = (d) => [...d.querySelectorAll('.field .input')].filter((e) => !e.disabled && e.offsetParent);
const typed = (e) => e?.matches?.('input.input, textarea.input');
export function Modal({ title, sub, onClose, children, wide }) {
  const ref = useRef(), [count, setCount] = useState(0), [ask, setAsk] = useState(false);
  // إغلاق عابر لا يُضيع نصًا كُتب في نموذج
  const shut = () => { const d = ref.current; if (count > 1 && fieldsOf(d).some((e) => typed(e) && e.type !== 'password' && e.value !== (d.was.get(e) ?? ''))) setAsk(true); else onClose(); };
  const step = (n) => {
    const l = fieldsOf(ref.current), i = l.findIndex((e) => e === document.activeElement || e === ref.current.last), t = l[i + n];
    if (!t) return false;
    if (typed(t)) t.focus({ preventScroll: true }); else if (t.getAttribute('aria-expanded') === 'false') t.click(); else ref.current.show(t);
    return true;
  };
  useLayoutEffect(() => {
    const d = ref.current, back = document.activeElement, vv = window.visualViewport;
    d.showModal();
    document.documentElement.classList.add('locked');
    setCount(fieldsOf(d).length); d.was = new Map(fieldsOf(d).map((e) => [e, e.value]));
    // تركيز صريح داخل لمسة المستخدم لتظهر لوحة المفاتيح مع النافذة
    const first = document.activeElement; if (typed(first)) { d.last = first; first.focus({ preventScroll: true }); }
    // الخانة الحالية كاملة بين رأس النافذة وأزرارها
    d.show = (el) => {
      d.last = el;
      requestAnimationFrame(() => {
        if (!d.open || !el.isConnected) return;
        const q = (el.closest('.field') || el).getBoundingClientRect(), r = d.getBoundingClientRect();
        const top = r.top + d.querySelector('.modal-head').offsetHeight + 6, end = r.bottom - (d.querySelector('.modal-foot')?.offsetHeight || 0) - 6;
        if (q.top < top || q.height > end - top) d.scrollTop += q.top - top; else if (q.bottom > end) d.scrollTop += q.bottom - end;
      });
    };
    // ما تغطيه لوحة المفاتيح من أسفل، وما تزيحه الشاشة من أعلى
    const fit = () => {
      if (vv.scale > 1.05) return;
      const kb = Math.max(0, innerHeight - vv.height - vv.offsetTop);
      d.style.setProperty('--kb', `${kb}px`); d.style.setProperty('--vt', `${Math.max(0, vv.offsetTop)}px`); d.style.setProperty('--vh', `${vv.height}px`);
      d.classList.toggle('typing', innerHeight - vv.height > 120);
    };
    const size = () => { fit(); if (d.last) d.show(d.last); };
    const focus = (e) => { if (typed(e.target)) d.show(e.target); };
    const tap = (e) => { const b = e.target.closest('.datebtn'); if (!b) return; if (typed(document.activeElement)) document.activeElement.blur(); d.show(b); };
    if (vv) fit();
    vv?.addEventListener('resize', size); vv?.addEventListener('scroll', fit); d.addEventListener('focusin', focus); d.addEventListener('click', tap);
    return () => {
      vv?.removeEventListener('resize', size); vv?.removeEventListener('scroll', fit);
      if (!document.querySelector('dialog[open] ~ dialog[open]') && document.querySelectorAll('dialog[open]').length <= 1) document.documentElement.classList.remove('locked');
      back?.focus?.({ preventScroll: true });
    };
  }, []);
  const enter = (e) => { if (e.key === 'Enter' && !e.isComposing && e.target.matches('input.input') && step(1)) e.preventDefault(); };
  const hold = (e) => e.preventDefault(); // يبقي لوحة المفاتيح مفتوحة أثناء الانتقال
  return (
    <dialog ref={ref} class={`modal${wide ? ' wide' : ''}${count > 1 ? ' sheet' : ''}`} aria-label={title} onKeyDown={enter} onCancel={(e) => { e.preventDefault(); if (e.target === ref.current) shut(); }}>
      <header class="modal-head">
        <div><h2 dir="auto">{title}</h2>{sub}</div>
        <span class="hops">{count > 1 && <><button type="button" class="icon-btn" aria-label="الخانة السابقة" onPointerDown={hold} onMouseDown={hold} onClick={() => step(-1)}><Icon n="up" s={24} /></button>
          <button type="button" class="icon-btn" aria-label="الخانة التالية" onPointerDown={hold} onMouseDown={hold} onClick={() => step(1)}><Icon n="down" s={24} /></button></>}
          <button type="button" class="icon-btn" aria-label="إغلاق" onClick={shut}><Icon n="x" /></button></span>
      </header>
      {children}
      {ask && <Confirm title="إغلاق دون حفظ؟" yes="إغلاق" no="متابعة الكتابة" onYes={async () => onClose()} onClose={() => setAsk(false)} />}
    </dialog>
  );
}
export const DayLabel = ({ iso, name = true }) => <p class="daylabel">{name && <strong>{dayName(iso)}</strong>}<span>{longG(iso)}</span><span class="h">{longH(iso)}</span></p>;

export function Confirm({ title, text, yes = 'حذف', no = 'إلغاء', onYes, onClose }) {
  const [busy, setBusy] = useState(false), [err, setErr] = useState('');
  const go = async () => { if (busy) return; setBusy(true); setErr(''); try { await onYes(); } catch (e) { setErr(message(e)); setBusy(false); } };
  return (
    <Modal title={title} onClose={onClose}>
      <div class="modal-body">{text && <p>{text}</p>}<ErrorLine>{err}</ErrorLine></div>
      <footer class="modal-foot"><button type="button" class="btn danger" disabled={busy} onClick={go}>{yes}</button><button type="button" class="btn ghost" onClick={onClose}>{no}</button></footer>
    </Modal>
  );
}
export const ErrorLine = ({ children }) => <p class="error" role="alert" hidden={!children}>{children}</p>;
export const Loading = () => <div class="loading" role="status" aria-label="جارٍ التحميل"><i /><i /><i /></div>;
export const Failed = ({ retry, text = 'تعذّر التحميل' }) => <div class="empty"><p>{text}</p>{retry && <button type="button" class="btn ghost" onClick={retry}>إعادة المحاولة</button>}</div>;

/* مكوّن التاريخ المزدوج الوحيد في الموقع */
export const Dual = ({ iso, tag }) => {
  const h = hijri(iso);
  return <span class="dual"><b>{ar(+iso.slice(8))}<small>م</small></b><i>{ar(h.d)}<small>هـ</small></i>{tag && h.d === 1 && <em>{h.name}</em>}</span>;
};
export const dayText = (iso) => `${dayName(iso)} ${longG(iso)}، ${longH(iso)}`;

export function MiniMonth({ ym, selected, onDay }) {
  const now = today();
  return (
    <div class="mini">
      {WD.map((w) => <span class="wd" key={w}>{w}</span>)}
      {monthCells(ym).map((iso, i) => (iso ? (
        <button type="button" key={iso} class={`md${iso === now ? ' now' : ''}${iso === selected ? ' sel' : ''}`} aria-label={dayText(iso)} aria-current={iso === now ? 'date' : undefined} onClick={() => onDay(iso)}>
          <Dual iso={iso} />
        </button>
      ) : <span key={i} />))}
    </div>
  );
}
export const inRange = (ym) => +ym.slice(0, 4) >= MIN_YEAR && +ym.slice(0, 4) <= MAX_YEAR;
export function MonthNav({ ym, onMonth }) {
  const go = (n) => { const t = addMonths(ym, n); if (inRange(t)) onMonth(t); };
  return (
    <div class="monthnav">
      <button type="button" class="icon-btn glass" aria-label="الشهر السابق" onClick={() => go(-1)}><Icon n="prev" /></button>
      <div class="mtitle" aria-live="polite"><strong>{monthTitle(ym)} م</strong><span>{hijriRange(ym)}</span></div>
      <button type="button" class="icon-btn glass" aria-label="الشهر التالي" onClick={() => go(1)}><Icon n="next" /></button>
      <button type="button" class="btn small" onClick={() => onMonth(today().slice(0, 7), true)}>اليوم</button>
    </div>
  );
}
export function DateField({ label, value, onChange, optional, startOpen }) {
  const [open, setOpen] = useState(Boolean(startOpen)), [ym, setYm] = useState((value || today()).slice(0, 7));
  return (
    <div class="field">
      <span class="label" id="df">{label}</span>
      <div class="datefield">
        <button type="button" class={value ? 'input datebtn' : 'input datebtn none'} aria-labelledby="df" aria-expanded={open} onClick={() => { if (!open && value) setYm(value.slice(0, 7)); setOpen(!open); }}>
          <Icon n="cal" />{value ? <DayLabel iso={value} /> : <span>اختر اليوم</span>}
        </button>
        {optional && value && <button type="button" class="icon-btn" aria-label="إزالة الموعد" onClick={() => onChange(null)}><Icon n="x" /></button>}
      </div>
      {open && <div class="picker"><MonthNav ym={ym} onMonth={(m) => setYm(m)} /><MiniMonth ym={ym} selected={value} onDay={(d) => { if (isDate(d)) { onChange(d); setOpen(false); } }} /></div>}
    </div>
  );
}

export const Chip = ({ kind, children }) => <span class={`chip ${kind}`}>{children}</span>;
export const Late = () => <Chip kind="late">متأخر</Chip>;
export const isLate = (date, done) => Boolean(date) && !done && date < today();
export const StatusBtn = ({ done, onToggle, big }) => (
  <button type="button" class={`status ${done ? 'done' : 'todo'}${big ? ' big' : ''}`} aria-pressed={done} onClick={(e) => { e.stopPropagation(); onToggle(); }}>{done && <Icon n="check" s={14} />}{done ? 'تم' : 'لم يتم'}</button>
);
export const Legend = ({ only, onOnly }) => <div class="legend" role="group" aria-label="الجمعية">{ASSOCS.map((a) => <button type="button" key={a.id} class={`a-${a.id}`} aria-pressed={only === a.id} onClick={() => onOnly(only === a.id ? null : a.id)}><i />{a.short}</button>)}</div>;
export const AssocPick = ({ value, onChange }) => (
  <fieldset class="field pick"><legend class="label">الجمعية</legend>
    {ASSOCS.map((a) => <label key={a.id} class={`a-${a.id}${value === a.id ? ' on' : ''}`}><input type="radio" name="assoc" required aria-label={a.name} checked={value === a.id} onChange={() => onChange(a.id)} /><i />{a.short}</label>)}
  </fieldset>
);

/** تقويم الشهر الكبير: يعرض عناصر جاهزة ولا يعرف نوعها. */
export function MonthGrid({ ym, items, narrow, selected, renderItem, onDay, onMore, dot, tile, onTile }) {
  const now = today(), by = {};
  for (const it of items || []) (by[it.date] ||= []).push(it);
  const MAX = 2;
  return (
    <div class={narrow ? 'grid narrow' : 'grid'}>
      {WD.map((w) => <div class="wd" key={w}>{w}</div>)}
      {monthCells(ym).map((iso, i) => {
        if (!iso) return <div class="cell off" key={i} />;
        const l = by[iso] || [], late = l.some((x) => isLate(x.date, x.done));
        const label = `${dayText(iso)}${l.length ? `، ${ar(l.length)} ${l.length > 2 && l.length < 11 ? 'أعمال' : 'عمل'}` : ''}`;
        // قطعة لكل عنصر بلون جمعيته، والأخيرة تملأ ما بقي من صفها
        if (tile) {
          const n = l.length, cols = n < 2 ? 1 : n < 5 ? 2 : n < 10 ? 3 : 4, direct = n > 0 && n <= (narrow ? 1 : 4);
          return (
            <div class={`cell tiled${iso === now ? ' now' : ''}${iso === selected ? ' sel' : ''}`} key={iso} data-day={iso}>
              {!direct && <button type="button" class="cell-bg" aria-label={`${dayText(iso)}${n ? `، ${ar(n)} ${n < 11 ? 'مهام' : 'مهمة'}` : ''}`} aria-current={iso === now ? 'date' : undefined} onClick={() => (n ? onMore(iso) : onDay(iso))} />}
              {n > 0 && <div class={direct ? 'tiles' : 'tiles still'} style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>{l.map((x, k) => {
                const t = tile(x), p = { key: x.id, class: `tile ${t.cls}${x.done ? ' is-done' : isLate(x.date, x.done) ? ' is-late' : ''}`, style: k === n - 1 ? { gridColumn: `span ${cols - (k % cols)}` } : undefined }, mark = x.done && <Icon n="check" s={18} />;
                return direct ? <button type="button" {...p} aria-label={`${t.label}، ${dayText(iso)}`} onClick={() => onTile(x)}>{mark}</button> : <span {...p}>{mark}</span>;
              })}</div>}
              <Dual iso={iso} tag={!narrow} />
            </div>
          );
        }
        const shown = l.length > MAX ? l.slice(0, MAX) : l;
        return (
          <div class={`cell${iso === now ? ' now' : ''}${iso === selected ? ' sel' : ''}`} key={iso} data-day={iso}>
            {(onDay || (narrow && l.length > 0)) && <button type="button" class="cell-bg" aria-label={label} aria-current={iso === now ? 'date' : undefined} onClick={() => (narrow && l.length ? onMore(iso) : onDay(iso))} />}
            <Dual iso={iso} tag={!narrow} />
            {narrow ? l.length > 0 && <span class="marks"><span class="dots">{l.slice(0, 4).map((x) => <i key={x.id} class={dot(x)} />)}</span><span class={late ? 'num late' : 'num'}>{ar(l.length)}</span></span> : (
              <div class="items">{shown.map(renderItem)}{l.length > MAX && <button type="button" class="more" onClick={() => onMore(iso)}>+{ar(l.length - MAX)}</button>}</div>
            )}
          </div>
        );
      })}
    </div>
  );
}

/** حفظ مع حماية من التكرار ومراجعة التعارض. */
export function useSave(run) {
  const [st, set] = useState({ busy: false, err: '', clash: null });
  const lock = useRef(false), alive = useRef(true);
  useEffect(() => () => { alive.current = false; }, []);
  const save = async (...a) => {
    if (lock.current) return;
    lock.current = true; set({ busy: true, err: '', clash: null });
    try { await run(...a); if (alive.current) set({ busy: false, err: '', clash: null }); } catch (e) {
      set(e.status === 409 && e.data ? { busy: false, err: '', clash: e.data } : { busy: false, err: message(e), clash: null });
    }
    lock.current = false;
  };
  return { ...st, save, clear: () => set({ busy: false, err: '', clash: null }), fail: (err) => set({ busy: false, err, clash: null }) };
}
export const Clash = ({ cur, onTake, onForce }) => cur && (
  <div class="clash" role="alert">
    <strong>عُدّل من جهاز آخر</strong>
    <p dir="auto">{cur.title}</p>{cur.date && <DayLabel iso={cur.date} />}
    <p>{cur.assoc && 'details' in cur && <span>{assocOf(cur.assoc).name} · </span>}{cur.done ? 'تم' : 'لم يتم'}</p>
    {cur.details && <p class="pre" dir="auto">{cur.details}</p>}
    <div><button type="button" class="btn small" onClick={onTake}>اعتماد الأحدث</button><button type="button" class="btn small ghost" onClick={onForce}>حفظ تعديلي</button></div>
  </div>
);
