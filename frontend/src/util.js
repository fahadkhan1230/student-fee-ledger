const TZ = 'Asia/Dhaka';
const dt = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: true });
export const fmtDT = (iso) => (iso ? dt.format(new Date(iso)) : '—');
export const taka = (n) => '৳ ' + Number(n || 0).toLocaleString('en-IN');
export const todayDhaka = () => new Date().toLocaleDateString('en-CA', { timeZone: TZ });
export const nowDhakaLocal = () => new Date().toLocaleString('sv-SE', { timeZone: TZ }).slice(0, 16).replace(' ', 'T');
// datetime-local value (Dhaka wall-clock) -> UTC ISO
export const dhakaLocalToISO = (v) => new Date(v + ':00+06:00').toISOString();
export const uid = () =>
  globalThis.crypto?.randomUUID?.() ?? 'k' + Date.now().toString(36) + Math.random().toString(36).slice(2, 12);
// Same rule as the server: whole taka, exact .5 rounds up. Integer math only.
export const discountOf = (fee, pct) => {
  const h = Math.round(Number(pct || 0) * 100);
  return Math.floor((fee * h + 5000) / 10000);
};
