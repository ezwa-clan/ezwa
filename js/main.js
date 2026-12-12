import * as store from './store.js?v=202612130014';
import * as A from './app.js?v=202612130014';
import { openAdmin } from './admin.js?v=202612130014';
import CONFIG from './config.js?v=202612130014';
import { initDaily, dayOf } from './daily.js?v=202612130014';

const { $, $$ } = A;

// حماية من تضمين الموقع داخل مواقع ثانية
if (window.top !== window.self) { try { window.top.location = window.self.location; } catch (e) { document.documentElement.innerHTML = ''; } }
// رابط دعوة من الإدارة: ?i=CODE
{ const u = new URL(location.href), i = u.searchParams.get('i');
  if (i && /^[0-9a-f]{24}$/.test(i)) { localStorage.setItem('talq_inv', i); u.searchParams.delete('i'); history.replaceState(null, '', u.pathname + u.search + (u.hash || '#majlis')); } }

(async () => {
  const data = await store.load();
  A.renderAll(); A.updateMe();
  A.initCheckin(); A.initQuiz(); A.initNotifyBtn(); initDaily();
  document.addEventListener('me-changed', initDaily);
  A.checkMeeting(data);
  bindUI();

  // 3D emblem — loaded after the page is ready, never blocks it
  import('./scene.js?v=202612130014').then(m => m.initEmblem($('#emblem3d'))).catch(() => {
    $('#emblem3d').hidden = true; $('.hero__fallback').hidden = false;
  });

  let key = keyOf(data), dailyKey = JSON.stringify(data.daily);
  store.onChange(d => {
    const k = keyOf(d);
    if (k !== key) { const dk = JSON.stringify(d.daily); key = k; A.renderAll(); if (dk !== dailyKey) { dailyKey = dk; if (!localStorage.getItem('talq_daily_start_' + dayOf())) initDaily(); } }
    A.checkMeeting(d);
  });
  setInterval(store.refresh, 120000);
  let imgT = 0; document.addEventListener('talq-img', () => { clearTimeout(imgT); imgT = setTimeout(() => A.renderAll(), 100); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) store.refresh(); });

  setTimeout(() => A.askWho(), 1200);
  if (location.hash === '#admin') openAdmin();
  if (location.hash === '#majlis') setTimeout(openMajlis, 1400);
})();

const openMajlis = () => import('./majlis.js?v=202612130014').then(m => m.openMajlis()).catch(e => { console.error(e); A.toast('⚠️ ما قدرنا نفتح صالة المجلس'); });
const keyOf = d => JSON.stringify({ ...d, meeting: 0, nextMeeting: 0 });

function bindUI() {
  const nav = $('#nav');
  $('#burger').onclick = () => nav.classList.toggle('is-open');
  $$('#navLinks a').forEach(a => a.addEventListener('click', () => nav.classList.remove('is-open')));
  $('#mePill').onclick = () => A.askWho(true);
  $('#adminLink').onclick = openAdmin;
  addEventListener('hashchange', () => { if (location.hash === '#admin') openAdmin(); });
  $('#alarmOk').onclick = () => { $('#alarm').hidden = true; A.toast('حيّاك ✋'); };
  $('#alarmEnter').onclick = () => { $('#alarm').hidden = true; openMajlis(); };
  document.addEventListener('open-majlis', openMajlis);
  addEventListener('hashchange', () => { if (location.hash === '#majlis') openMajlis(); });

  // stands rail arrows (RTL: next = scroll left)
  $$('[data-scroll]').forEach(b => b.onclick = () => {
    const r = $('#standsTrack'); r.scrollBy({ left: -(+b.dataset.scroll) * Math.min(400, r.clientWidth * .8), behavior: 'smooth' });
  });

  document.addEventListener('click', e => {
    const close = e.target.closest('[data-close]');
    if (close) { close.closest('.modal').hidden = true; return; }
    const pr = e.target.closest('[data-profile]'); if (pr) return A.openProfile(pr.dataset.profile);
    const sh = e.target.closest('.shot'); if (sh) return A.openLight(sh.dataset.light, sh.dataset.cap);
  });
  addEventListener('keydown', e => { if (e.key === 'Escape') $$('.modal').forEach(m => { if (m.id !== 'whoami') m.hidden = true; }); });

  // spotlight on cards (one listener)
  document.addEventListener('pointermove', e => {
    const c = e.target.closest?.('.spot'); if (!c) return;
    const r = c.getBoundingClientRect();
    c.style.setProperty('--x', (e.clientX - r.left) + 'px'); c.style.setProperty('--y', (e.clientY - r.top) + 'px');
  }, { passive: true });

  // active nav link
  const links = $$('#navLinks a');
  const secIO = new IntersectionObserver(es => es.forEach(e => {
    if (e.isIntersecting) links.forEach(a => a.classList.toggle('is-active', a.getAttribute('href') === '#' + e.target.id));
  }), { rootMargin: '-45% 0px -50% 0px' });
  $$('main section[id]').forEach(s => secIO.observe(s));
}
