const BASE = (import.meta.env.VITE_API_URL || 'http://localhost:8080').replace(/\/$/, '');
const FALLBACK = {
  400: 'ইনপুট ঠিক নেই। ঘরগুলো আবার দেখুন।',
  404: 'তথ্য পাওয়া যায়নি।',
  409: 'এই কাজটি আগেই হয়ে গেছে।',
  422: 'এই কাজটি করা সম্ভব নয়।',
  500: 'সার্ভারে সমস্যা হয়েছে। একটু পরে আবার চেষ্টা করুন।',
};

export class ApiError extends Error {
  constructor(message, status) { super(message); this.status = status; }
}

async function req(method, path, body, headers = {}) {
  let res;
  try {
    res = await fetch(BASE + path, {
      method,
      headers: { 'Content-Type': 'application/json', ...headers },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError('সার্ভারের সাথে যোগাযোগ করা যাচ্ছে না। Backend চালু আছে কি না এবং ইন্টারনেট সংযোগ দেখুন।', 0);
  }
  let data = null;
  const text = await res.text();
  if (text) { try { data = JSON.parse(text); } catch { /* non-JSON body */ } }
  if (!res.ok) throw new ApiError(data?.message || FALLBACK[res.status] || 'কিছু একটা ভুল হয়েছে।', res.status);
  return data;
}

export const api = {
  branches: () => req('GET', '/branches'),
  addBranch: (b) => req('POST', '/branches', b),
  programs: () => req('GET', '/programs'),
  addProgram: (p) => req('POST', '/programs', p),
  setFee: (id, b) => req('PATCH', `/courses/${id}`, b),
  admit: (b) => req('POST', '/students', b),
  students: (q) => req('GET', '/students' + (q ? `?q=${encodeURIComponent(q)}` : '')),
  student: (id) => req('GET', `/students/${id}`),
  pay: (id, b, key) => req('POST', `/students/${id}/payments`, b, { 'Idempotency-Key': key }),
  reverse: (id, b) => req('POST', `/payments/${id}/reversal`, b),
  collections: (branchId, date) => req('GET', `/branches/${branchId}/collections?date=${date}`),
};
