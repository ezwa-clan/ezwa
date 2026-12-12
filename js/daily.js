// تحدي اليوم: سؤال جديد كل يوم، بوقت محدود، والنتائج تنحفظ في Firebase (أو على الجهاز في وضع التجربة)
import CONFIG from './config.js?v=202612130014';
import { getData, withProof } from './store.js?v=202612130014';
import { $, $$, esc, toast, me, meMember, memberKey } from './app.js?v=202612130014';

// ── الأيام (بتوقيت السعودية) ─────────────────────────────
const TZ = 'Asia/Riyadh';
export const dayOf = (d = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(d); // YYYY-MM-DD
const dayNum = k => Math.round(Date.parse(k + 'T00:00:00Z') / 864e5);
export const addDays = (k, n) => new Date((dayNum(k) + n) * 864e5).toISOString().slice(0, 10);
export const fmtDay = k => new Intl.DateTimeFormat('ar-SA', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(k + 'T00:00:00Z'));
const msToMidnight = () => {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).formatToParts(new Date()).map(x => [x.type, +x.value]));
  return ((23 - p.hour) * 3600 + (59 - p.minute) * 60 + (60 - p.second)) * 1000;
};

// سؤال يوم معيّن: الأسئلة تمشي بالترتيب من تاريخ البداية، وإذا خلصت ترجع من الأول
export function questionFor(k, d = getData()) {
  const qs = d.daily?.questions || []; if (!qs.length) return null;
  const i = ((dayNum(k) - dayNum(d.daily.start || k)) % qs.length + qs.length) % qs.length;
  return qs[i];
}
export const seconds = (d = getData()) => d.daily?.seconds || 15;

// ── التخزين ───────────────────────────────────────────────
const FB = CONFIG.firebase || {};
export const ONLINE = !!(FB.projectId && FB.apiKey);
const COL = 'daily_results';
const BASE = () => `https://firestore.googleapis.com/v1/projects/${FB.projectId}/databases/(default)/documents`;
const LOCAL = 'talq_daily_results';
const localAll = () => { try { return JSON.parse(localStorage.getItem(LOCAL) || '[]'); } catch { return []; } };

const toFields = r => ({
  day: { stringValue: r.day }, member: { stringValue: r.member }, name: { stringValue: r.name }, qid: { stringValue: r.qid },
  choice: { integerValue: String(r.choice) }, correct: { booleanValue: r.correct }, ms: { integerValue: String(r.ms) }, at: { timestampValue: r.at }
});
const fromDoc = doc => {
  const f = doc.fields || {}, v = x => x && (x.stringValue ?? x.booleanValue ?? (x.integerValue != null ? +x.integerValue : x.timestampValue));
  return { day: v(f.day), member: v(f.member), name: v(f.name), qid: v(f.qid), choice: v(f.choice), correct: !!v(f.correct), ms: v(f.ms), at: v(f.at) };
};

// يرجّع: 'ok' | 'exists'
export async function submit(r) {
  if (!ONLINE) {
    const all = localAll();
    if (all.some(x => x.day === r.day && x.member === r.member)) return 'exists';
    all.push(r); localStorage.setItem(LOCAL, JSON.stringify(all)); return 'ok';
  }
  const id = r.day + '_' + r.member;
  const ex = await fetch(`${BASE()}/${COL}/${encodeURIComponent(id)}?key=${FB.apiKey}`);
  if (ex.ok) return 'exists';
  // الحفظ يحتاج إثبات العضو، فما أحد يقدر يزوّر نتيجة باسم غيره
  await withProof(memberKey(), (F, db, b, op) => b.set(F.doc(db, COL, id), {
    day: r.day, member: r.member, name: r.name, qid: r.qid, choice: r.choice, correct: r.correct, ms: Math.round(r.ms), at: new Date(r.at), op
  }));
  return 'ok';
}

// كل النتائج، أو نتائج يوم واحد
export async function results(day) {
  if (!ONLINE) return localAll().filter(r => !day || r.day === day);
  if (day) {
    const res = await fetch(`${BASE()}:runQuery?key=${FB.apiKey}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ structuredQuery: { from: [{ collectionId: COL }], where: { fieldFilter: { field: { fieldPath: 'day' }, op: 'EQUAL', value: { stringValue: day } } } } })
    });
    if (!res.ok) throw new Error('ما قدرنا نجيب النتائج (' + res.status + ')');
    return (await res.json()).filter(x => x.document).map(x => fromDoc(x.document));
  }
  let out = [], token = '';
  do {
    const res = await fetch(`${BASE()}/${COL}?pageSize=300&key=${FB.apiKey}${token ? '&pageToken=' + token : ''}`);
    if (!res.ok) throw new Error('ما قدرنا نجيب النتائج (' + res.status + ')');
    const j = await res.json(); out = out.concat((j.documents || []).map(fromDoc)); token = j.nextPageToken || '';
  } while (token);
  return out;
}

export const rankDay = rs => [...rs].sort((a, b) => (b.correct - a.correct) || (a.ms - b.ms));
export const secs = ms => (ms / 1000).toFixed(1);

// ── واجهة الأعضاء ─────────────────────────────────────────
const startKey = k => 'talq_daily_start_' + k;
const doneKey = k => 'talq_daily_done_' + k;
let timer = null, cd = null;

export function initDaily() {
  const box = $('#dailyBody'); if (!box) return;
  clearInterval(timer); clearInterval(cd);
  const k = dayOf(), q = questionFor(k);
  $('#dailyDate').textContent = fmtDay(k);
  if (!q) { box.innerHTML = `<p class="muted">ما فيه أسئلة للحين.</p>`; return; }

  const who = me(), m = meMember(), done = JSON.parse(localStorage.getItem(doneKey(k)) || 'null');
  if (done) return showDone(done, q);
  const started = +localStorage.getItem(startKey(k)) || 0;
  if (started) return play(q, started); // رجع بعد ما بدأ: الوقت ما يوقف

  box.innerHTML = `
    <div class="daily__intro">
      <div class="daily__big">⏱️ ${seconds()} ثانية</div>
      <p class="muted">سؤال واحد بس. أول ما تضغط ابدأ يمشي الوقت، وما تقدر تعيد.</p>
      ${m ? '' : `<p class="daily__warn">${who === 'guest' ? 'أنت داخل كضيف، فنتيجتك ما تنحسب في الترتيب.' : 'اختر اسمك أول عشان تنحسب نتيجتك.'}</p>`}
      <button class="btn btn--primary" id="dailyGo">ابدأ التحدي</button>
      ${nextIn()}
    </div>`;
  $('#dailyGo').onclick = () => { const t = Date.now(); localStorage.setItem(startKey(k), t); play(q, t); };
  tickNext();
}

function nextIn() { return `<div class="daily__next">السؤال الجاي بعد <b id="dailyNext">—</b></div>`; }
function tickNext() {
  const el = () => $('#dailyNext');
  const f = () => { const s = Math.floor(msToMidnight() / 1000); if (!el()) return clearInterval(cd); el().textContent = `${String(Math.floor(s / 3600)).padStart(2, '0')}:${String(Math.floor(s / 60) % 60).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; if (s <= 0) initDaily(); };
  clearInterval(cd); f(); cd = setInterval(f, 1000);
}

function play(q, started) {
  const box = $('#dailyBody'), limit = seconds() * 1000, k = dayOf();
  box.innerHTML = `
    <div class="daily__timer"><i id="dailyBar"></i><b id="dailySec"></b></div>
    <div class="quiz__q">${esc(q.q)}</div>
    <div class="quiz__opts">${q.options.map((o, i) => `<button class="quiz__opt" data-i="${i}">${esc(o)}</button>`).join('')}</div>`;
  let over = false;
  const finish = async choice => {
    if (over) return; over = true; clearInterval(timer);
    const ms = Math.min(Date.now() - started, limit), correct = choice === q.answer;
    $$('.quiz__opt', box).forEach((b, i) => { b.disabled = true; if (i === q.answer) b.classList.add('is-right'); else if (i === choice) b.classList.add('is-wrong'); });
    navigator.vibrate?.(correct ? 30 : [40, 60, 40]);
    const m = meMember();
    const rec = { day: k, member: m ? m.id : (me() || 'guest'), name: m ? m.name : 'ضيف', qid: q.id, choice, correct, ms, at: new Date().toISOString() };
    let saved = !!m;
    if (m) {
      try { if ((await submit(rec)) === 'exists') toast('سبق وجاوبت اليوم'); }
      catch (e) { saved = false; toast('⚠️ ' + e.message); }
    }
    localStorage.setItem(doneKey(k), JSON.stringify({ ...rec, saved })); localStorage.removeItem(startKey(k));
    setTimeout(() => showDone({ ...rec, saved }, q), 1100);
  };
  $$('.quiz__opt', box).forEach(b => b.onclick = () => finish(+b.dataset.i));
  const tick = () => {
    const left = Math.max(0, limit - (Date.now() - started));
    $('#dailyBar').style.transform = `scaleX(${left / limit})`;
    $('#dailySec').textContent = Math.ceil(left / 1000);
    $('.daily__timer').classList.toggle('is-low', left < 5000);
    if (!left) { toast('⏰ خلص الوقت'); finish(-1); }
  };
  tick(); timer = setInterval(tick, 100);
}

async function showDone(r, q) {
  const box = $('#dailyBody');
  box.innerHTML = `
    <div class="daily__res ${r.correct ? 'ok' : 'no'}">
      <div class="daily__big">${r.correct ? '✓ إجابة صحيحة' : r.choice === -1 ? '⏰ خلص الوقت' : '✗ إجابة غلط'}</div>
      <div class="muted">${r.correct ? `جاوبت في <b>${secs(r.ms)}</b> ثانية` : `الصح: <b>${esc(q.options[q.answer])}</b>`}</div>
      ${r.saved === false && r.member !== 'guest' && meMember() ? '<div class="daily__warn">ما انحفظت نتيجتك، تأكد من النت.</div>' : ''}
    </div>
    <div class="daily__board"><div class="daily__bh">ترتيب اليوم</div><div id="dailyBoard" class="muted">…</div></div>
    ${nextIn()}`;
  tickNext();
  try {
    const rs = rankDay(await results(r.day));
    $('#dailyBoard').innerHTML = rs.length ? rs.slice(0, 10).map((x, i) => `
      <div class="daily__row ${x.member === r.member ? 'me' : ''}"><span class="n">${i + 1}</span><span class="grow">${esc(x.name)}</span>
      <span class="${x.correct ? 'g' : 'r'}">${x.correct ? '✓' : '✗'}</span><span class="t">${secs(x.ms)} ث</span></div>`).join('') : 'كن أول واحد 👀';
  } catch { $('#dailyBoard').textContent = 'ما قدرنا نجيب الترتيب الحين.'; }
}
