// لوحة الإدارة — فهد وفيصل فقط
import CONFIG from './config.js';
import * as store from './store.js';
import { $, $$, esc, toast, TIER, sortMembers } from './app.js';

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

async function busy(fn, okMsg) {
  const b = document.createElement('div'); b.className = 'adm__busy'; b.innerHTML = '<span>جاري الحفظ…</span>';
  document.body.appendChild(b);
  try { await fn(); if (okMsg) toast(okMsg + (store.LIVE ? ' — يظهر عند الكل خلال دقيقة تقريباً' : '')); return true; }
  catch (e) { console.error(e); toast('⚠️ ' + (e.message || 'صار خطأ')); return false; }
  finally { b.remove(); }
}

// ── shell ────────────────────────────────────────────────
function draw() {
  const authed = store.LIVE ? !!store.getToken() && !!adminName() : !!adminName();
  if (!authed) return drawLogin();
  const tabs = [['meet', '🔴', 'الاجتماع'], ['members', '👥', 'الأعضاء'], ['stories', '🛣️', 'الوقفات'], ['shots', '📸', 'اللقطات'], ['settings', '⚙️', 'الربط']];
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
  ({ meet: drawMeet, members: drawMembers, stories: drawStories, shots: drawShots, settings: drawSettings })[tab]();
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
      <button class="btn btn--gold" id="go">دخول</button>
      <p class="adm__p" style="margin-top:16px;font-size:13px">المفتاح ينحفظ في متصفحك فقط وما ينرسل لأي مكان غير GitHub.</p>
    </div></section></div>`;
  $('[data-x]', root()).onclick = close;
  $('#go').onclick = async () => {
    const name = $('#an').value;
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
function drawMeet() {
  const d = store.getData(), m = d.meeting || {}, nx = d.nextMeeting || {};
  const localDT = nx.at ? new Date(new Date(nx.at).getTime() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16) : '';
  $('#admMain').innerHTML = `
    <div class="adm__h">الاجتماع</div>
    <p class="adm__p">لما تعقد اجتماع، يطلع عند كل الأعضاء تنبيه بشاشة كاملة وصوت، وإشعار للي فعّلوا التنبيهات.</p>
    ${m.active ? `
      <div class="adm__live"><i></i><div class="grow"><b style="font-family:var(--f-kufi);font-size:18px">المجلس منعقد الآن</b><br><small style="color:var(--muted)">${esc(m.title || '')} · دعا له ${esc(m.by || '')}</small></div>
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
    if (await busy(() => store.commit(d => { d.meeting = { active: true, id: 'm' + Date.now().toString(36), title, note, by, startedAt: new Date().toISOString() }; }, '🔴 اجتماع: ' + title), 'تم عقد المجلس')) drawMeet();
  });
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
    <div class="adm__h">لقطات العزوة</div>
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
