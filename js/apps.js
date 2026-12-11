// طلبات الانضمام (من صفحة التقديم) — يقرأها الأدمن فقط بعد الدخول بحساب Google
import CONFIG from './config.js?v=202612120145';

const FB = CONFIG.firebase || {};
const SDK = 'https://www.gstatic.com/firebasejs/10.12.2/';
const BASE = () => `https://firestore.googleapis.com/v1/projects/${FB.projectId}/databases/(default)/documents/applications`;
let authP = null;

async function auth() {
  if (!authP) authP = (async () => {
    const [{ initializeApp }, A] = await Promise.all([import(SDK + 'firebase-app.js'), import(SDK + 'firebase-auth.js')]);
    const app = initializeApp({ apiKey: FB.apiKey, authDomain: FB.authDomain || `${FB.projectId}.firebaseapp.com`, projectId: FB.projectId });
    const a = A.getAuth(app);
    await new Promise(r => { const off = A.onAuthStateChanged(a, () => { off(); r(); }); });
    return { a, A };
  })();
  return authP;
}

export async function currentUser() { const { a } = await auth(); return a.currentUser; }
export async function signIn() { const { a, A } = await auth(); return (await A.signInWithPopup(a, new A.GoogleAuthProvider())).user; }
export async function signOut() { const { a, A } = await auth(); await A.signOut(a); }

async function call(url, opts = {}) {
  const u = await currentUser(); if (!u) throw new Error('سجّل دخول أول');
  const res = await fetch(url, { ...opts, headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + await u.getIdToken(), ...(opts.headers || {}) } });
  if (res.status === 403) throw new Error('هذا الحساب ما عنده صلاحية يشوف الطلبات');
  if (!res.ok) throw new Error('صار خطأ (' + res.status + ')');
  return res.status === 204 ? null : res.json();
}

const val = x => x && (x.stringValue ?? x.timestampValue ?? x.integerValue ?? x.booleanValue);
export async function list() {
  let out = [], token = '';
  do {
    const j = await call(`${BASE()}?pageSize=300${token ? '&pageToken=' + token : ''}`);
    out = out.concat((j.documents || []).map(d => {
      const f = d.fields || {};
      return { path: d.name, id: d.name.split('/').pop(), name: val(f.name) || '', phone: val(f.phone) || '', sent: val(f.sent) || d.createTime, status: val(f.status) || 'new', text: val(f.text) || '' };
    }));
    token = j.nextPageToken || '';
  } while (token);
  return out.sort((a, b) => String(b.sent).localeCompare(String(a.sent)));
}
export const setStatus = (id, status) =>
  call(`${BASE()}/${id}?updateMask.fieldPaths=status`, { method: 'PATCH', body: JSON.stringify({ fields: { status: { stringValue: status } } }) });
export const remove = id => call(`${BASE()}/${id}`, { method: 'DELETE' });

// رقم سعودي → رابط واتساب
export function waLink(phone) {
  let d = String(phone).replace(/[٠-٩]/g, c => '٠١٢٣٤٥٦٧٨٩'.indexOf(c)).replace(/\D/g, '');
  if (d.startsWith('00')) d = d.slice(2);
  else if (d.startsWith('05')) d = '966' + d.slice(1);
  else if (d.length === 9 && d.startsWith('5')) d = '966' + d;
  return 'https://wa.me/' + d;
}
