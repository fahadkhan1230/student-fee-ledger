import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';

const ToastCtx = createContext(() => {});
export const useToast = () => useContext(ToastCtx);

export function ToastProvider({ children }) {
  const [items, setItems] = useState([]);
  const push = useCallback((kind, text) => {
    const id = Math.random();
    setItems((x) => [...x, { id, kind, text }]);
    setTimeout(() => setItems((x) => x.filter((i) => i.id !== id)), kind === 'err' ? 8000 : 3500);
  }, []);
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="toasts" role="status" aria-live="polite">
        {items.map((i) => <div key={i.id} className={'toast ' + i.kind}>{i.text}</div>)}
      </div>
    </ToastCtx.Provider>
  );
}

export class ErrorBoundary extends React.Component {
  state = { err: null };
  static getDerivedStateFromError(err) { return { err }; }
  render() {
    if (!this.state.err) return this.props.children;
    return (
      <div className="fatal">
        <h1>পেজটি দেখানো যাচ্ছে না</h1>
        <p>অপ্রত্যাশিত একটি সমস্যা হয়েছে। পেজ রিফ্রেশ করে আবার চেষ্টা করুন।</p>
        <button className="btn primary" onClick={() => location.reload()}>রিফ্রেশ করুন</button>
      </div>
    );
  }
}

/** Runs one action at a time. A second click while busy is ignored (ref check is synchronous, so even a
 *  very fast double click cannot slip through before React re-renders). */
export function useAction() {
  const toast = useToast();
  const lock = useRef(false);
  const [busy, setBusy] = useState(false);
  const run = async (fn, okMsg) => {
    if (lock.current) return false;
    lock.current = true; setBusy(true);
    try {
      const r = await fn();
      if (okMsg) toast('ok', okMsg);
      return r ?? true;
    } catch (e) {
      toast('err', e.message || 'অজানা সমস্যা হয়েছে।');
      return false;
    } finally { lock.current = false; setBusy(false); }
  };
  return [busy, run];
}

export function useLoad(fn, deps = []) {
  const [s, setS] = useState({ data: null, error: null, loading: true });
  const [n, setN] = useState(0);
  useEffect(() => {
    let off = false;
    setS((p) => ({ ...p, loading: true, error: null }));
    fn().then((d) => !off && setS({ data: d, error: null, loading: false }))
        .catch((e) => !off && setS({ data: null, error: e.message, loading: false }));
    return () => { off = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, n]);
  return { ...s, reload: () => setN((x) => x + 1) };
}

export const Field = ({ label, hint, children }) => (
  <label className="field"><span>{label}</span>{children}{hint && <small>{hint}</small>}</label>
);

export const Loading = () => <div className="muted pad">লোড হচ্ছে…</div>;

export const ErrorBox = ({ message, onRetry }) => (
  <div className="errbox" role="alert">
    <p>{message}</p>
    {onRetry && <button className="btn" onClick={onRetry}>আবার চেষ্টা করুন</button>}
  </div>
);

export function Modal({ title, onClose, children }) {
  useEffect(() => {
    const h = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [onClose]);
  return (
    <div className="scrim" onMouseDown={onClose}>
      <div className="modal" role="dialog" aria-modal="true" aria-label={title} onMouseDown={(e) => e.stopPropagation()}>
        <h3>{title}</h3>
        {children}
      </div>
    </div>
  );
}
