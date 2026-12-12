// Data layer: بيانات الموقع في Firebase (site/main) وتتحدث عند الكل فوراً.
// الحفظ يحتاج كلمة مرور الإدارة: كل حفظ يرفق "إثبات" مشتق منها، و Firebase يرفض أي حفظ بدونه.
// كلمة المرور نفسها ما تنحفظ في كود الموقع.
import CONFIG from './config.js?v=202612130014';
import { app as fbApp, sdk } from './fb.js?v=202612130014';

export const LIVE = true;
const KEY = 'talq_admin_k';
const FB = CONFIG.firebase || {};
const REST = `https://firestore.googleapis.com/v1/projects/${FB.projectId}/databases/(default)/documents`;
const BLANK = 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==';

let data = null;
const subs = new Set();
const imgCache = new Map(); // id → dataURL ('' while loading)

export const getData = () => data;
export const onChange = fn => subs.add(fn);
const emit = () => subs.forEach(f => { try { f(data); } catch (e) { console.error(e); } });

// ── images ───────────────────────────────────────────────
let imgT = 0;
export function img(path) {
  if (!path) return '';
  if (!path.startsWith('fs:')) return path;
  const id = path.slice(3);
  if (imgCache.has(id)) return imgCache.get(id) || BLANK;
  imgCache.set(id, '');
  fetch(`${REST}/images/${id}?key=${FB.apiKey}`).then(r => r.json()).then(j => {
    imgCache.set(id, j.fields?.d?.stringValue || BLANK);
    clearTimeout(imgT); imgT = setTimeout(() => document.dispatchEvent(new Event('talq-img')), 60);
  }).catch(() => imgCache.delete(id));
  return BLANK;
}

// ── read ─────────────────────────────────────────────────
async function fetchFile() {
  const r = await fetch('data/data.json?v=' + Date.now(), { cache: 'no-store' });
  if (!r.ok) throw new Error('data ' + r.status);
  return r.json();
}
async function fetchLive() {
  const r = await fetch(`${REST}/site/main?key=${FB.apiKey}&t=${Date.now()}`, { cache: 'no-store' });
  if (r.status === 404) return null;
  if (!r.ok) throw new Error('live ' + r.status);
  const j = await r.json();
  return JSON.parse(j.fields.json.stringValue);
}

export async function load() {
  let d = null;
  try { d = await fetchLive(); } catch (e) { console.warn(e); }
  data = d || await fetchFile();
  watch();
  return data;
}

// realtime: any save shows up for everyone right away
async function watch() {
  try {
    const [fa, F] = await Promise.all([fbApp(), sdk('firestore')]);
    F.onSnapshot(F.doc(F.getFirestore(fa), 'site', 'main'), s => {
      if (!s.exists()) return;
      const before = JSON.stringify(data);
      data = JSON.parse(s.data().json);
      if (JSON.stringify(data) !== before) emit();
    }, e => console.warn('watch', e));
  } catch (e) { console.warn(e); }
}

export async function refresh() {
  try {
    const d = await fetchLive(); if (!d) return;
    const before = JSON.stringify(data); data = d;
    if (JSON.stringify(data) !== before) emit();
  } catch (e) { /* offline — keep last */ }
}

// ── admin ────────────────────────────────────────────────
const sha = async t => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)))].map(b => b.toString(16).padStart(2, '0')).join('');
const rid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
export const isAdmin = () => !!localStorage.getItem(KEY);
export function logout() { localStorage.removeItem(KEY); }

async function fs() {
  const [fa, F] = await Promise.all([fbApp(), sdk('firestore')]);
  return { F, db: F.getFirestore(fa) };
}
const gate = (F, db, k) => { const op = rid(); return [op, F.doc(db, 'gate', op), { k, at: Date.now() }]; };
const denied = e => /permission|insufficient/i.test(e?.code || e?.message || '');

// يتأكد من كلمة المرور عند Firebase نفسه، مو بس في المتصفح
export async function login(pw) {
  const k = await sha('talq-admin-v1:' + pw);
  const { F, db } = await fs();
  const [, ref, body] = gate(F, db, k);
  try { await F.setDoc(ref, body); }
  catch (e) { if (denied(e)) return false; throw new Error('ما قدرنا نتأكد، تأكد من النت'); }
  localStorage.setItem(KEY, k);
  return true;
}

function needKey() {
  const k = localStorage.getItem(KEY);
  if (!k) throw new Error('سجّل دخول الإدارة أول');
  return k;
}

// Apply a change to the latest data and save it. Safe when two admins edit at once.
export async function commit(mutate, message = 'تحديث طلق') {
  const k = needKey();
  const { F, db } = await fs();
  const site = F.doc(db, 'site', 'main');
  let saved;
  try {
    await F.runTransaction(db, async tx => {
      const s = await tx.get(site);
      const cur = s.exists() ? JSON.parse(s.data().json) : await fetchFile();
      mutate(cur);
      const [op, ref, body] = gate(F, db, k);
      tx.set(ref, body);
      tx.set(site, { json: JSON.stringify(cur), op, at: Date.now(), by: String(message).slice(0, 120) });
      saved = cur;
    });
  } catch (e) {
    if (denied(e)) { logout(); throw new Error('كلمة مرور الإدارة تغيّرت أو غلط. ادخل من جديد'); }
    throw new Error('تعذّر الحفظ، تأكد من النت وحاول مرة ثانية');
  }
  data = saved; emit();
}

// Resize an image in the browser, then store it in Firebase.
export async function uploadImage(file, maxW = 1000) {
  const k = needKey();
  const url = await new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.onerror = rej; fr.readAsDataURL(file); });
  const im = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
  let w = maxW, out;
  do {
    const scale = Math.min(1, w / im.width);
    const c = document.createElement('canvas'); c.width = Math.round(im.width * scale); c.height = Math.round(im.height * scale);
    c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
    out = c.toDataURL('image/jpeg', .82); w = Math.round(w * .8);
  } while (out.length > 700000 && w > 300);
  const { F, db } = await fs();
  const id = rid();
  const [op, ref, body] = gate(F, db, k);
  const b = F.writeBatch(db);
  b.set(ref, body); b.set(F.doc(db, 'images', id), { d: out, op, at: Date.now() });
  try { await b.commit(); }
  catch (e) { if (denied(e)) { logout(); throw new Error('كلمة مرور الإدارة غلط. ادخل من جديد'); } throw new Error('تعذّر رفع الصورة'); }
  imgCache.set(id, out);
  return 'fs:' + id;
}

// ── proofs & invitations ─────────────────────────────────
// كتابة محمية: يرفق "إثبات" مشتق من كلمة المرور، و Firebase يرفض الكتابة بدونه
export async function withProof(k, fn) {
  if (!k) throw new Error('سجّل دخولك أول');
  const { F, db } = await fs();
  const [op, ref, body] = gate(F, db, k);
  const b = F.writeBatch(db);
  b.set(ref, body);
  fn(F, db, b, op);
  try { await b.commit(); }
  catch (e) { if (denied(e)) throw new Error('ما عندك صلاحية. ادخل باسمك وكلمة المرور من جديد'); throw new Error('تأكد من النت وحاول مرة ثانية'); }
}
export const firestore = fs;

// رمز الدعوة: ما يقدر يطلّعه إلا اللي يعرف كلمة مرور الإدارة
export async function inviteCode(id) { return (await sha(needKey() + ':inv:' + id)).slice(0, 24); }
export async function addInvite(name) {
  const k = needKey(), id = rid(), code = await inviteCode(id);
  await withProof(k, (F, db, b, op) => b.set(F.doc(db, 'invites', code), { name, on: true, op, at: Date.now() }));
  await commit(d => { (d.invites = d.invites || []).push({ id, name, at: Date.now() }); }, 'دعوة: ' + name);
  return code;
}
export async function removeInvite(id) {
  const k = needKey(), inv = (data.invites || []).find(x => x.id === id); if (!inv) return;
  const code = await inviteCode(id);
  await withProof(k, (F, db, b, op) => b.set(F.doc(db, 'invites', code), { name: inv.name, on: false, op, at: Date.now() }));
  await commit(d => { d.invites = (d.invites || []).filter(x => x.id !== id); }, 'إلغاء دعوة: ' + inv.name);
}
export async function readInvite(code) {
  if (!/^[0-9a-f]{24}$/.test(code || '')) return null;
  const r = await fetch(`${REST}/invites/${code}?key=${FB.apiKey}`);
  if (!r.ok) return null;
  const f = (await r.json()).fields || {};
  return f.on?.booleanValue ? { name: f.name?.stringValue || '' } : null;
}
