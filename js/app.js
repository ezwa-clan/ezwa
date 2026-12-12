// Page rendering + member features (no sound, no heavy libs)
import { img, getData } from './store.js?v=202612130014';

export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const TIER = { founder: 'مؤسس', board: 'عضو مجلس', member: 'عضو' };
const TIER_RANK = { founder: 0, board: 1, member: 2 };
export const sortMembers = ms => [...ms].sort((a, b) => (TIER_RANK[a.tier] ?? 9) - (TIER_RANK[b.tier] ?? 9) || (a.order ?? 99) - (b.order ?? 99));
const first = n => String(n || '').split(' ')[0];
const pad2 = n => String(n).padStart(2, '0');
const VALUE_ICONS = ['⚡', '🤝', '🛡️', '👑', '✦', '✦'];

export function toast(msg, ms = 3000) {
  const t = $('#toast'); t.textContent = msg; t.classList.add('is-on');
  clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove('is-on'), ms);
}

// ── identity ─────────────────────────────────────────────
// ── كلمة مرور الأعضاء ───────────────────────────────────
// ما نحفظ كلمة المرور نفسها، بس بصمتها (SHA-256)
const PASS_HASH = 'b86446c1b6877462ac478782f854020d5665abc80ce90b7eb608d8a9780d036e';
const AUTH_KEY = 'talq_auth';
export async function checkPass(pw) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('talq-salt-v1:' + pw));
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('') === PASS_HASH;
}
export const isAuthed = () => localStorage.getItem(AUTH_KEY) === PASS_HASH && !!localStorage.getItem('talq_mk');
export const markAuthed = () => localStorage.setItem(AUTH_KEY, PASS_HASH);
// مفتاح صالة المجلس: مشتق من كلمة المرور، يتحفظ وقت الدخول بس
export const roomKey = () => localStorage.getItem('talq_rk') || '';
const hex = async t => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)))].map(b => b.toString(16).padStart(2, '0')).join('');
// يحفظ مفتاح الصالة + "إثبات العضو" (Firebase يتأكد منه عند دخول المجلس وحفظ نتائج التحدي)
export async function saveRoomKey(pw) {
  localStorage.setItem('talq_rk', await hex('talq-room-v1:' + pw));
  localStorage.setItem('talq_mk', await hex('talq-admin-v1:' + pw));
}
export const memberKey = () => localStorage.getItem('talq_mk') || '';
export function logoutMember() { localStorage.removeItem(AUTH_KEY); localStorage.removeItem('ezwa_me'); localStorage.removeItem('talq_mk'); }

// الحسابات: فهد وفيصل وعمر فقط. أي عضو ثاني اسمه في القائمة بس، ويدخل كضيف.
export const LOGIN_IDS = ['fahad', 'faisal', 'omar'];
export const me = () => {
  const id = localStorage.getItem('ezwa_me') || '';
  if (id === 'guest') return id;
  return id && LOGIN_IDS.includes(id) && isAuthed() ? id : '';
};
export const meMember = () => getData().members.find(m => m.id === me());

export function askWho(force = false) {
  if (!force && me()) return;
  const box = $('#whoami');
  $('#whoGrid').innerHTML = sortMembers(getData().members).filter(m => LOGIN_IDS.includes(m.id)).map(m => `
    <button class="who__opt" data-id="${esc(m.id)}">
      ${m.photo ? `<img src="${esc(img(m.photo))}" alt="">` : `<span class="who__ph">${esc(first(m.name)[0])}</span>`}
      <span>${esc(first(m.name))}</span>
    </button>`).join('') + `<button class="who__opt" data-id="guest"><span class="who__ph">✦</span><span>ضيف</span></button>`;
  box.hidden = false;
  const grid = $('#whoGrid'), head = $('#whoHead'), html = grid.innerHTML;
  const choose = id => { localStorage.setItem('ezwa_me', id); box.hidden = true; updateMe(); renderAll(); document.dispatchEvent(new Event('me-changed')); };
  const bind = () => $$('.who__opt', box).forEach(b => b.onclick = () => {
    const id = b.dataset.id;
    if (id === 'guest') return choose('guest');
    if (isAuthed()) return choose(id);
    const m = getData().members.find(x => x.id === id);
    head.hidden = true;
    grid.innerHTML = `<div class="who__pass">
        ${m.photo ? `<img src="${esc(img(m.photo))}" alt="">` : `<span class="who__ph">${esc(first(m.name)[0])}</span>`}
        <b>${esc(m.name)}</b>
        <input type="password" id="whoPw" class="who__in" placeholder="كلمة المرور" autocomplete="current-password">
        <button class="btn btn--primary" id="whoGo">دخول</button>
        <button class="btn btn--ghost btn--sm" id="whoBack">رجوع</button>
      </div>`;
    const pw = $('#whoPw'); pw.focus();
    const go = async () => {
      if (await checkPass(pw.value)) { markAuthed(); await saveRoomKey(pw.value); toast(`حيّاك يا ${first(m.name)}`); choose(id); }
      else { pw.value = ''; pw.classList.remove('shake'); void pw.offsetWidth; pw.classList.add('shake'); toast('كلمة المرور غلط'); }
    };
    $('#whoGo').onclick = go;
    pw.onkeydown = e => { if (e.key === 'Enter') go(); };
    $('#whoBack').onclick = () => { head.hidden = false; grid.innerHTML = html; bind(); };
  });
  head.hidden = false;
  bind();
}

export function updateMe() {
  const m = meMember(), rank = localStorage.getItem('ezwa_rank');
  $('#mePill').textContent = m ? `${first(m.name)}${rank ? ' · ' + rank : ''}` : (me() === 'guest' ? 'ضيف' : 'مين أنت؟');
  $('#heroGreet').textContent = m ? `هلا والله يا ${first(m.name)}` : 'حِلف آل كنّاد و آل بوغبران';
}

// ── render ───────────────────────────────────────────────
export function renderAll() {
  const d = getData();
  $('#heroTag').textContent = d.clan.tagline;
  const founders = d.members.filter(m => m.tier === 'founder').length;
  $('#heroStats').innerHTML = [[founders, 'مؤسسين'], [d.members.length, 'عضو'], [d.stories.length, 'وقفة موثّقة']]
    .map(([n, l]) => `<div><b>${n}</b><span>${l}</span></div>`).join('');

  $('#chapters').innerHTML = d.history.map((c, i) => `
    <article class="card card--pad chapter reveal spot">
      <span class="chapter__num">${pad2(i + 1)}</span>
      <h3 class="chapter__title">${esc(c.title)}</h3>
      <p class="chapter__text">${esc(c.text)}</p>
    </article>`).join('');
  $('#values').innerHTML = d.values.map((v, i) => `
    <div class="value reveal"><div class="value__ic">${VALUE_ICONS[i] || '✦'}</div><div class="value__t">${esc(v.title)}</div><div class="value__x">${esc(v.text)}</div></div>`).join('');

  // founders: chairman in the middle
  const f = sortMembers(d.members.filter(m => m.tier === 'founder'));
  const arranged = f.length >= 3 ? [f[1], f[0], f[2], ...f.slice(3)] : f;
  $('#foundersRow').innerHTML = arranged.map(m => `
    <article class="card founder reveal ${m === f[0] ? 'is-chair' : ''}" data-profile="${esc(m.id)}">
      <div class="founder__media">
        ${m.photo ? `<img src="${esc(img(m.photo))}" alt="${esc(m.name)}" loading="lazy">` : ''}
        ${m.badge ? `<span class="founder__badge">${esc(m.badge)}</span>` : ''}
        ${me() === m.id ? '<span class="founder__you">أنت</span>' : ''}
      </div>
      <div class="founder__body">
        <div class="founder__name">${esc(m.name)}</div>
        <div class="founder__en">${esc(m.nameEn)}</div>
        <div class="roles">${(m.roles || []).map(r => `<span>${esc(r)}</span>`).join('')}</div>
        ${m.quote ? `<div class="founder__quote">«${esc(m.quote)}»<small>— ${esc(first(m.name))}</small></div>` : ''}
      </div>
    </article>`).join('');

  const byId = Object.fromEntries(d.members.map(m => [m.id, m]));
  $('#standsTrack').innerHTML = d.stories.map(s => {
    const m = byId[s.memberId];
    return `<article class="card story">
      ${s.photo ? `<div class="story__media"><img src="${esc(img(s.photo))}" alt="" loading="lazy"></div>`
        : `<div class="story__ph"><span>${esc((s.title || 'ع').trim()[0])}</span></div>`}
      <div class="story__body">
        <div class="story__meta"><span class="tag">${esc(s.tag || 'وقفة')}</span>
          ${m ? `<span class="who-mini">${m.photo ? `<img src="${esc(img(m.photo))}" alt="">` : ''}${esc(first(m.name))}</span>` : ''}</div>
        <h3 class="story__title">${esc(s.title)}</h3>
        <p class="story__text">${esc(s.text)}</p>
      </div>
    </article>`;
  }).join('');

  const ms = sortMembers(d.members);
  $('#memberCount').textContent = ms.length;
  $('#diwanGrid').innerHTML = ms.map(m => `
    <div class="card member reveal" data-profile="${esc(m.id)}">
      ${m.photo ? `<img src="${esc(img(m.photo))}" alt="" loading="lazy">` : `<span class="avatar-ph">${esc(first(m.name)[0] || 'ع')}</span>`}
      <div class="member__info"><div class="member__name">${esc(m.name)}</div><div class="member__role">${esc((m.roles || []).slice(1).join(' · ') || (m.roles || [])[0] || '')}</div></div>
      <span class="member__tier ${me() === m.id ? 'is-you' : ''}">${me() === m.id ? 'أنت' : (TIER[m.tier] || 'عضو')}</span>
    </div>`).join('');

  $('#shotsGrid').innerHTML = d.shots.map(s => `
    <figure class="shot reveal" data-light="${esc(img(s.photo))}" data-cap="${esc(s.caption)}">
      <img src="${esc(img(s.photo))}" alt="" loading="lazy"><figcaption>${esc(s.caption)}</figcaption>
    </figure>`).join('');
  $('#shots').hidden = !d.shots.length;

  $('#oath').textContent = d.clan.oath;
  $('#year').textContent = new Date().getFullYear();
  observeReveals();
}

// ── reveal on scroll ─────────────────────────────────────
const io = 'IntersectionObserver' in window
  ? new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }), { rootMargin: '0px 0px -8% 0px' })
  : null;
export function observeReveals() { $$('.reveal:not(.in)').forEach(el => io ? io.observe(el) : el.classList.add('in')); }

// ── profile / lightbox ───────────────────────────────────
export function openProfile(id) {
  const d = getData(), m = d.members.find(x => x.id === id); if (!m) return;
  const pics = [m.photo, ...(m.gallery || [])].filter(Boolean);
  const stories = d.stories.filter(s => s.memberId === id);
  $('#profileCard').innerHTML = `
    <button class="icon-btn modal__x" data-close aria-label="إغلاق">✕</button>
    <div class="profile__media">
      ${pics.length ? `<img id="pfImg" src="${esc(img(pics[0]))}" alt="">` : ''}
      ${pics.length > 1 ? `<div class="profile__thumbs">${pics.map((p, i) => `<button class="${i ? '' : 'on'}" data-pic="${esc(img(p))}"><img src="${esc(img(p))}" alt=""></button>`).join('')}</div>` : ''}
    </div>
    <div class="profile__body">
      <span class="label">${esc(m.badge || TIER[m.tier] || '')}</span>
      <h3 class="profile__name">${esc(m.name)}</h3>
      <div class="profile__en">${esc(m.nameEn || '')}</div>
      <div class="roles">${(m.roles || []).map(r => `<span>${esc(r)}</span>`).join('')}</div>
      <p class="profile__bio">${esc(m.bio || '')}</p>
      ${m.motto ? `<div class="profile__motto">${esc(m.motto)}</div>` : ''}
      ${m.quote ? `<div class="profile__quote">«${esc(m.quote)}»</div>` : ''}
      ${stories.length ? `<div class="profile__h">وقفاته</div><div class="profile__stories">${stories.map(s => `<div class="profile__story"><b>${esc(s.title)}</b><p>${esc(s.text)}</p></div>`).join('')}</div>` : ''}
    </div>`;
  $('#profile').hidden = false;
  $$('.profile__thumbs button').forEach(b => b.onclick = () => {
    $$('.profile__thumbs button').forEach(x => x.classList.remove('on')); b.classList.add('on');
    $('#pfImg').src = b.dataset.pic;
  });
}
export function openLight(src, cap) {
  $('#lightboxFig').innerHTML = `<img src="${esc(src)}" alt=""><figcaption>${esc(cap || '')}</figcaption>`;
  $('#lightbox').hidden = false;
}

// ── daily check-in ───────────────────────────────────────
const dayKey = d => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
const getDays = () => { try { return JSON.parse(localStorage.getItem('ezwa_seals') || '[]'); } catch { return []; } };
function streak(days) { const s = new Set(days); let n = 0; const d = new Date(); while (s.has(dayKey(d))) { n++; d.setDate(d.getDate() - 1); } return n; }
export function initCheckin() {
  const box = $('.checkin');
  const paint = () => {
    const days = getDays(), done = days.includes(dayKey(new Date())), st = streak(days);
    box.classList.toggle('is-done', done);
    $('#streakN').textContent = st;
    $('#ringFg').style.strokeDashoffset = 327 - 327 * Math.min(st, 7) / 7;
    $('#sealInfo').innerHTML = done ? `✓ تم تسجيل حضورك اليوم<br><b>${days.length}</b> يوم حضور إجمالاً` : 'اضغط على الدائرة لتسجيل حضورك اليوم';
  };
  paint();
  $('#sealBtn').onclick = () => {
    const days = getDays(), k = dayKey(new Date());
    if (days.includes(k)) return toast('سجّلت اليوم 👌 ارجع بكرة');
    days.push(k); localStorage.setItem('ezwa_seals', JSON.stringify(days));
    paint(); const r = $('#sealBtn'); r.classList.remove('pop'); void r.offsetWidth; r.classList.add('pop');
    navigator.vibrate?.(20);
    const m = meMember(); toast(m ? `تم يا ${first(m.name)} ✓` : 'تم تسجيل حضورك ✓');
  };
}

// ── quiz ─────────────────────────────────────────────────
const RANKS = [[1, 'ركن من أركان طلق', 'تعرف طلق كأنك مؤسسه.'], [.7, 'سند', 'يعتمد عليك. ناقصك تفاصيل بسيطة.'], [.4, 'نشمي', 'فيك الخير، بس اقرأ الحكاية مرة ثانية 😄'], [0, 'ضيف عزيز', 'حيّاك… واضح إنك جديد.']];
export function initQuiz() {
  const body = $('#quizBody'); let i = 0, score = 0, lock = false;
  const qs = () => getData().quiz || [];
  const draw = () => {
    const Q = qs(); if (i >= Q.length) return result();
    const q = Q[i];
    body.innerHTML = `<div class="quiz__bar">${Q.map((_, k) => `<i class="${k < i ? 'on' : ''}"></i>`).join('')}</div>
      <div class="quiz__q">${esc(q.q)}</div>
      <div class="quiz__opts">${q.options.map((o, k) => `<button class="quiz__opt" data-k="${k}">${esc(o)}</button>`).join('')}</div>`;
    $$('.quiz__opt', body).forEach(b => b.onclick = () => {
      if (lock) return; lock = true;
      const ok = +b.dataset.k === q.answer;
      b.classList.add(ok ? 'is-right' : 'is-wrong');
      if (!ok) $$('.quiz__opt', body)[q.answer].classList.add('is-right');
      if (ok) score++;
      setTimeout(() => { i++; lock = false; draw(); }, 850);
    });
  };
  const result = () => {
    const Q = qs(), [, rank, desc] = RANKS.find(([r]) => (Q.length ? score / Q.length : 0) >= r);
    localStorage.setItem('ezwa_rank', rank); updateMe();
    body.innerHTML = `<div class="quiz__result"><div class="quiz__score">${score} / ${Q.length}</div><div class="quiz__rank">${rank}</div>
      <p class="quiz__desc">${desc}</p><button class="btn btn--ghost" id="quizAgain">أعد الاختبار</button></div>`;
    $('#quizAgain').onclick = () => { i = 0; score = 0; draw(); };
  };
  const rank = localStorage.getItem('ezwa_rank');
  body.innerHTML = `<div class="quiz__result">${rank ? `<div class="quiz__score">لقبك الحالي</div><div class="quiz__rank">${rank}</div>` : `<div class="quiz__rank">${qs().length} أسئلة</div><p class="quiz__desc">عن الحكاية والرجال والوقفات.</p>`}
    <button class="btn btn--primary" id="quizGo">${rank ? 'حسّن لقبك' : 'ابدأ'}</button></div>`;
  $('#quizGo').onclick = draw;
}

// ── meetings ─────────────────────────────────────────────
let cdT = null, flashT = null;
const fmtTime = iso => { try { return new Intl.DateTimeFormat('ar-SA', { hour: 'numeric', minute: '2-digit', weekday: 'long', day: 'numeric', month: 'long' }).format(new Date(iso)); } catch { return iso; } };

export function showAlarm(m) {
  const who = meMember();
  $('#alarmCall').textContent = who ? `يا ${first(who.name)}، المجلس ينتظرك` : 'يا أهل طلق';
  $('#alarmSub').textContent = m.title || '';
  $('#alarmNote').textContent = m.note || '';
  $('#alarmMeta').textContent = [m.by ? `دعا له: ${m.by}` : '', m.startedAt ? fmtTime(m.startedAt) : ''].filter(Boolean).join(' · ');
  $('#alarmOk').textContent = 'لاحقاً';
  $('#alarm').hidden = false;
  navigator.vibrate?.([200, 100, 200]);
}
function notify(m) {
  if (!('Notification' in window) || Notification.permission !== 'granted') return;
  try { const n = new Notification('طلق — انعقد المجلس 🔴', { body: m.title || 'اجتماع الآن', icon: 'assets/emblem.svg', tag: 'ezwa-' + m.id, requireInteraction: true }); n.onclick = () => { focus(); n.close(); }; } catch (e) {}
}
function flashTitle(on) {
  clearInterval(flashT); document.title = 'طلق | TALQ'; if (!on) return;
  let k = 0; flashT = setInterval(() => { document.title = (k++ % 2) ? '🔴 انعقد المجلس' : 'طلق | TALQ'; }, 1000);
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) flashTitle(false); });

const openRoom = () => document.dispatchEvent(new Event('open-majlis'));
export function checkMeeting(d) {
  const m = d.meeting || {}, nx = d.nextMeeting || {};
  const pill = $('#meetPill'), box = $('#meetBox'), banner = $('#liveBanner'), dot = $('#meetDot');
  clearInterval(cdT); pill.classList.remove('is-live', 'is-next');
  if (m.active) {
    pill.hidden = false; pill.classList.add('is-live'); pill.textContent = 'اجتماع الآن 🎙️'; pill.onclick = openRoom;
    banner.hidden = false; banner.textContent = `المجلس منعقد الآن — ${m.title || 'حيّاكم'}`; banner.onclick = openRoom;
    box.classList.add('is-live'); dot.className = 'dot dot--live'; $('#meetLabel').textContent = 'مباشر';
    $('#meetTitle').textContent = 'المجلس منعقد الآن'; $('#meetSub').textContent = m.title || 'حيّاكم';
    $('#reopenMeet').hidden = false; $('#reopenMeet').textContent = 'ادخل المجلس 🎙️'; $('#reopenMeet').onclick = openRoom;
    $('#countdown').hidden = true;
    if (localStorage.getItem('ezwa_seen_meeting') !== m.id) {
      localStorage.setItem('ezwa_seen_meeting', m.id);
      showAlarm(m); notify(m); if (document.hidden) flashTitle(true);
    }
    return;
  }
  banner.hidden = true; box.classList.remove('is-live'); dot.className = 'dot dot--idle'; $('#meetLabel').textContent = 'المجلس';
  $('#reopenMeet').hidden = true; $('#alarm').hidden = true;
  const at = nx.at ? new Date(nx.at) : null;
  if (at && at > new Date()) {
    $('#meetTitle').textContent = 'الاجتماع القادم';
    $('#meetSub').textContent = `${nx.title ? nx.title + ' — ' : ''}${fmtTime(nx.at)}`;
    const cd = $('#countdown'); cd.hidden = false; pill.hidden = false; pill.classList.add('is-next');
    pill.onclick = () => $('#meet').scrollIntoView();
    const tick = () => {
      let s = Math.max(0, (at - new Date()) / 1000 | 0);
      const D = s / 86400 | 0; s %= 86400; const H = s / 3600 | 0; s %= 3600; const M = s / 60 | 0; s %= 60;
      cd.innerHTML = [[D, 'يوم'], [H, 'ساعة'], [M, 'دقيقة'], [s, 'ثانية']].map(([v, l]) => `<div><b>${pad2(v)}</b><span>${l}</span></div>`).join('');
      pill.textContent = `الاجتماع بعد ${D ? D + 'ي ' : ''}${pad2(H)}:${pad2(M)}`;
    };
    tick(); cdT = setInterval(tick, 1000);
  } else {
    pill.hidden = true; $('#countdown').hidden = true;
    $('#meetTitle').textContent = 'لا يوجد اجتماع الآن';
    $('#meetSub').textContent = 'أول ما ينعقد المجلس بيوصلك تنبيه هنا.';
  }
}

export function initNotifyBtn() {
  const b = $('#notifyBtn');
  const paint = () => {
    if (!('Notification' in window)) { b.textContent = 'التنبيه يظهر داخل الموقع'; b.disabled = true; return; }
    if (Notification.permission === 'granted') { b.textContent = 'التنبيهات مفعّلة ✓'; b.disabled = true; }
    else if (Notification.permission === 'denied') { b.textContent = 'التنبيهات مقفلة من المتصفح'; b.disabled = true; }
  };
  paint();
  b.onclick = async () => {
    try { await Notification.requestPermission(); } catch (e) {}
    paint();
    if (Notification.permission === 'granted') toast('تم ✓ بيوصلك تنبيه أول ما ينعقد المجلس');
  };
}
