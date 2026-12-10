import { useEffect, useRef, useState } from 'react';
import { api } from './api.js';
import { dhakaLocalToISO, discountOf, fmtDT, nowDhakaLocal, taka, todayDhaka, uid } from './util.js';
import { ErrorBox, Field, Loading, Modal, useAction, useLoad } from './ui.jsx';

const NoBranch = () => <p className="callout">উপরের dropdown থেকে branch বাছুন। না থাকলে Setup পেজে branch তৈরি করুন।</p>;

/* ───────────── Setup ───────────── */
export function Setup({ reloadBranches }) {
  const progs = useLoad(() => api.programs());
  const [bName, setBName] = useState('');
  const [bBusy, runB] = useAction();
  const [pName, setPName] = useState('');
  const [rows, setRows] = useState([{ name: '', fee: '' }]);
  const [pBusy, runP] = useAction();

  const addBranch = (e) => {
    e.preventDefault();
    runB(async () => { await api.addBranch({ name: bName }); setBName(''); reloadBranches(); }, 'Branch তৈরি হয়েছে।');
  };
  const addProgram = (e) => {
    e.preventDefault();
    runP(async () => {
      await api.addProgram({ name: pName, courses: rows.map((r) => ({ name: r.name, fee: r.fee === '' ? null : Number(r.fee) })) });
      setPName(''); setRows([{ name: '', fee: '' }]); progs.reload();
    }, 'Program তৈরি হয়েছে।');
  };
  const setRow = (i, k, v) => setRows((x) => x.map((r, j) => (j === i ? { ...r, [k]: v } : r)));

  return (
    <>
      <h1>Setup</h1>
      <div className="grid2">
        <section className="panel">
          <h2>নতুন branch</h2>
          <form onSubmit={addBranch} className="stack">
            <Field label="Branch-এর নাম"><input value={bName} onChange={(e) => setBName(e.target.value)} maxLength={100} required /></Field>
            <button className="btn primary" disabled={bBusy}>Branch তৈরি করুন</button>
          </form>
        </section>

        <section className="panel">
          <h2>নতুন program</h2>
          <form onSubmit={addProgram} className="stack">
            <Field label="Program-এর নাম"><input value={pName} onChange={(e) => setPName(e.target.value)} placeholder="Web Development - Spring 2027 Batch" required /></Field>
            {rows.map((r, i) => (
              <div className="row2" key={i}>
                <Field label={i === 0 ? 'Course' : ' '}><input value={r.name} onChange={(e) => setRow(i, 'name', e.target.value)} placeholder="Frontend" required /></Field>
                <Field label={i === 0 ? 'Fee (টাকা)' : ' '}><input type="number" min="1" step="1" value={r.fee} onChange={(e) => setRow(i, 'fee', e.target.value)} required /></Field>
                <button type="button" className="btn ghost" aria-label="Course বাদ দিন" disabled={rows.length === 1} onClick={() => setRows((x) => x.filter((_, j) => j !== i))}>বাদ</button>
              </div>
            ))}
            <div className="actions">
              <button type="button" className="btn" onClick={() => setRows((x) => [...x, { name: '', fee: '' }])}>আরেকটি course</button>
              <button className="btn primary" disabled={pBusy}>Program তৈরি করুন</button>
            </div>
          </form>
        </section>
      </div>

      <section className="panel">
        <h2>Program ও বর্তমান fee</h2>
        <p className="muted">Fee বদলালে শুধু নতুন ভর্তির উপর প্রভাব পড়বে। আগে ভর্তি হওয়া student-দের হিসাব বদলাবে না।</p>
        {progs.loading && <Loading />}
        {progs.error && <ErrorBox message={progs.error} onRetry={progs.reload} />}
        {progs.data?.length === 0 && <p className="muted">এখনো কোনো program নেই। উপরের ফর্ম থেকে তৈরি করুন।</p>}
        {progs.data?.map((p) => (
          <div className="prog" key={p.id}>
            <h3>{p.name}</h3>
            {p.courses.map((c) => <FeeEditor key={c.id + ':' + c.fee} course={c} onSaved={progs.reload} />)}
          </div>
        ))}
      </section>
    </>
  );
}

function FeeEditor({ course, onSaved }) {
  const [v, setV] = useState(String(course.fee));
  const [busy, run] = useAction();
  const save = () => run(async () => { await api.setFee(course.id, { fee: Number(v) }); onSaved(); }, 'Fee বদলানো হয়েছে।');
  return (
    <div className="fee-row">
      <span>{course.name}</span>
      <input type="number" min="1" step="1" value={v} onChange={(e) => setV(e.target.value)} aria-label={course.name + ' fee'} />
      <button className="btn" disabled={busy || v === '' || Number(v) === course.fee} onClick={save}>Fee সংরক্ষণ</button>
    </div>
  );
}

/* ───────────── ভর্তি ───────────── */
export function Admission({ branchId }) {
  const progs = useLoad(() => api.programs());
  const [f, setF] = useState({ name: '', mobile: '', programId: '', pct: '' });
  const [picked, setPicked] = useState([]);
  const [busy, run] = useAction();
  const [done, setDone] = useState(null);

  const program = progs.data?.find((p) => p.id === f.programId);
  const chosen = program?.courses.filter((c) => picked.includes(c.id)) || [];
  const total = chosen.reduce((s, c) => s + c.fee, 0);
  const pctOk = f.pct === '' || (Number(f.pct) >= 0 && Number(f.pct) <= 100 && /^\d*\.?\d{0,2}$/.test(f.pct));
  const disc = pctOk ? discountOf(total, f.pct) : 0;

  const choose = (id) => setPicked((x) => (x.includes(id) ? x.filter((i) => i !== id) : [...x, id]));
  const submit = (e) => {
    e.preventDefault();
    if (!branchId) return;
    run(async () => {
      const r = await api.admit({ branchId, programId: f.programId, name: f.name, mobile: f.mobile, courseIds: picked, discountPercent: f.pct === '' ? 0 : Number(f.pct) });
      setDone(r); setF({ name: '', mobile: '', programId: '', pct: '' }); setPicked([]);
    }, 'ভর্তি সম্পন্ন হয়েছে।');
  };

  return (
    <>
      <h1>ভর্তি</h1>
      {!branchId && <NoBranch />}
      {progs.error && <ErrorBox message={progs.error} onRetry={progs.reload} />}
      <div className="grid2 wide-left">
        <section className="panel">
          <form onSubmit={submit} className="stack">
            <div className="row2 even">
              <Field label="Student-এর নাম"><input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} maxLength={100} required /></Field>
              <Field label="মোবাইল" hint="যেমন 01712345678"><input inputMode="tel" value={f.mobile} onChange={(e) => setF({ ...f, mobile: e.target.value })} required /></Field>
            </div>
            <Field label="Program">
              <select value={f.programId} onChange={(e) => { setF({ ...f, programId: e.target.value }); setPicked([]); }} required>
                <option value="">Program বাছুন</option>
                {progs.data?.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </Field>
            {program && (
              <fieldset className="courses">
                <legend>Course (এক বা একাধিক)</legend>
                {program.courses.map((c) => (
                  <label key={c.id} className={'chk' + (picked.includes(c.id) ? ' on' : '')}>
                    <input type="checkbox" checked={picked.includes(c.id)} onChange={() => choose(c.id)} />
                    <span>{c.name}</span><b className="num">{taka(c.fee)}</b>
                  </label>
                ))}
              </fieldset>
            )}
            <Field label="Discount (%)" hint="০ থেকে ১০০, দশমিকের পর সর্বোচ্চ ২ ঘর">
              <input inputMode="decimal" value={f.pct} onChange={(e) => setF({ ...f, pct: e.target.value })} placeholder="0" aria-invalid={!pctOk} />
            </Field>
            <div className="actions">
              <button className="btn primary" disabled={busy || !branchId || !picked.length || !pctOk}>ভর্তি করুন</button>
            </div>
          </form>
        </section>

        <section className="panel sum">
          <h2>হিসাব (আগাম দেখা)</h2>
          <Sum label="মোট fee" v={total} />
          <Sum label={`Discount${f.pct ? ` (${f.pct}%)` : ''}`} v={-disc} />
          <Sum label="Payable" v={total - disc} strong />
          <p className="muted">চূড়ান্ত হিসাব ভর্তির সময় সার্ভার নির্ধারণ করবে।</p>
        </section>
      </div>

      {done && (
        <section className="panel receipt-ok">
          <h2>{done.name} ভর্তি হয়েছেন</h2>
          <table className="tbl">
            <thead><tr><th>Course</th><th className="r">Fee</th></tr></thead>
            <tbody>{done.courses.map((c) => <tr key={c.courseName}><td>{c.courseName}</td><td className="r num">{taka(c.fee)}</td></tr>)}</tbody>
            <tfoot>
              <tr><td>মোট fee</td><td className="r num">{taka(done.totalFee)}</td></tr>
              <tr><td>Discount ({done.discountPercent}%)</td><td className="r num">− {taka(done.totalDiscount)}</td></tr>
              <tr className="strong"><td>Payable</td><td className="r num">{taka(done.totalPayable)}</td></tr>
            </tfoot>
          </table>
          <a className="btn primary" href={'#/students/' + done.id}>টাকা নিতে student-এর পেজে যান</a>
        </section>
      )}
    </>
  );
}

const Sum = ({ label, v, strong }) => (
  <div className={'sumrow' + (strong ? ' strong' : '')}><span>{label}</span><b className="num">{v < 0 ? '− ' + taka(-v) : taka(v)}</b></div>
);

/* ───────────── Student তালিকা ───────────── */
export function Students() {
  const [q, setQ] = useState('');
  const [dq, setDq] = useState('');
  useEffect(() => { const t = setTimeout(() => setDq(q), 300); return () => clearTimeout(t); }, [q]);
  const list = useLoad(() => api.students(dq), [dq]);

  return (
    <>
      <h1>Student তালিকা</h1>
      <section className="panel">
        <Field label="নাম বা মোবাইল দিয়ে খুঁজুন"><input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="যেমন: রহিম বা 01712" /></Field>
        {list.error && <ErrorBox message={list.error} onRetry={list.reload} />}
        {list.loading && !list.data && <Loading />}
        {list.data && (list.data.length === 0
          ? <p className="muted pad">{dq ? 'এই খোঁজে কোনো student পাওয়া যায়নি।' : 'এখনো কোনো student ভর্তি হয়নি। “ভর্তি” পেজ থেকে শুরু করুন।'}</p>
          : (
            <div className="scroll">
              <table className="tbl">
                <thead><tr><th>Student</th><th>Program</th><th className="r">Payable</th><th className="r">জমা</th><th className="r">Due</th></tr></thead>
                <tbody>
                  {list.data.map((s) => (
                    <tr key={s.id}>
                      <td><a href={'#/students/' + s.id}><b>{s.name}</b></a><div className="muted sm">{s.mobile} · {s.branch}</div></td>
                      <td>{s.program}</td>
                      <td className="r num">{taka(s.totalPayable)}</td>
                      <td className="r num">{taka(s.totalPaid)}</td>
                      <td className={'r num ' + (s.due > 0 ? 'bad' : 'good')}>{s.due > 0 ? taka(s.due) : 'পরিশোধিত'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ))}
      </section>
    </>
  );
}

/* ───────────── Student details ───────────── */
export function StudentDetails({ id, branchId }) {
  const st = useLoad(() => api.student(id), [id]);
  const [amount, setAmount] = useState('');
  const [when, setWhen] = useState('');
  const [busy, run] = useAction();
  const key = useRef(uid());
  const [rev, setRev] = useState(null);

  if (st.loading && !st.data) return <Loading />;
  if (st.error && !st.data) return <ErrorBox message={st.error} onRetry={st.reload} />;
  const s = st.data;

  // A new idempotency key whenever the inputs change; the same key on a retry of identical input.
  const changeAmount = (v) => { setAmount(v); key.current = uid(); };
  const changeWhen = (v) => { setWhen(v); key.current = uid(); };

  const take = (e) => {
    e.preventDefault();
    run(async () => {
      const body = { branchId, amount: Number(amount), receivedAt: when ? dhakaLocalToISO(when) : null };
      const p = await api.pay(id, body, key.current);
      setAmount(''); setWhen(''); key.current = uid(); st.reload();
      return p;
    }, 'টাকা নেওয়া হয়েছে।');
  };

  return (
    <>
      <p className="crumb"><a href="#/students">← Student তালিকা</a></p>
      <h1>{s.name}</h1>
      <p className="muted">{s.mobile} · {s.program} · ভর্তি হয়েছেন {s.branch}-এ</p>

      <div className="stats">
        <div className="stat"><span>Payable</span><b className="num">{taka(s.totalPayable)}</b></div>
        <div className="stat"><span>মোট জমা</span><b className="num good">{taka(s.totalPaid)}</b></div>
        <div className={'stat' + (s.due > 0 ? ' hot' : '')}><span>Due</span><b className="num">{taka(s.due)}</b></div>
      </div>

      <div className="grid2">
        <section className="panel">
          <h2>Course-wise হিসাব</h2>
          <table className="tbl">
            <tbody>{s.courses.map((c) => <tr key={c.courseName}><td>{c.courseName}</td><td className="r num">{taka(c.fee)}</td></tr>)}</tbody>
            <tfoot>
              <tr><td>মোট fee</td><td className="r num">{taka(s.totalFee)}</td></tr>
              <tr><td>Discount ({s.discountPercent}%)</td><td className="r num">− {taka(s.totalDiscount)}</td></tr>
              <tr className="strong"><td>Payable</td><td className="r num">{taka(s.totalPayable)}</td></tr>
            </tfoot>
          </table>
        </section>

        <section className="panel">
          <h2>টাকা নাও</h2>
          {!branchId && <NoBranch />}
          {s.due === 0
            ? <p className="good">পুরো টাকা পরিশোধ হয়েছে। আর কিছু নেওয়ার নেই।</p>
            : (
              <form onSubmit={take} className="stack">
                <Field label="টাকার অঙ্ক" hint={`সর্বোচ্চ ${taka(s.due)}`}>
                  <input type="number" min="1" max={s.due} step="1" value={amount} onChange={(e) => changeAmount(e.target.value)} required />
                </Field>
                <Field label="টাকা নেওয়ার সময় (ঐচ্ছিক)" hint="ফাঁকা রাখলে এখনকার সময় ধরা হবে (বাংলাদেশ সময়)">
                  <input type="datetime-local" value={when} max={nowDhakaLocal()} onChange={(e) => changeWhen(e.target.value)} />
                </Field>
                <button className="btn accent" disabled={busy || !branchId || !amount}>{busy ? 'অপেক্ষা করুন…' : 'টাকা নাও'}</button>
              </form>
            )}
        </section>
      </div>

      <section className="panel">
        <h2>Payment ও reversal</h2>
        {s.payments.length === 0
          ? <p className="muted">এখনো কোনো payment নেই।</p>
          : (
            <div className="scroll">
              <table className="tbl">
                <thead><tr><th>Receipt</th><th>Branch</th><th>সময়</th><th className="r">অঙ্ক</th><th>অবস্থা</th><th></th></tr></thead>
                <tbody>
                  {s.payments.map((p) => (
                    <tr key={p.id} className={p.reversal ? 'struck' : ''}>
                      <td className="num"><b>{p.receiptNo}</b></td>
                      <td>{p.branchName}</td>
                      <td>{fmtDT(p.receivedAt)}</td>
                      <td className="r num">{taka(p.amount)}</td>
                      <td>{p.reversal ? <span className="tag bad">Reverse হয়েছে<small>{fmtDT(p.reversal.reversedAt)} · {p.reversal.reason}</small></span> : <span className="tag good">গৃহীত</span>}</td>
                      <td className="r">{!p.reversal && <button className="btn danger" onClick={() => setRev(p)}>Reverse</button>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
      </section>

      {rev && <ReverseModal payment={rev} onClose={() => setRev(null)} onDone={() => { setRev(null); st.reload(); }} />}
    </>
  );
}

function ReverseModal({ payment, onClose, onDone }) {
  const [reason, setReason] = useState('');
  const [busy, run] = useAction();
  const go = (e) => {
    e.preventDefault();
    run(async () => { await api.reverse(payment.id, { reason }); onDone(); }, 'Payment reverse করা হয়েছে।');
  };
  return (
    <Modal title={`Receipt ${payment.receiptNo} reverse করবেন?`} onClose={onClose}>
      <p className="muted">{taka(payment.amount)} — এটি আর ফেরানো যাবে না এবং receipt নম্বরটি আর ব্যবহার হবে না।</p>
      <form onSubmit={go} className="stack">
        <Field label="Reverse করার কারণ"><textarea rows={3} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} required autoFocus /></Field>
        <div className="actions">
          <button type="button" className="btn" onClick={onClose}>বাতিল</button>
          <button className="btn danger solid" disabled={busy || !reason.trim()}>{busy ? 'অপেক্ষা করুন…' : 'Reverse করুন'}</button>
        </div>
      </form>
    </Modal>
  );
}

/* ───────────── দৈনিক collection ───────────── */
export function Collections({ branchId, branches }) {
  const [date, setDate] = useState(todayDhaka());
  const rep = useLoad(() => (branchId && date ? api.collections(branchId, date) : Promise.resolve(null)), [branchId, date]);
  const branch = branches.find((b) => b.id === branchId);

  return (
    <>
      <h1>দৈনিক collection</h1>
      <section className="panel">
        <div className="row2 even">
          <Field label="Branch"><input value={branch?.name || '—'} readOnly /></Field>
          <Field label="তারিখ (বাংলাদেশ সময়)"><input type="date" value={date} max={todayDhaka()} onChange={(e) => setDate(e.target.value)} /></Field>
        </div>
      </section>
      {!branchId && <NoBranch />}
      {rep.error && <ErrorBox message={rep.error} onRetry={rep.reload} />}
      {rep.loading && <Loading />}
      {rep.data && (
        <>
          <div className="stats">
            <div className="stat"><span>Payment ({rep.data.paymentCount}টি)</span><b className="num">{taka(rep.data.paymentTotal)}</b></div>
            <div className="stat"><span>Reversal ({rep.data.reversalCount}টি)</span><b className="num bad">− {taka(rep.data.reversalTotal)}</b></div>
            <div className="stat hot"><span>নিট collection</span><b className="num">{taka(rep.data.net)}</b></div>
          </div>
          <div className="grid2">
            <LineTable title="গৃহীত payment" rows={rep.data.payments} empty="এই দিনে কোনো payment নেই।" />
            <LineTable title="এই দিনে করা reversal" rows={rep.data.reversals} reversal empty="এই দিনে কোনো reversal নেই।" />
          </div>
        </>
      )}
    </>
  );
}

function LineTable({ title, rows, empty, reversal }) {
  return (
    <section className="panel">
      <h2>{title}</h2>
      {rows.length === 0 ? <p className="muted">{empty}</p> : (
        <div className="scroll">
          <table className="tbl">
            <thead><tr><th>Receipt</th><th>Student</th><th>সময়</th><th className="r">অঙ্ক</th></tr></thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={r.receiptNo + i}>
                  <td className="num"><b>{r.receiptNo}</b></td>
                  <td>{r.studentName}{reversal && <div className="muted sm">কারণ: {r.reason}</div>}</td>
                  <td>{fmtDT(r.at)}</td>
                  <td className="r num">{reversal ? '− ' : ''}{taka(r.amount)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
