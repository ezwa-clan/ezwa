// Data layer. LIVE = saved in your GitHub repo (everyone sees it).
// DEMO = no repo configured yet → saved in this browser only, for trying the admin panel.
import CONFIG from './config.js?v=202612120220';

export const LIVE = !!(CONFIG.owner && CONFIG.repo);
const DEMO_KEY = 'ezwa_demo_data';
const TOKEN_KEY = 'ezwa_admin_token';
const API = 'https://api.github.com';

let data = null;
const subs = new Set();
const pendingImages = new Map(); // path → dataURL (shown until GitHub Pages publishes the file)

export const getData = () => data;
export const onChange = fn => subs.add(fn);
const emit = () => subs.forEach(f => { try { f(data); } catch (e) { console.error(e); } });

export function img(path) { return pendingImages.get(path) || path || ''; }

async function fetchPublic() {
  const r = await fetch('data/data.json?v=' + Date.now(), { cache: 'no-store' });
  if (!r.ok) throw new Error('data ' + r.status);
  return r.json();
}

export async function load() {
  let d = null;
  if (!LIVE) { try { d = JSON.parse(localStorage.getItem(DEMO_KEY) || 'null'); } catch (e) {} }
  if (!d) d = await fetchPublic();
  data = d;
  return d;
}

export async function refresh() {
  try {
    const before = JSON.stringify(data);
    if (LIVE) data = await fetchPublic();
    else { const d = JSON.parse(localStorage.getItem(DEMO_KEY) || 'null'); if (d) data = d; }
    if (JSON.stringify(data) !== before) emit();
  } catch (e) { /* offline — keep last */ }
}

// demo mode: other tabs see changes instantly
addEventListener('storage', e => { if (e.key === DEMO_KEY && e.newValue) { data = JSON.parse(e.newValue); emit(); } });

// ── admin auth ───────────────────────────────────────────
export const getToken = () => localStorage.getItem(TOKEN_KEY) || '';
export const setToken = t => t ? localStorage.setItem(TOKEN_KEY, t) : localStorage.removeItem(TOKEN_KEY);

async function gh(method, path, body) {
  const r = await fetch(`${API}/repos/${CONFIG.owner}/${CONFIG.repo}/${path}`, {
    method,
    headers: { Authorization: `Bearer ${getToken()}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' },
    body: body ? JSON.stringify(body) : undefined
  });
  return r;
}

export async function verifyToken(token) {
  const r = await fetch(`${API}/repos/${CONFIG.owner}/${CONFIG.repo}`, {
    headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json' }
  });
  if (!r.ok) return { ok: false, reason: r.status === 404 ? 'المستودع غير موجود أو المفتاح ما له صلاحية عليه' : 'المفتاح غير صحيح' };
  const j = await r.json();
  if (!j.permissions?.push) return { ok: false, reason: NO_WRITE };
  // فحص كتابة حقيقي بدون ما يتغير شي: نرسل حفظ ببصمة غلط. 409 = يقدر يكتب، 403 = ما يقدر
  const p = await fetch(`${API}/repos/${CONFIG.owner}/${CONFIG.repo}/contents/data/data.json`, {
    method: 'PUT', headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json' },
    body: JSON.stringify({ message: 'check', content: 'e30=', sha: '0'.repeat(40), branch: CONFIG.branch || 'main' })
  });
  if (p.status === 403 || p.status === 404) return { ok: false, reason: NO_WRITE };
  if (p.status === 401) return { ok: false, reason: 'المفتاح غير صحيح أو منتهي' };
  return { ok: true };
}
const NO_WRITE = 'المفتاح يقرأ بس وما يقدر يحفظ. سوّ مفتاح جديد على مستودع ezwa وخلّ Contents على Read and write';
async function why(res, what) {
  if (res.status === 401) return new Error('المفتاح غير صحيح أو انتهى. ادخل من تبويب الربط وحط مفتاح جديد');
  if (res.status === 403 || res.status === 404) return new Error(NO_WRITE);
  let m = ''; try { m = (await res.json()).message || ''; } catch (e) {}
  return new Error(`${what} (${res.status}${m ? ': ' + m : ''})`);
}

const b64enc = str => { const b = new TextEncoder().encode(str); let s = ''; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000)); return btoa(s); };
const b64dec = b64 => new TextDecoder().decode(Uint8Array.from(atob(b64.replace(/\n/g, '')), c => c.charCodeAt(0)));

// Apply a change to the latest data and save it. Safe when two admins edit at once.
export async function commit(mutate, message = 'تحديث طلق') {
  if (!LIVE) {
    const d = structuredClone(data); mutate(d);
    localStorage.setItem(DEMO_KEY, JSON.stringify(d)); data = d; emit(); return;
  }
  const branch = CONFIG.branch || 'main';
  for (let attempt = 0; attempt < 4; attempt++) {
    const g = await gh('GET', `contents/data/data.json?ref=${branch}&t=${Date.now()}`);
    if (!g.ok) throw await why(g, 'تعذّر قراءة البيانات');
    const f = await g.json();
    const cur = JSON.parse(b64dec(f.content));
    mutate(cur);
    const p = await gh('PUT', 'contents/data/data.json', { message, content: b64enc(JSON.stringify(cur, null, 2) + '\n'), sha: f.sha, branch });
    if (p.ok) { data = cur; emit(); return; }
    if (p.status !== 409 && p.status !== 422) throw await why(p, 'تعذّر الحفظ');
    await new Promise(r => setTimeout(r, 600));
  }
  throw new Error('تعذّر الحفظ، حاول مرة ثانية');
}

// Resize an image in the browser, then store it.
export async function uploadImage(file, maxW = 1000) {
  const url = await new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.onerror = rej; fr.readAsDataURL(file); });
  const im = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
  const w = LIVE ? maxW : Math.min(maxW, 640);
  const scale = Math.min(1, w / im.width);
  const c = document.createElement('canvas'); c.width = Math.round(im.width * scale); c.height = Math.round(im.height * scale);
  c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
  const out = c.toDataURL('image/jpeg', LIVE ? .86 : .78);
  if (!LIVE) return out;
  const path = `assets/uploads/${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}.jpg`;
  const p = await gh('PUT', `contents/${path}`, { message: 'صورة جديدة', content: out.split(',')[1], branch: CONFIG.branch || 'main' });
  if (!p.ok) throw await why(p, 'تعذّر رفع الصورة');
  pendingImages.set(path, out);
  return path;
}

export function resetDemo() { localStorage.removeItem(DEMO_KEY); }
