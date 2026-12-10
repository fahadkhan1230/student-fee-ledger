import { useEffect, useState } from 'react';
import { api } from './api.js';
import { useLoad, useToast } from './ui.jsx';
import { Admission, Collections, Setup, StudentDetails, Students } from './pages.jsx';

const NAV = [
  ['admission', 'ভর্তি'],
  ['students', 'Student তালিকা'],
  ['collections', 'দৈনিক collection'],
  ['setup', 'Setup'],
];

const parseHash = () => {
  const [page = 'admission', id] = location.hash.replace(/^#\/?/, '').split('/');
  return { page, id };
};

export default function App() {
  const [route, setRoute] = useState(parseHash());
  const [branchId, setBranchId] = useState(localStorage.getItem('branchId') || '');
  const toast = useToast();
  const branches = useLoad(() => api.branches());

  useEffect(() => {
    const h = () => setRoute(parseHash());
    window.addEventListener('hashchange', h);
    return () => window.removeEventListener('hashchange', h);
  }, []);

  const list = branches.data || [];
  useEffect(() => {
    if (branches.error) toast('err', branches.error);
  }, [branches.error]);
  useEffect(() => {
    if (!list.length) return;
    if (!list.some((b) => b.id === branchId)) setBranchId(list[0].id);
  }, [list, branchId]);
  useEffect(() => { if (branchId) localStorage.setItem('branchId', branchId); }, [branchId]);

  const ctx = { branchId, branches: list };
  const current = route.page === 'students' && route.id ? 'students' : route.page;

  return (
    <div className="shell">
      <aside className="rail">
        <div className="brand"><b>ফি লেজার</b><span>Student fee ও due হিসাব</span></div>
        <nav>
          {NAV.map(([k, label]) => (
            <a key={k} href={'#/' + k} className={current === k ? 'on' : ''}>{label}</a>
          ))}
        </nav>
        <p className="rail-note">সব সময় বাংলাদেশ সময় (UTC+6) অনুযায়ী দেখানো হচ্ছে।</p>
      </aside>

      <div className="main">
        <header className="top">
          <label className="branch-pick">
            <span>আপনার branch</span>
            <select value={branchId} onChange={(e) => setBranchId(e.target.value)} disabled={!list.length}>
              {!list.length && <option value="">আগে Setup থেকে branch তৈরি করুন</option>}
              {list.map((b) => <option key={b.id} value={b.id}>{b.name} (কোড {String(b.code).padStart(3, '0')})</option>)}
            </select>
          </label>
        </header>

        <main className="content">
          {route.page === 'setup' && <Setup reloadBranches={branches.reload} />}
          {route.page === 'admission' && <Admission {...ctx} />}
          {route.page === 'students' && !route.id && <Students />}
          {route.page === 'students' && route.id && <StudentDetails key={route.id} id={route.id} {...ctx} />}
          {route.page === 'collections' && <Collections {...ctx} />}
          {!['setup', 'admission', 'students', 'collections'].includes(route.page) && (
            <p className="muted pad">এই পেজটি পাওয়া যায়নি। বাম পাশের মেনু থেকে বেছে নিন।</p>
          )}
        </main>
      </div>
    </div>
  );
}
