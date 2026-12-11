// لوحة الإدارة — فهد وفيصل فقط
import CONFIG from './config.js?v=202612120156';
import * as store from './store.js?v=202612120156';
import { $, $$, esc, toast, TIER, sortMembers, checkPass, isAuthed, markAuthed, saveRoomKey } from './app.js?v=202612120156';
import * as daily from './daily.js?v=202612120156';
import * as apps from './apps.js?v=202612120156';

const root = () => $('#adminRoot');
let tab = 'meet';
let editing = null; // {type, id}
const ADMIN_NAME_KEY = 'ezwa_admin_name';
const adminName = () => localStorage.getItem(ADMIN_NAME_KEY) || '';

export function openAdmin() {
  document.body.style.overflow = 'hidden';
  window.__lenis?.stop();
  draw();
}
function close() {
  root().innerHTML = '';
  document.body.style.overflow = '';
  window.__lenis?.start();
  if (location.hash === '#admin') history.replaceState(null, '', location.pathname);
}

let tokenChecked = false;
async function busy(fn, okMsg) {
  const b = document.createElement('div'); b.className = 'adm__busy'; b.innerHTML = '<span>جاري الحفظ…</span>';
  document.body.appendChild(b);
  try { await fn(); if (okMsg) toast(okMsg + (store.LIVE ? ' — يظهر عند الكل خلال دقيقة تقريباً' : '')); return true; }
  catch (e) { console.error(e); toast('⚠️ ' + (e.message || 'صار خطأ')); return false; }
  finally { b.remove(); }
}

// ── shell ────────────────────────────────────────────────
function draw() {
  const authed = isAuthed() && (store.LIVE ? !!store.getToken() && !!adminName() : !!adminName());
  if (!authed) return drawLogin();
  const tabs = [['meet', '🔴', 'الاجتماع'], ['daily', '📊', 'التحدي اليومي'], ['apps', '📨', 'الطلبات'], ['members', '👥', 'الأعضاء'], ['stories', '🛣️', 'الوقفات'], ['shots', '📸', 'اللقطات'], ['settings', '⚙️', 'الربط']];
  root().innerHTML = `
  <div class="adm">
    <button class="icon-btn adm__close" data-x aria-label="إغلاق">✕</button>
    <aside class="adm__side">
      <div class="adm__brand"><svg viewBox="0 0 100 100"><use href="#emblem"/></svg> الإدارة</div>
      <div class="adm__who">هلا يا <b>${esc(adminName())}</b></div>
      ${tabs.map(([k, i, l]) => `<button class="adm__tab ${tab === k ? 'on' : ''}" data-tab="${k}"><span>${i}</span>${l}</button>`).join('')}
      <div class="adm__spacer"></div>
      <div class="adm__mode">${store.LIVE ? `متصل بـ <b>${esc(CONFIG.owner)}/${esc(CONFIG.repo)}</b><br>التعديلات تظهر عند الكل.` : `<b>وضع التجربة</b><br>التعديلات تنحفظ على هذا الجهاز فقط لين نربط الموقع بـ GitHub.`}</div>
    </aside>
    <section class="adm__main" id="admMain"></section>
  </div>`;
  $$('[data-tab]', root()).forEach(b => b.onclick = () => { tab = b.dataset.tab; editing = null; draw(); });
  $('[data-x]', root()).onclick = close;
  if (store.LIVE && !tokenChecked) {
    tokenChecked = true;
    store.verifyToken(store.getToken()).then(v => { if (!v.ok) { store.setToken(''); toast('⚠️ ' + v.reason, 9000); draw(); } }).catch(() => { tokenChecked = false; });
  }
  ({ meet: drawMeet, daily: drawDaily, apps: drawApps, members: drawMembers, stories: drawStories, shots: drawShots, settings: drawSettings })[tab]();
}

function drawLogin() {
  const names = CONFIG.admins.map(a => `<option value="${esc(a.name)}">${esc(a.name)}</option>`).join('');
  root().innerHTML = `
  <div class="adm"><button class="icon-btn adm__close" data-x>✕</button>
    <section class="adm__main"><div class="adm__login">
      <div class="adm__h">دخول الإدارة</div>
      ${store.LIVE ? `
        <p class="adm__p">هذي اللوحة لفهد وفيصل فقط. تحتاج "مفتاح" من GitHub مرة وحدة على جهازك:</p>
        <ol class="adm__steps">
          <li>افتح <a href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noopener">صفحة إنشاء مفتاح في GitHub</a>.</li>
          <li>في <b>Repository access</b> اختر <b>Only select repositories</b> ثم اختر <b>${esc(CONFIG.repo)}</b>.</li>
          <li>في <b>Permissions</b> → <b>Contents</b> اختر <b>Read and write</b>.</li>
          <li>اضغط <b>Generate token</b> وانسخ المفتاح والصقه هنا.</li>
        </ol>
        <div class="fld"><label>المفتاح</label><input id="tk" class="ltr" type="password" placeholder="github_pat_…" autocomplete="off"></div>`
      : `<p class="adm__p">الموقع للحين في <b style="color:var(--gold)">وضع التجربة</b>: جرّب كل شي، والتعديلات تنحفظ على هذا الجهاز فقط. بعد ما نرفعه على GitHub تصير التعديلات للكل.</p>`}
      <div class="fld"><label>مين أنت؟</label><select id="an">${names}</select></div>
      <div class="fld"><label>كلمة مرور الأعضاء</label><input id="apw" type="password" autocomplete="current-password"></div>
      <button class="btn btn--gold" id="go">دخول</button>
      <p class="adm__p" style="margin-top:16px;font-size:13px">المفتاح ينحفظ في متصفحك فقط وما ينرسل لأي مكان غير GitHub.</p>
    </div></section></div>`;
  $('[data-x]', root()).onclick = close;
  $('#go').onclick = async () => {
    const name = $('#an').value;
    if (!(await checkPass($('#apw').value))) { $('#apw').value = ''; return toast('كلمة المرور غلط'); }
    markAuthed(); await saveRoomKey($('#apw').value);
    if (store.LIVE) {
      const t = $('#tk').value.trim(); if (!t) return toast('الصق المفتاح أول');
      const ok = await busy(async () => { const v = await store.verifyToken(t); if (!v.ok) throw new Error(v.reason); store.setToken(t); });
      if (!ok) return;
    }
    localStorage.setItem(ADMIN_NAME_KEY, name);
    toast('حيّاك يا ' + name.split(' ')[0]);
    draw();
  };
}

// ── meeting ──────────────────────────────────────────────
function goMajlis() { close(); document.dispatchEvent(new Event('open-majlis')); }
function drawMeet() {
  const d = store.getData(), m = d.meeting || {}, nx = d.nextMeeting || {};
  const localDT = nx.at ? new Date(new Date(nx.at).getTime() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16) : '';
  $('#admMain').innerHTML = `
    <div class="adm__h">الاجتماع</div>
    <p class="adm__p">لما تعقد اجتماع، يطلع عند كل الأعضاء تنبيه بشاشة كاملة وصوت، وإشعار للي فعّلوا التنبيهات.</p>
    ${m.active ? `
      <div class="adm__live"><i></i><div class="grow"><b style="font-family:var(--f-kufi);font-size:18px">المجلس منعقد الآن</b><br><small style="color:var(--muted)">${esc(m.title || '')} · دعا له ${esc(m.by || '')}</small></div>
      <button class="btn btn--primary btn--sm" id="goM">ادخل الصالة 🎙️</button>
      <button class="btn btn--ghost btn--sm" id="endM">إنهاء الاجتماع</button></div>` : `
      <div class="adm__card"><h4>اعقد اجتماع الآن</h4>
        <div class="fld"><label>عنوان الاجتماع</label><input id="mt" placeholder="مثال: اجتماع طارئ للمجلس"></div>
        <div class="fld"><label>ملاحظة (اختياري)</label><textarea id="mn" placeholder="مثال: الكل يدخل الروم خلال ١٠ دقايق"></textarea></div>
        <button class="btn btn--wine btn--lg" id="startM">🔴 اعقد المجلس الآن</button>
      </div>`}
    <div class="adm__card"><h4>جدولة الاجتماع القادم</h4>
      <p class="adm__p" style="margin-bottom:14px">يطلع عدّاد تنازلي عند الأعضاء.</p>
      <div class="adm__row">
        <div class="fld"><label>الموعد</label><input id="nAt" type="datetime-local" value="${localDT}"></div>
        <div class="fld"><label>العنوان</label><input id="nT" value="${esc(nx.title || '')}" placeholder="الاجتماع الأسبوعي"></div>
      </div>
      <button class="btn btn--gold btn--sm" id="saveN">حفظ الموعد</button>
      ${nx.at ? `<button class="btn btn--ghost btn--sm" id="clrN">إلغاء الموعد</button>` : ''}
    </div>`;
  const by = adminName();
  $('#startM') && ($('#startM').onclick = async () => {
    const title = $('#mt').value.trim() || 'اجتماع المجلس', note = $('#mn').value.trim();
    if (await busy(() => store.commit(d => { d.meeting = { active: true, id: 'm' + Date.now().toString(36), title, note, by, startedAt: new Date().toISOString() }; }, '🔴 اجتماع: ' + title), 'تم عقد المجلس')) { drawMeet(); goMajlis(); }
  });
  $('#goM') && ($('#goM').onclick = goMajlis);
  $('#endM') && ($('#endM').onclick = async () => {
    if (await busy(() => store.commit(d => { d.meeting = { ...d.meeting, active: false }; }, 'إنهاء الاجتماع'), 'تم إنهاء الاجتماع')) drawMeet();
  });
  $('#saveN').onclick = async () => {
    const v = $('#nAt').value; if (!v) return toast('اختر الموعد');
    const at = new Date(v).toISOString(), title = $('#nT').value.trim();
    if (await busy(() => store.commit(d => { d.nextMeeting = { at, title }; }, 'موعد الاجتماع القادم'), 'تم حفظ الموعد')) drawMeet();
  };
  $('#clrN') && ($('#clrN').onclick = async () => {
    if (await busy(() => store.commit(d => { d.nextMeeting = { at: null, title: '' }; }, 'إلغاء الموعد'), 'تم الإلغاء')) drawMeet();
  });
}

// ── applications ─────────────────────────────────────────
const ST = { new: ['جديد', '#f5dfa8'], ok: ['مقبول', '#22c55e'], no: ['مرفوض', '#fca5a5'] };
let appFilter = 'all', appOpen = '';
async function drawApps() {
  const M = () => $('#admMain');
  M().innerHTML = `<div class="adm__h">الطلبات</div><p class="adm__p">جاري التحميل…</p>`;
  let u;
  try { u = await apps.currentUser(); } catch (e) { M().innerHTML += `<p class="adm__p">⚠️ ما قدرنا نحمّل الدخول: ${esc(e.message)}</p>`; return; }
  if (tab !== 'apps') return;
  if (!u) {
    M().innerHTML = `<div class="adm__h">الطلبات</div>
      <div class="adm__card"><h4>دخول آمن</h4>
      <p class="adm__p">الطلبات فيها أرقام وبيانات المتقدمين، فما يشوفها إلا الأدمن. ادخل بحساب Google المسموح له.</p>
      <button class="btn btn--gold" id="gIn">الدخول بحساب Google</button></div>`;
    $('#gIn').onclick = async () => { try { await apps.signIn(); drawApps(); } catch (e) { toast('⚠️ ' + (e.code === 'auth/popup-closed-by-user' ? 'تسكّرت النافذة' : e.message)); } };
    return;
  }
  let all;
  try { all = await apps.list(); } catch (e) {
    M().innerHTML = `<div class="adm__h">الطلبات</div><div class="adm__card"><p class="adm__p">⚠️ ${esc(e.message)}<br><small>${esc(u.email || '')}</small></p>
      <button class="btn btn--ghost btn--sm" id="gOut">دخول بحساب ثاني</button></div>`;
    $('#gOut').onclick = async () => { await apps.signOut(); drawApps(); }; return;
  }
  if (tab !== 'apps') return;
  const cnt = k => all.filter(a => a.status === k).length;
  const rows = all.filter(a => appFilter === 'all' || a.status === appFilter);
  const when = iso => { try { return new Intl.DateTimeFormat('ar-SA', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Riyadh' }).format(new Date(iso)); } catch { return ''; } };
  M().innerHTML = `
    <div class="adm__h">الطلبات</div>
    <p class="adm__p">طلبات الانضمام من صفحة التقديم. داخل كـ <b class="ltr">${esc(u.email || '')}</b> · <button class="link" id="gOut" style="color:var(--accent)">خروج</button></p>
    <div class="adm__stats">
      <div class="adm__stat"><b>${all.length}</b><small>كل الطلبات</small></div>
      <div class="adm__stat"><b>${cnt('new')}</b><small>جديد</small></div>
      <div class="adm__stat"><b>${cnt('ok')}</b><small>مقبول</small></div>
      <div class="adm__stat"><b>${cnt('no')}</b><small>مرفوض</small></div>
    </div>
    <div class="adm__acts" style="margin-bottom:16px">${[['all', 'الكل'], ['new', 'جديد'], ['ok', 'مقبول'], ['no', 'مرفوض']].map(([k, l]) => `<button class="btn btn--sm ${appFilter === k ? 'btn--gold' : 'btn--ghost'}" data-af="${k}">${l}</button>`).join(' ')}
      <button class="btn btn--sm btn--ghost" id="aRe">↻ تحديث</button></div>
    ${rows.length ? rows.map(a => `
      <div class="adm__card app ${appOpen === a.id ? 'open' : ''}">
        <div class="app__head" data-ao="${esc(a.id)}">
          <div class="grow"><b>${esc(a.name)}</b><small>${esc(when(a.sent))}</small></div>
          <span class="app__st" style="color:${ST[a.status]?.[1] || '#aaa'}">● ${ST[a.status]?.[0] || a.status}</span>
        </div>
        ${appOpen === a.id ? `
          <div class="app__text">${esc(a.text)}</div>
          <div class="adm__acts" style="margin-top:14px">
            ${a.phone ? `<a class="btn btn--gold btn--sm" href="${esc(apps.waLink(a.phone))}" target="_blank" rel="noopener">واتساب المتقدم</a>` : ''}
            <button class="btn btn--ghost btn--sm" data-as="ok" data-id="${esc(a.id)}">✓ قبول</button>
            <button class="btn btn--ghost btn--sm" data-as="no" data-id="${esc(a.id)}">✗ رفض</button>
            ${a.status !== 'new' ? `<button class="btn btn--ghost btn--sm" data-as="new" data-id="${esc(a.id)}">رجّعه جديد</button>` : ''}
            <button class="btn btn--ghost btn--sm" data-ad="${esc(a.id)}" style="color:#fca5a5">حذف</button>
          </div>` : ''}
      </div>`).join('') : `<div class="adm__card"><p class="adm__p" style="margin:0">ما فيه طلبات ${appFilter === 'all' ? 'للحين' : 'هنا'}.</p></div>`}`;
  $('#gOut').onclick = async () => { await apps.signOut(); drawApps(); };
  $('#aRe').onclick = drawApps;
  $$('[data-af]').forEach(b => b.onclick = () => { appFilter = b.dataset.af; drawApps(); });
  $$('[data-ao]').forEach(b => b.onclick = () => { appOpen = appOpen === b.dataset.ao ? '' : b.dataset.ao; drawApps(); });
  $$('[data-as]').forEach(b => b.onclick = async () => { if (await busy(() => apps.setStatus(b.dataset.id, b.dataset.as), 'تم')) drawApps(); });
  $$('[data-ad]').forEach(b => b.onclick = async () => { if (!confirm('حذف الطلب نهائياً؟ ما يمديك ترجعه.')) return; if (await busy(() => apps.remove(b.dataset.ad), 'تم الحذف')) { appOpen = ''; drawApps(); } });
}

// ── daily challenge ──────────────────────────────────────
let dView = 'stats', dDay = '';
const sec1 = ms => daily.secs(ms) + ' ث';
const clock = iso => { try { return new Intl.DateTimeFormat('ar-SA', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Riyadh' }).format(new Date(iso)); } catch { return ''; } };

async function drawDaily() {
  const d = store.getData(), today = daily.dayOf(); dDay = dDay || today;
  const sub = [['stats', 'الإحصائيات'], ['bank', 'بنك الأسئلة'], ['setup', 'الربط بـ Firebase']];
  $('#admMain').innerHTML = `
    <div class="adm__h">التحدي اليومي</div>
    <p class="adm__p">${daily.ONLINE ? '✓ متصل بقاعدة البيانات. نتائج كل الأعضاء توصل هنا.' : '<b style="color:#fcd34d">وضع تجربة:</b> النتائج تنحفظ على هذا الجهاز فقط لين نربط Firebase.'}</p>
    <div class="adm__acts" style="margin-bottom:18px">${sub.map(([k, l]) => `<button class="btn btn--sm ${dView === k ? 'btn--gold' : 'btn--ghost'}" data-dv="${k}">${l}</button>`).join(' ')}</div>
    <div id="dMain"><p class="adm__p">جاري التحميل…</p></div>`;
  $$('[data-dv]').forEach(b => b.onclick = () => { dView = b.dataset.dv; drawDaily(); });
  if (dView === 'bank') return drawBank(d, today);
  if (dView === 'setup') return drawSetup();

  let all = [];
  try { all = await daily.results(); } catch (e) { $('#dMain').innerHTML = `<p class="adm__p">⚠️ ${esc(e.message)}</p>`; return; }
  if (tab !== 'daily' || dView !== 'stats') return;
  const members = sortMembers(d.members), q = daily.questionFor(dDay, d);
  const dayRs = daily.rankDay(all.filter(r => r.day === dDay));
  const answered = new Set(dayRs.map(r => r.member));
  const ok = dayRs.filter(r => r.correct);
  const avg = arr => arr.length ? arr.reduce((a, r) => a + r.ms, 0) / arr.length : 0;

  // last 7 days
  const days = [...Array(7)].map((_, i) => daily.addDays(today, i - 6));
  const bars = days.map(k => { const rs = all.filter(r => r.day === k); return { k, n: rs.length, c: rs.filter(r => r.correct).length }; });
  const maxN = Math.max(members.length, 1);

  // all-time per member
  const per = members.map(m => {
    const rs = all.filter(r => r.member === m.id), c = rs.filter(r => r.correct);
    return { m, n: rs.length, c: c.length, avg: avg(c), best: c.length ? Math.min(...c.map(r => r.ms)) : 0 };
  }).sort((a, b) => b.c - a.c || a.avg - b.avg);

  $('#dMain').innerHTML = `
    <div class="adm__card">
      <div class="adm__row" style="align-items:end">
        <div class="fld" style="margin:0"><label>اليوم</label><input type="date" id="dPick" value="${dDay}" max="${today}"></div>
        <div class="adm__p" style="margin:0">${dDay === today ? 'اليوم' : esc(daily.fmtDay(dDay))}<br><b>${q ? esc(q.q) : '—'}</b>${q ? `<br><small style="color:var(--green)">الصح: ${esc(q.options[q.answer])}</small>` : ''}</div>
      </div>
    </div>
    <div class="adm__stats">
      <div class="adm__stat"><b>${answered.size}/${members.length}</b><small>جاوبوا</small></div>
      <div class="adm__stat"><b>${dayRs.length ? Math.round(ok.length / dayRs.length * 100) : 0}%</b><small>نسبة الصح</small></div>
      <div class="adm__stat"><b>${ok.length ? daily.secs(avg(ok)) : '—'}</b><small>متوسط الوقت (ث)</small></div>
      <div class="adm__stat"><b>${ok[0] ? esc(ok[0].name.split(' ')[0]) : '—'}</b><small>الأسرع ${ok[0] ? '· ' + sec1(ok[0].ms) : ''}</small></div>
    </div>
    <div class="adm__card"><h4>نتائج ${dDay === today ? 'اليوم' : 'اليوم المختار'}</h4><div class="adm__scroll">
      <table class="adm__tbl"><tr><th>#</th><th>العضو</th><th>إجابته</th><th>النتيجة</th><th>الوقت</th><th>الساعة</th></tr>
      ${dayRs.map((r, i) => `<tr><td class="num">${i + 1}</td><td>${esc(r.name)}</td><td>${r.choice === -1 ? '<span class="d">خلص الوقت</span>' : esc(q?.options[r.choice] ?? '')}</td>
        <td class="${r.correct ? 'g' : 'r'}">${r.correct ? '✓ صح' : '✗ غلط'}</td><td class="num">${sec1(r.ms)}</td><td>${clock(r.at)}</td></tr>`).join('')}
      ${members.filter(m => !answered.has(m.id)).map(m => `<tr><td class="d">—</td><td>${esc(m.name)}</td><td class="d" colspan="4">ما جاوب</td></tr>`).join('')}
      </table></div></div>
    <div class="adm__card"><h4>آخر ٧ أيام</h4>
      <div class="adm__bars">${bars.map(b => `<div title="${b.n} جاوبوا · ${b.c} صح"><small>${b.c}/${b.n}</small><span style="height:${Math.max(4, b.n / maxN * 100)}%"><i style="height:${b.n ? b.c / b.n * 100 : 0}%"></i></span><small>${esc(daily.fmtDay(b.k).split('،')[0])}</small></div>`).join('')}</div>
      <p class="adm__p" style="margin:10px 0 0;font-size:13px">طول العمود = كم واحد جاوب، والذهبي = كم واحد جاوب صح.</p></div>
    <div class="adm__card"><h4>الترتيب العام</h4><div class="adm__scroll">
      <table class="adm__tbl"><tr><th>العضو</th><th>شارك</th><th>صح</th><th>الدقة</th><th>متوسط الوقت</th><th>أسرع إجابة</th></tr>
      ${per.map(p => `<tr><td>${esc(p.m.name)}</td><td class="num">${p.n}</td><td class="num">${p.c}</td><td class="num">${p.n ? Math.round(p.c / p.n * 100) + '%' : '—'}</td>
        <td class="num">${p.c ? sec1(p.avg) : '—'}</td><td class="num">${p.c ? sec1(p.best) : '—'}</td></tr>`).join('')}
      </table></div></div>`;
  $('#dPick').onchange = e => { dDay = e.target.value || today; drawDaily(); };
}

function drawBank(d, today) {
  const dl = d.daily || { start: today, seconds: 15, questions: [] }, qs = dl.questions || [];
  const todayQ = daily.questionFor(today, d);
  // next date each question shows
  const nextDate = i => { const n = qs.length, base = Math.round(Date.parse((dl.start || today) + 'T00:00:00Z') / 864e5), t = Math.round(Date.parse(today + 'T00:00:00Z') / 864e5);
    let k = base + i; while (k < t) k += n; return new Date(k * 864e5).toISOString().slice(0, 10); };
  const order = qs.map((q, i) => ({ q, i, at: nextDate(i) })).sort((a, b) => a.at.localeCompare(b.at));
  $('#dMain').innerHTML = `
    <div class="adm__card"><h4>الإعدادات</h4>
      <div class="adm__row" style="align-items:end">
        <div class="fld" style="margin:0"><label>وقت الإجابة (ثواني)</label><input type="number" id="dSec" min="5" max="120" value="${dl.seconds || 15}"></div>
        <div><button class="btn btn--gold btn--sm" id="dSaveSec">حفظ</button></div>
      </div></div>
    <div class="adm__card"><h4>سؤال جديد</h4>
      <div class="fld"><label>السؤال *</label><input id="nq" placeholder="مثال: كم عدد أيام الأسبوع؟"></div>
      <div class="adm__row">${[0, 1, 2, 3].map(i => `<div class="fld"><label>الخيار ${i + 1}${i < 2 ? ' *' : ''}</label><input id="no${i}"></div>`).join('')}</div>
      <div class="fld"><label>الإجابة الصحيحة</label><select id="nA">${[0, 1, 2, 3].map(i => `<option value="${i}">الخيار ${i + 1}</option>`).join('')}</select></div>
      <button class="btn btn--gold btn--sm" id="addQ">＋ إضافة للبنك</button>
      <p class="adm__p" style="margin:10px 0 0;font-size:13px">الأسئلة الجديدة تنضاف لآخر الدور. فيه ${qs.length} سؤال، يعني يكفي ${qs.length} يوم قبل ما يرجع الدور من الأول.</p></div>
    <div class="adm__card"><h4>جدول الأسئلة</h4>
      ${order.map(({ q, i, at }) => `<div class="adm__q ${q === todayQ ? 'today' : ''}"><span class="d">${at === today ? '⭐ اليوم' : esc(daily.fmtDay(at))}</span>
        <div class="grow"><b>${esc(q.q)}</b><small>✓ ${esc(q.options[q.answer])}</small></div>${q === todayQ ? '' : `<button data-dq="${i}">حذف</button>`}</div>`).join('')}
    </div>`;
  const save = (fn, msg, ok) => busy(() => store.commit(dd => { dd.daily = dd.daily || { start: today, seconds: 15, questions: [] }; fn(dd.daily); }, msg), ok).then(r => r && drawDaily());
  $('#dSaveSec').onclick = () => { const v = Math.max(5, Math.min(120, +$('#dSec').value || 15)); save(x => { x.seconds = v; }, 'وقت التحدي: ' + v, 'تم الحفظ'); };
  $('#addQ').onclick = () => {
    const q = $('#nq').value.trim(), opts = [0, 1, 2, 3].map(i => $('#no' + i).value.trim()), a = +$('#nA').value;
    if (!q) return toast('اكتب السؤال');
    if (!opts[0] || !opts[1]) return toast('اكتب خيارين على الأقل');
    if (!opts[a]) return toast('الإجابة الصحيحة لازم تكون خيار مكتوب');
    const keep = opts.map((o, i) => [o, i]).filter(([o]) => o), options = keep.map(([o]) => o), answer = keep.findIndex(([, i]) => i === a);
    save(x => { x.questions.push({ id: 'd' + Date.now().toString(36), q, options, answer }); }, 'سؤال يومي جديد', 'تمت الإضافة');
  };
  $$('[data-dq]').forEach(b => b.onclick = () => {
    const i = +b.dataset.dq; if (!confirm('حذف السؤال؟\n' + qs[i].q)) return;
    const id = qs[i].id, curId = todayQ?.id;
    // حذف سؤال يغيّر الدور؛ نعدّل تاريخ البداية عشان سؤال اليوم يبقى نفسه
    save(x => {
      x.questions = x.questions.filter(q => q.id !== id);
      const ci = x.questions.findIndex(q => q.id === curId);
      if (ci >= 0) x.start = daily.addDays(today, -ci);
    }, 'حذف سؤال يومي', 'تم الحذف');
  });
}

function drawSetup() {
  const rules = `rules_version = '2';
service cloud.firestore {
  match /databases/{db}/documents {
    match /daily_results/{id} {
      allow read: if true;
      allow create: if id == request.resource.data.day + '_' + request.resource.data.member
        && request.resource.data.keys().hasOnly(['day','member','name','qid','choice','correct','ms','at'])
        && request.resource.data.ms is int
        && request.resource.data.ms >= 0 && request.resource.data.ms <= 130000;
      allow update, delete: if false;
    }
  }
}`;
  $('#dMain').innerHTML = `
    <div class="adm__card"><h4>${daily.ONLINE ? '✓ متصل' : 'الربط غير مفعّل'}</h4>
      <p class="adm__p">Firebase قاعدة بيانات مجانية من Google، تنحفظ فيها نتائج الأعضاء. القواعد تحت تسمح للعضو يسجّل نتيجته مرة وحدة باليوم، وما يقدر أحد يعدّلها أو يحذفها.</p>
      <div class="code">${esc(rules)}</div>
      <button class="btn btn--ghost btn--sm" id="cpR" style="margin-top:12px">نسخ القواعد</button></div>`;
  $('#cpR').onclick = () => navigator.clipboard.writeText(rules).then(() => toast('تم النسخ'));
}

// ── members ──────────────────────────────────────────────
function drawMembers() {
  const d = store.getData();
  if (editing?.type === 'member') return drawMemberForm(d.members.find(m => m.id === editing.id));
  $('#admMain').innerHTML = `
    <div class="adm__h">الأعضاء</div>
    <p class="adm__p">${d.members.length} عضو. أضف وعدّل واحذف من هنا.</p>
    <button class="btn btn--gold" id="addM" style="margin-bottom:20px">＋ إضافة عضو</button>
    <div class="adm__list">${sortMembers(d.members).map(m => `
      <div class="adm__item">
        ${m.photo ? `<img src="${esc(store.img(m.photo))}" alt="">` : `<span class="adm__ph">${esc((m.name || 'ع')[0])}</span>`}
        <div class="grow"><b>${esc(m.name)}</b><small>${TIER[m.tier] || ''} · ${esc((m.roles || []).join(' · '))}</small></div>
        <div class="adm__acts"><button data-ed="${esc(m.id)}">تعديل</button><button class="del" data-del="${esc(m.id)}">حذف</button></div>
      </div>`).join('')}</div>`;
  $('#addM').onclick = () => { editing = { type: 'member', id: null }; drawMembers(); };
  $$('[data-ed]').forEach(b => b.onclick = () => { editing = { type: 'member', id: b.dataset.ed }; drawMembers(); });
  $$('[data-del]').forEach(b => b.onclick = async () => {
    const m = d.members.find(x => x.id === b.dataset.del);
    if (!confirm(`حذف ${m.name} من الموقع؟`)) return;
    if (await busy(() => store.commit(dd => { dd.members = dd.members.filter(x => x.id !== m.id); }, 'حذف عضو: ' + m.name), 'تم الحذف')) drawMembers();
  });
}

function drawMemberForm(m) {
  const isNew = !m; m = m || { tier: 'member', roles: [], gallery: [], order: 50 };
  let photo = m.photo || '', gallery = [...(m.gallery || [])];
  $('#admMain').innerHTML = `
    <div class="adm__h">${isNew ? 'عضو جديد' : 'تعديل ' + esc(m.name)}</div>
    <p class="adm__p">المسميات الوظيفية بالإنجليزي، كل مسمى في سطر.</p>
    <div class="adm__card">
      <div class="adm__row">
        <div class="fld"><label>الاسم بالعربي *</label><input id="f_name" value="${esc(m.name || '')}"></div>
        <div class="fld"><label>الاسم بالإنجليزي</label><input id="f_en" class="ltr" value="${esc(m.nameEn || '')}"></div>
      </div>
      <div class="adm__row">
        <div class="fld"><label>الفئة</label><select id="f_tier">${Object.entries(TIER).map(([k, v]) => `<option value="${k}" ${m.tier === k ? 'selected' : ''}>${v}</option>`).join('')}</select></div>
        <div class="fld"><label>شارة (اختياري) — مثل: رئيس المجلس</label><input id="f_badge" value="${esc(m.badge || '')}"></div>
      </div>
      <div class="adm__row">
        <div class="fld"><label>المسميات (English)</label><textarea id="f_roles" class="ltr" placeholder="Founder&#10;Board Member">${esc((m.roles || []).join('\n'))}</textarea></div>
        <div class="fld"><label>الترتيب (رقم أصغر = أول)</label><input id="f_order" type="number" value="${esc(m.order ?? 50)}"></div>
      </div>
      <div class="fld"><label>النبذة</label><textarea id="f_bio">${esc(m.bio || '')}</textarea></div>
      <div class="adm__row">
        <div class="fld"><label>شعار رسمي (اختياري)</label><input id="f_motto" value="${esc(m.motto || '')}"></div>
        <div class="fld"><label>مقولة (اختياري)</label><input id="f_quote" value="${esc(m.quote || '')}"></div>
      </div>
      <div class="fld"><label>الصورة الرئيسية</label>
        <div class="adm__photo">${photo ? `<img id="pv" src="${esc(store.img(photo))}">` : '<img id="pv" style="display:none">'}<input id="f_photo" type="file" accept="image/*"></div></div>
      <div class="fld"><label>صور إضافية</label><input id="f_gal" type="file" accept="image/*" multiple><div class="adm__thumbs" id="galT"></div></div>
    </div>
    <button class="btn btn--gold" id="saveM">حفظ</button>
    <button class="btn btn--ghost" id="cancel">رجوع</button>`;
  const drawGal = () => {
    $('#galT').innerHTML = gallery.map((g, i) => `<div><img src="${esc(store.img(g))}"><button data-rm="${i}">✕</button></div>`).join('');
    $$('[data-rm]').forEach(b => b.onclick = () => { gallery.splice(+b.dataset.rm, 1); drawGal(); });
  };
  drawGal();
  $('#f_photo').onchange = async e => {
    const f = e.target.files[0]; if (!f) return;
    await busy(async () => { photo = await store.uploadImage(f); const pv = $('#pv'); pv.src = store.img(photo); pv.style.display = ''; });
  };
  $('#f_gal').onchange = async e => {
    const fs = [...e.target.files]; if (!fs.length) return;
    await busy(async () => { for (const f of fs) gallery.push(await store.uploadImage(f)); drawGal(); });
  };
  $('#cancel').onclick = () => { editing = null; drawMembers(); };
  $('#saveM').onclick = async () => {
    const name = $('#f_name').value.trim(); if (!name) return toast('اكتب الاسم');
    const rec = {
      id: m.id || 'm' + Date.now().toString(36), name, nameEn: $('#f_en').value.trim(), tier: $('#f_tier').value,
      order: +$('#f_order').value || 50, roles: $('#f_roles').value.split('\n').map(s => s.trim()).filter(Boolean),
      badge: $('#f_badge').value.trim(), photo, gallery, bio: $('#f_bio').value.trim(), motto: $('#f_motto').value.trim(), quote: $('#f_quote').value.trim()
    };
    const ok = await busy(() => store.commit(d => {
      const i = d.members.findIndex(x => x.id === rec.id);
      i >= 0 ? (d.members[i] = { ...d.members[i], ...rec }) : d.members.push(rec);
    }, (isNew ? 'عضو جديد: ' : 'تعديل: ') + name), isNew ? 'تمت إضافة ' + name : 'تم الحفظ');
    if (ok) { editing = null; drawMembers(); }
  };
}

// ── stories ──────────────────────────────────────────────
function drawStories() {
  const d = store.getData();
  if (editing?.type === 'story') return drawStoryForm(d.stories.find(s => s.id === editing.id));
  const byId = Object.fromEntries(d.members.map(m => [m.id, m]));
  $('#admMain').innerHTML = `
    <div class="adm__h">الوقفات</div>
    <p class="adm__p">كل وقفة تطلع كلوحة على "طريق الوقفات".</p>
    <button class="btn btn--gold" id="addS" style="margin-bottom:20px">＋ إضافة وقفة</button>
    <div class="adm__list">${d.stories.map((s, i) => `
      <div class="adm__item">
        ${s.photo ? `<img src="${esc(store.img(s.photo))}">` : `<span class="adm__ph">${esc((s.title || 'ع')[0])}</span>`}
        <div class="grow"><b>${esc(s.title)}</b><small>${esc(byId[s.memberId]?.name || '')} · ${esc(s.tag || '')}</small></div>
        <div class="adm__acts">
          <button data-up="${i}" ${i ? '' : 'disabled'}>↑</button>
          <button data-ed="${esc(s.id)}">تعديل</button><button class="del" data-del="${esc(s.id)}">حذف</button></div>
      </div>`).join('')}</div>`;
  $('#addS').onclick = () => { editing = { type: 'story', id: null }; drawStories(); };
  $$('[data-ed]').forEach(b => b.onclick = () => { editing = { type: 'story', id: b.dataset.ed }; drawStories(); });
  $$('[data-up]').forEach(b => b.onclick = async () => {
    const i = +b.dataset.up, id = d.stories[i].id;
    if (await busy(() => store.commit(dd => { const k = dd.stories.findIndex(s => s.id === id); if (k > 0) [dd.stories[k - 1], dd.stories[k]] = [dd.stories[k], dd.stories[k - 1]]; }, 'ترتيب الوقفات'))) drawStories();
  });
  $$('[data-del]').forEach(b => b.onclick = async () => {
    if (!confirm('حذف هذي الوقفة؟')) return;
    if (await busy(() => store.commit(dd => { dd.stories = dd.stories.filter(s => s.id !== b.dataset.del); }, 'حذف وقفة'), 'تم الحذف')) drawStories();
  });
}

function drawStoryForm(s) {
  const d = store.getData(), isNew = !s; s = s || {};
  let photo = s.photo || '';
  $('#admMain').innerHTML = `
    <div class="adm__h">${isNew ? 'وقفة جديدة' : 'تعديل الوقفة'}</div>
    <div class="adm__card">
      <div class="adm__row">
        <div class="fld"><label>صاحب الوقفة</label><select id="s_m">${sortMembers(d.members).map(m => `<option value="${esc(m.id)}" ${s.memberId === m.id ? 'selected' : ''}>${esc(m.name)}</option>`).join('')}</select></div>
        <div class="fld"><label>الوسم — مثل: فزعة، عطاء</label><input id="s_tag" value="${esc(s.tag || '')}"></div>
      </div>
      <div class="fld"><label>العنوان *</label><input id="s_t" value="${esc(s.title || '')}"></div>
      <div class="fld"><label>القصة</label><textarea id="s_x">${esc(s.text || '')}</textarea></div>
      <div class="fld"><label>صورة (اختياري)</label><div class="adm__photo">${photo ? `<img id="pv" src="${esc(store.img(photo))}">` : '<img id="pv" style="display:none">'}<input id="s_p" type="file" accept="image/*">
        ${photo ? '<button class="btn btn--ghost btn--sm" id="rmP">إزالة الصورة</button>' : ''}</div></div>
    </div>
    <button class="btn btn--gold" id="saveS">حفظ</button> <button class="btn btn--ghost" id="cancel">رجوع</button>`;
  $('#s_p').onchange = async e => { const f = e.target.files[0]; if (!f) return; await busy(async () => { photo = await store.uploadImage(f); const pv = $('#pv'); pv.src = store.img(photo); pv.style.display = ''; }); };
  $('#rmP') && ($('#rmP').onclick = () => { photo = ''; $('#pv').style.display = 'none'; });
  $('#cancel').onclick = () => { editing = null; drawStories(); };
  $('#saveS').onclick = async () => {
    const title = $('#s_t').value.trim(); if (!title) return toast('اكتب العنوان');
    const rec = { id: s.id || 's' + Date.now().toString(36), memberId: $('#s_m').value, tag: $('#s_tag').value.trim(), title, text: $('#s_x').value.trim(), photo };
    const ok = await busy(() => store.commit(dd => { const i = dd.stories.findIndex(x => x.id === rec.id); i >= 0 ? (dd.stories[i] = rec) : dd.stories.unshift(rec); }, 'وقفة: ' + title), 'تم الحفظ');
    if (ok) { editing = null; drawStories(); }
  };
}

// ── shots ────────────────────────────────────────────────
function drawShots() {
  const d = store.getData();
  $('#admMain').innerHTML = `
    <div class="adm__h">لقطات طلق</div>
    <p class="adm__p">الصور الخفيفة والضحك 😄</p>
    <div class="adm__card"><h4>لقطة جديدة</h4>
      <div class="fld"><label>الصورة</label><input id="sh_p" type="file" accept="image/*"></div>
      <div class="fld"><label>التعليق</label><input id="sh_c" placeholder="تعليق يضحّك"></div>
      <button class="btn btn--gold btn--sm" id="addSh">إضافة</button>
    </div>
    <div class="adm__list">${d.shots.map(s => `
      <div class="adm__item"><img src="${esc(store.img(s.photo))}"><div class="grow"><b>${esc(s.caption)}</b></div>
      <div class="adm__acts"><button class="del" data-del="${esc(s.id)}">حذف</button></div></div>`).join('')}</div>`;
  $('#addSh').onclick = async () => {
    const f = $('#sh_p').files[0]; if (!f) return toast('اختر صورة');
    const caption = $('#sh_c').value.trim();
    if (await busy(async () => { const p = await store.uploadImage(f); await store.commit(dd => { dd.shots.unshift({ id: 'sh' + Date.now().toString(36), photo: p, caption }); }, 'لقطة جديدة'); }, 'تمت الإضافة')) drawShots();
  };
  $$('[data-del]').forEach(b => b.onclick = async () => {
    if (!confirm('حذف اللقطة؟')) return;
    if (await busy(() => store.commit(dd => { dd.shots = dd.shots.filter(s => s.id !== b.dataset.del); }, 'حذف لقطة'), 'تم الحذف')) drawShots();
  });
}

// ── settings ─────────────────────────────────────────────
function drawSettings() {
  $('#admMain').innerHTML = `
    <div class="adm__h">الربط</div>
    ${store.LIVE ? `
      <div class="adm__card"><h4>متصل ✓</h4><p class="adm__p">المستودع: <b class="ltr">${esc(CONFIG.owner)}/${esc(CONFIG.repo)}</b><br>كل تعديل ينحفظ في GitHub ويظهر عند الكل خلال دقيقة تقريباً.</p>
      <button class="btn btn--ghost btn--sm" id="logout">تسجيل خروج من هذا الجهاز</button></div>`
    : `<div class="adm__card"><h4>وضع التجربة</h4><p class="adm__p">التعديلات حالياً محفوظة على هذا المتصفح فقط. بعد رفع الموقع على GitHub وتعبئة ملف <b>js/config.js</b> تصير التعديلات للكل.</p>
      <button class="btn btn--ghost btn--sm" id="reset">مسح تعديلات التجربة</button>
      <button class="btn btn--ghost btn--sm" id="logout">خروج</button></div>`}`;
  $('#logout').onclick = () => { store.setToken(''); localStorage.removeItem(ADMIN_NAME_KEY); close(); toast('تم تسجيل الخروج'); };
  $('#reset') && ($('#reset').onclick = () => { if (confirm('مسح كل تعديلات التجربة والرجوع للأصل؟')) { store.resetDemo(); location.reload(); } });
}
