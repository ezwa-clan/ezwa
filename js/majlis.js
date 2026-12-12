// صالة المجلس: غرفة 3D وصوت مباشر بين الحضور.
// الصوت يروح من جهاز لجهاز مباشرة (WebRTC)، و Firebase بس يعرّف الأجهزة على بعض.
// رقم الغرفة مشتق من كلمة مرور الأعضاء، فاللي ما يعرفها ما يقدر يوصل للغرفة.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import * as A from './app.js?v=202612130014';
import * as store from './store.js?v=202612130014';
import { app as fbApp, sdk } from './fb.js?v=202612130014';

const { $, esc, toast } = A;
const ICE = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302', 'stun:stun2.l.google.com:19302'] }];
const STALE = 40000;
const first = n => String(n || '').split(' ')[0];
let S = null;

// ── entry ────────────────────────────────────────────────
export async function openMajlis() {
  if (S) return;
  let m = store.getData()?.meeting || {};
  if (!m.active) { await store.refresh(); m = store.getData()?.meeting || {}; }
  if (!m.active) return toast('ما فيه مجلس منعقد الحين');
  if (S) return;
  // الهوية: مؤسس (بكلمة المرور)، أو مدعو باسمه من الإدارة، أو ضيف بدون اسم. ما أحد يكتب اسمه.
  let me = whoAmI(), inv = null;
  const code = localStorage.getItem('talq_inv') || '';
  if (!me && code) { try { const v = await store.readInvite(code); if (v?.name) { inv = code; me = 'g~' + v.name; } } catch (e) {} }
  if (!me) me = 'x~' + Math.random().toString(36).slice(2, 8).padEnd(6, '0');

  const el = document.createElement('div');
  el.className = 'mj'; el.id = 'majlis';
  el.innerHTML = `
    <canvas class="mj__cv"></canvas>
    <div class="mj__top">
      <div class="mj__ttl"><span class="label label--red"><span class="dot dot--live"></span> مباشر</span>
        <b>المجلس</b><small>${esc(m.title || '')}</small></div>
      <span class="mj__time" id="mjTime">00:00</span>
    </div>
    <div class="mj__net" id="mjNet" hidden></div>
    <div class="mj__bar" hidden id="mjBar">
      <button class="mj__btn" id="mjMic" aria-label="المايك"></button>
      <span class="mj__count" id="mjCount"></span>
      <button class="mj__btn mj__btn--red" id="mjLeave">مغادرة</button>
    </div>
    <div class="mj__gate" id="mjGate"><div class="mj__gcard">
      <img src="assets/emblem.svg" alt="" width="64" height="64">
      <h2>صالة المجلس</h2>
      <p>${esc(m.title || 'المجلس منعقد')}${m.by ? ` · دعا له ${esc(m.by)}` : ''}</p>
      <div class="mj__wait" id="mjWait">جاري الدخول…</div>
      <button class="btn btn--primary btn--lg" id="mjEnter" hidden>ادخل المجلس 🎙️</button>
      <small>بيطلب منك المتصفح إذن المايك عشان يسمعونك.</small>
      <button class="btn btn--ghost btn--sm" id="mjBack">رجوع</button>
    </div></div>`;
  document.body.appendChild(el);
  document.documentElement.style.overflow = 'hidden';

  S = { el, me, inv, meetingId: m.id, startedAt: m.startedAt, muted: false, members: new Map(), peers: new Map(), pcs: new Map(), off: [], timers: [] };
  S.view = buildScene(el.querySelector('.mj__cv'));
  seatMembers();
  S.timers.push(setInterval(tickTime, 1000)); tickTime();

  $('#mjBack').onclick = () => leave(true);
  $('#mjEnter').onclick = enter;
  if (location.hash !== '#majlis') history.replaceState(null, '', '#majlis');
  enter();
}

// مين أنا: العضو المسجّل، أو الأدمن الداخل في لوحة الإدارة
function whoAmI() {
  const id = A.me();
  if (A.LOGIN_IDS.includes(id)) return id;
  if (!A.isAuthed() || !A.memberKey()) return '';
  const an = localStorage.getItem('ezwa_admin_name') || '';
  const m = an && store.getData().members.find(x => x.name === an && A.LOGIN_IDS.includes(x.id));
  return m ? m.id : '';
}

async function enter() {
  const btn = $('#mjEnter');
  btn.hidden = true; $('#mjWait').hidden = false;
  S.ctx = new (window.AudioContext || window.webkitAudioContext)();
  try { await S.ctx.resume(); } catch (e) {}
  try {
    S.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
    meter(S.me, S.stream);
  } catch (e) {
    S.stream = null; S.muted = true;
    toast('ما وصلنا للمايك، بتدخل تسمع بس. فعّل إذن المايك من إعدادات المتصفح', 7000);
  }
  try { await connect(); }
  catch (e) {
    console.error(e);
    if (S.me.startsWith('g~') && /صلاحية|permission/i.test(e.message || e.code || '')) { localStorage.removeItem('talq_inv'); toast('⚠️ الدعوة انتهت. بتدخل كضيف', 6000); S.me = 'x~' + Math.random().toString(36).slice(2, 8).padEnd(6, '0'); S.inv = null; try { await connect(); } catch (e2) { toast('⚠️ ما قدرنا ندخل المجلس، تأكد من النت'); return leave(true); } }
    else { toast('⚠️ ما قدرنا ندخل المجلس، تأكد من النت وحاول مرة ثانية'); $('#mjWait').hidden = true; $('#mjEnter').hidden = false; $('#mjEnter').textContent = 'حاول مرة ثانية'; return; }
  }
  S.joined = true; refreshPresence();
  $('#mjGate').hidden = true; $('#mjBar').hidden = false;
  $('#mjMic').onclick = toggleMic; $('#mjLeave').onclick = () => leave(true);
  drawBar(); setPresent(S.me, true);
  toast('حيّاك في المجلس');
}

// ── network (WebRTC mesh, Firestore signaling) ───────────
async function connect() {
  const [fa, F] = await Promise.all([fbApp(), sdk('firestore')]);
  const db = F.getFirestore(fa);
  const room = (await sha('talq-room-open-v1:' + S.meetingId)).slice(0, 32) + '_' + S.meetingId;
  const pid = (S.me.includes('~') ? 'g' : S.me) + '-' + Math.random().toString(36).slice(2, 9);
  const peersCol = F.collection(db, 'rooms', room, 'peers'), sigCol = F.collection(db, 'rooms', room, 'signals');
  const myDoc = F.doc(peersCol, pid);
  Object.assign(S, { F, pid, myDoc, sigCol });
  await join();
  S.timers.push(setInterval(beat, 10000));
  S.timers.push(setInterval(sweep, 8000));
  S.unload = () => { try { F.deleteDoc(myDoc); } catch (e) {} };
  addEventListener('pagehide', S.unload);

  S.off.push(F.onSnapshot(peersCol, snap => {
    snap.docChanges().forEach(ch => {
      const id = ch.doc.id; if (id === pid) return;
      if (ch.type === 'removed') return dropPeer(id);
      const v = ch.doc.data();
      if (Date.now() - (v.at || 0) > STALE) return;
      S.peers.set(id, v);
      if (!S.pcs.has(id) && pid < id) call(id);
    });
    refreshPresence();
  }));
  S.off.push(F.onSnapshot(F.query(sigCol, F.where('to', '==', pid)), snap => {
    snap.docChanges().forEach(ch => {
      if (ch.type !== 'added') return;
      const s = ch.doc.data();
      F.deleteDoc(ch.doc.ref).catch(() => {});
      onSignal(s).catch(e => console.warn('signal', e));
    });
  }));
}

// تسجيل الحضور: Firebase يتأكد إن الاسم جاي من مؤسس أو من دعوة الإدارة، والباقي ضيوف بدون أسماء
async function join() {
  const base = { member: S.me, at: Date.now(), muted: S.muted };
  if (A.LOGIN_IDS.includes(S.me)) return store.withProof(A.memberKey(), (F, db, b, op) => b.set(S.myDoc, { ...base, op }));
  if (S.inv) return S.F.setDoc(S.myDoc, { ...base, inv: S.inv });
  return S.F.setDoc(S.myDoc, base);
}
function beat() {
  if (!S?.myDoc) return;
  S.F.updateDoc(S.myDoc, { at: Date.now(), muted: S.muted }).catch(() => join().catch(() => {}));
}

const send = (to, type, data) => S.F.addDoc(S.sigCol, { from: S.pid, to, type, data: JSON.stringify(data), at: Date.now() }).catch(() => {});
const memberOf = id => S.peers.get(id)?.member || id.split('-')[0];

function makePC(id) {
  const pc = new RTCPeerConnection({ iceServers: ICE });
  const P = { pc, pending: [], member: memberOf(id) };
  S.pcs.set(id, P);
  if (S.stream) S.stream.getTracks().forEach(t => pc.addTrack(t, S.stream));
  else pc.addTransceiver('audio', { direction: 'recvonly' });
  pc.onicecandidate = e => { if (e.candidate) send(id, 'ice', e.candidate.toJSON()); };
  pc.ontrack = e => {
    const ms = e.streams[0] || new MediaStream([e.track]);
    if (!P.audio) { P.audio = new Audio(); P.audio.autoplay = true; P.audio.setAttribute('playsinline', ''); S.el.appendChild(P.audio); }
    P.audio.srcObject = ms; P.audio.play().catch(() => {});
    meter(P.member, ms);
  };
  pc.onconnectionstatechange = () => {
    const st = pc.connectionState;
    if (st === 'failed') { netMsg(`ما قدرنا نوصل صوت ${first(nameOf(P.member))}. غالباً شبكة الجوال تمنع الاتصال المباشر، جرّبوا الواي فاي`); }
    if (st === 'connected') netMsg('');
    refreshPresence();
  };
  return P;
}

async function call(id) {
  const P = makePC(id);
  const offer = await P.pc.createOffer();
  await P.pc.setLocalDescription(offer);
  send(id, 'offer', P.pc.localDescription);
}

async function onSignal(s) {
  const id = s.from, data = JSON.parse(s.data || 'null');
  if (s.type === 'offer') {
    if (S.pcs.has(id)) closePC(id);
    const P = makePC(id);
    await P.pc.setRemoteDescription(data);
    for (const c of P.pending.splice(0)) await P.pc.addIceCandidate(c).catch(() => {});
    const ans = await P.pc.createAnswer();
    await P.pc.setLocalDescription(ans);
    send(id, 'answer', P.pc.localDescription);
  } else if (s.type === 'answer') {
    const P = S.pcs.get(id); if (!P) return;
    await P.pc.setRemoteDescription(data);
    for (const c of P.pending.splice(0)) await P.pc.addIceCandidate(c).catch(() => {});
  } else if (s.type === 'ice') {
    const P = S.pcs.get(id); if (!P) return;
    if (P.pc.remoteDescription) await P.pc.addIceCandidate(data).catch(() => {});
    else P.pending.push(data);
  }
}

function closePC(id) {
  const P = S.pcs.get(id); if (!P) return;
  try { P.pc.close(); } catch (e) {}
  if (P.audio) { P.audio.srcObject = null; P.audio.remove(); }
  S.pcs.delete(id);
}
function dropPeer(id) { S.peers.delete(id); closePC(id); }
function sweep() {
  const now = Date.now();
  S.peers.forEach((v, id) => { if (now - (v.at || 0) > STALE) { dropPeer(id); S.F.deleteDoc(S.F.doc(S.myDoc.parent, id)).catch(() => {}); } });
  refreshPresence();
}

function toggleMic() {
  if (!S.stream) return toast('المايك مو مفعّل. فعّل الإذن من إعدادات المتصفح وادخل من جديد');
  S.muted = !S.muted;
  S.stream.getAudioTracks().forEach(t => t.enabled = !S.muted);
  beat();
  drawBar(); refreshPresence();
}

function drawBar() {
  const b = $('#mjMic'); if (!b) return;
  b.textContent = S.muted ? '🔇 المايك مقفل' : '🎙️ المايك شغّال';
  b.classList.toggle('is-off', S.muted);
}
function netMsg(t) { const n = $('#mjNet'); if (!n) return; n.hidden = !t; n.textContent = t; }

function refreshPresence() {
  if (!S) return;
  const here = new Map(S.joined ? [[S.me, { muted: S.muted }]] : []);
  S.peers.forEach(v => { if (v.member && (!here.has(v.member) || !v.muted)) here.set(v.member, { muted: !!v.muted }); });
  let moved = false;
  here.forEach((v, id) => { if (!S.members.has(id) && id.includes('~')) { addSeat(id, guestName(id), null); moved = true; } });
  S.members.forEach((M, id) => { if (M.guest && !here.has(id)) { removeSeat(id); moved = true; } });
  if (moved) layout();
  S.members.forEach((M, id) => setPresent(id, here.has(id), here.get(id)?.muted));
  const c = $('#mjCount'); if (c) c.textContent = `${here.size} في المجلس`;
}

export async function leave(manual) {
  if (!S) return;
  const s = S; S = null;
  s.timers.forEach(clearInterval); s.off.forEach(f => { try { f(); } catch (e) {} });
  s.pcs.forEach(P => { try { P.pc.close(); } catch (e) {} });
  if (s.unload) { s.unload(); removeEventListener('pagehide', s.unload); }
  s.stream?.getTracks().forEach(t => t.stop());
  try { s.ctx?.close(); } catch (e) {}
  s.view.dispose();
  s.el.remove();
  document.documentElement.style.overflow = '';
  if (location.hash === '#majlis') history.replaceState(null, '', location.pathname + location.search);
  if (!manual) toast('انتهى المجلس، شكراً لحضوركم');
}

// end the room when the admin ends the meeting
store.onChange(d => { if (S && (!d.meeting?.active || d.meeting.id !== S.meetingId)) leave(false); });

// ── audio levels → speaking rings ────────────────────────
function meter(member, stream) {
  if (!S?.ctx) return;
  try {
    const src = S.ctx.createMediaStreamSource(stream);
    const an = S.ctx.createAnalyser(); an.fftSize = 512; src.connect(an);
    const M = S.members.get(member); if (M) { M.an = an; M.buf = new Uint8Array(an.fftSize); }
  } catch (e) { console.warn(e); }
}
function level(M) {
  if (!M.an) return 0;
  M.an.getByteTimeDomainData(M.buf);
  let s = 0; for (let i = 0; i < M.buf.length; i++) { const v = (M.buf[i] - 128) / 128; s += v * v; }
  return Math.min(1, Math.sqrt(s / M.buf.length) * 6);
}

function tickTime() {
  const t = $('#mjTime'); if (!t || !S?.startedAt) return;
  let s = Math.max(0, (Date.now() - new Date(S.startedAt)) / 1000 | 0);
  const h = s / 3600 | 0; s %= 3600;
  t.textContent = (h ? h + ':' : '') + String(s / 60 | 0).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0');
}

// ── 3D hall ──────────────────────────────────────────────
const nameOf = id => id.includes('~') ? guestName(id) : (store.getData().members.find(m => m.id === id) || {}).name || id;
const guestNo = new Map();
function guestName(id) {
  if (id.startsWith('g~')) return id.slice(2);
  if (!guestNo.has(id)) guestNo.set(id, guestNo.size + 1);
  return 'ضيف ' + guestNo.get(id).toLocaleString('ar-SA');
}
async function sha(t) { const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)); return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join(''); }

function buildScene(canvas) {
  const r = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  r.setPixelRatio(Math.min(devicePixelRatio, 1.75));
  r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.05;
  r.outputColorSpace = THREE.SRGBColorSpace;
  r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#07060a');
  scene.fog = new THREE.Fog('#07060a', 20, 44);
  const pm = new THREE.PMREMGenerator(r);
  scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture; pm.dispose();

  const cam = new THREE.PerspectiveCamera(45, 1, 0.1, 100);
  cam.position.set(0, 7.2, 13.5);
  const ctl = new OrbitControls(cam, canvas);
  ctl.target.set(0, 1.8, 0); ctl.enableDamping = true; ctl.enablePan = false;
  ctl.minDistance = 7; ctl.maxDistance = 19; ctl.minPolarAngle = .5; ctl.maxPolarAngle = 1.38;
  ctl.autoRotate = true; ctl.autoRotateSpeed = .35;
  ctl.addEventListener('start', () => { ctl.autoRotate = false; clearTimeout(ctl._t); });
  ctl.addEventListener('end', () => { ctl._t = setTimeout(() => ctl.autoRotate = true, 6000); });

  const gold = new THREE.MeshPhysicalMaterial({ color: '#e2b65e', metalness: 1, roughness: .2, clearcoat: .7 });
  const copper = new THREE.MeshPhysicalMaterial({ color: '#d98a4e', metalness: 1, roughness: .16, clearcoat: .8 });
  const wood = new THREE.MeshStandardMaterial({ color: '#2a1a12', roughness: .55, metalness: .1 });
  const stone = new THREE.MeshStandardMaterial({ color: '#16120f', roughness: .9 });

  // floor + sadu rug
  const floor = new THREE.Mesh(new THREE.CircleGeometry(30, 64), stone);
  floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; scene.add(floor);
  const rug = new THREE.Mesh(new THREE.CircleGeometry(8.6, 128), new THREE.MeshStandardMaterial({ map: saduTexture(r), roughness: .95 }));
  rug.rotation.x = -Math.PI / 2; rug.position.y = .01; rug.receiveShadow = true; scene.add(rug);

  // pillars + arches ring
  const pil = new THREE.CylinderGeometry(.32, .4, 9, 16), cap = new THREE.CylinderGeometry(.55, .4, .35, 16);
  const pilM = new THREE.MeshStandardMaterial({ color: '#221a14', roughness: .7 });
  for (let i = 0; i < 12; i++) {
    const a = i / 12 * Math.PI * 2, x = Math.cos(a) * 15, z = Math.sin(a) * 15;
    const p = new THREE.Mesh(pil, pilM); p.position.set(x, 4.5, z); p.castShadow = true; scene.add(p);
    const c = new THREE.Mesh(cap, gold); c.position.set(x, 9, z); scene.add(c);
    const arch = new THREE.Mesh(new THREE.TorusGeometry(3.85, .12, 8, 32, Math.PI), gold);
    const b = a + Math.PI / 12; arch.position.set(Math.cos(b) * 14.5, 9, Math.sin(b) * 14.5); arch.rotation.y = -b + Math.PI / 2;
    scene.add(arch);
  }

  // center table
  const top = new THREE.Mesh(new THREE.CylinderGeometry(2.3, 2.3, .28, 64), wood);
  top.position.y = 1; top.castShadow = top.receiveShadow = true; scene.add(top);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(2.3, .06, 12, 96), gold); rim.rotation.x = Math.PI / 2; rim.position.y = 1.14; scene.add(rim);
  const leg = new THREE.Mesh(new THREE.CylinderGeometry(.5, 1, 1, 32), wood); leg.position.y = .5; leg.castShadow = true; scene.add(leg);
  const halo = new THREE.Mesh(new THREE.TorusGeometry(.9, .025, 8, 96), new THREE.MeshBasicMaterial({ color: '#f5dfa8' }));
  halo.rotation.x = Math.PI / 2; halo.position.y = 1.2; scene.add(halo);

  // floating cartridge
  const bullet = new THREE.Group();
  const V = (x, y) => new THREE.Vector2(x, y);
  bullet.add(new THREE.Mesh(new THREE.LatheGeometry([V(0, 0), V(.42, 0), V(.42, .1), V(.34, .14), V(.4, .2), V(.4, 1.5), V(.24, 1.8), V(.24, 2.1), V(0, 2.1)], 64), gold));
  const tip = []; for (let i = 0; i <= 20; i++) { const k = i / 20; tip.push(V(.23 * Math.sqrt(Math.max(0, 1 - Math.pow(k, 1.6))), 2.05 + k * 1.1)); }
  bullet.add(new THREE.Mesh(new THREE.LatheGeometry(tip, 64), copper));
  bullet.position.y = 1.9; bullet.scale.setScalar(.85); bullet.children.forEach(c => c.castShadow = true);
  scene.add(bullet);

  // lights
  scene.add(new THREE.HemisphereLight('#ffe9c4', '#0a0705', .35));
  const key = new THREE.SpotLight('#ffd9a0', 260, 40, .62, .55, 1.6);
  key.position.set(0, 16, 2); key.target.position.set(0, 0, 0); key.castShadow = true; key.shadow.mapSize.set(1024, 1024);
  scene.add(key, key.target);
  const lanterns = [];
  for (let i = 0; i < 6; i++) {
    const a = i / 6 * Math.PI * 2 + .26, x = Math.cos(a) * 9.5, z = Math.sin(a) * 9.5;
    const g = new THREE.Group(); g.position.set(x, 6.4, z);
    const glass = new THREE.Mesh(new THREE.CylinderGeometry(.22, .3, .7, 6), new THREE.MeshBasicMaterial({ color: '#ffcf7a' }));
    const cage = new THREE.Mesh(new THREE.CylinderGeometry(.27, .36, .78, 6, 1, true), new THREE.MeshStandardMaterial({ color: '#b8893d', metalness: 1, roughness: .3, wireframe: true }));
    const chain = new THREE.Mesh(new THREE.CylinderGeometry(.015, .015, 3, 4), gold); chain.position.y = 1.85;
    g.add(glass, cage, chain);
    if (i % 2 === 0) { const l = new THREE.PointLight('#ffb35a', 14, 14, 1.8); g.add(l); }
    scene.add(g); lanterns.push(glass);
  }

  // gold dust
  const N = 420, pos = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) { const a = Math.random() * 6.283, rr = Math.random() * 13; pos[i * 3] = Math.cos(a) * rr; pos[i * 3 + 1] = Math.random() * 9; pos[i * 3 + 2] = Math.sin(a) * rr; }
  const dg = new THREE.BufferGeometry(); dg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const dust = new THREE.Points(dg, new THREE.PointsMaterial({ color: '#f5dfa8', size: .05, transparent: true, opacity: .7, depthWrite: false }));
  scene.add(dust);

  const seats = new THREE.Group(); scene.add(seats);

  const resize = () => { const w = canvas.clientWidth, h = canvas.clientHeight; r.setSize(w, h, false); cam.aspect = w / h; cam.fov = w < h ? 62 : 45; cam.updateProjectionMatrix(); };
  addEventListener('resize', resize); resize();

  const clock = new THREE.Clock(); let raf = 0;
  const loop = () => {
    raf = requestAnimationFrame(loop);
    const t = clock.getElapsedTime(), dt = Math.min(clock.getDelta(), .05);
    bullet.rotation.y = t * .5; bullet.position.y = 1.9 + Math.sin(t * 1.2) * .12;
    halo.scale.setScalar(1 + Math.sin(t * 2) * .06);
    lanterns.forEach((l, i) => l.material.color.setHSL(.1, 1, .62 + Math.sin(t * 3 + i * 1.7) * .05));
    const p = dg.attributes.position; for (let i = 0; i < N; i++) { let y = p.getY(i) + .004; if (y > 9) y = 0; p.setY(i, y); } p.needsUpdate = true;
    if (S) S.members.forEach(M => {
      M.av.quaternion.copy(cam.quaternion);
      const lv = M.present && !M.muted ? level(M) : 0;
      M.lv = M.lv * .8 + lv * .2;
      M.ring.material.opacity = M.present ? .25 + M.lv * .75 : 0;
      M.ring.scale.setScalar(1 + M.lv * .25);
      M.av.position.y = 2.55 + (M.present ? Math.sin(t * 1.4 + M.k) * .05 : 0);
    });
    ctl.update(); r.render(scene, cam);
  };
  loop();

  return {
    scene, seats, gold,
    dispose() {
      cancelAnimationFrame(raf); removeEventListener('resize', resize); ctl.dispose();
      scene.traverse(o => { o.geometry?.dispose(); [].concat(o.material || []).forEach(m => { m.map?.dispose(); m.dispose(); }); });
      r.dispose(); r.forceContextLoss?.();
    }
  };
}

function seatMembers() {
  A.sortMembers(store.getData().members).filter(m => A.LOGIN_IDS.includes(m.id)).forEach(m => addSeat(m.id, first(m.name), m));
  layout();
}

let fabricMat = null;
function addSeat(key, name, member) {
  const { seats, gold } = S.view;
  fabricMat = fabricMat || new THREE.MeshStandardMaterial({ color: '#5a1616', roughness: .9 });
  const guestMat = member ? fabricMat : new THREE.MeshStandardMaterial({ color: '#2c3a4a', roughness: .9 });
  const seat = new THREE.Group();
  const base = new THREE.Mesh(new THREE.BoxGeometry(1.9, .42, 1.3), guestMat); base.position.y = .21; base.castShadow = true;
  const back = new THREE.Mesh(new THREE.BoxGeometry(1.9, 1.1, .35), guestMat); back.position.set(0, .75, -.6); back.castShadow = true;
  const trim = new THREE.Mesh(new THREE.BoxGeometry(1.94, .05, 1.34), gold); trim.position.y = .43;
  seat.add(base, back, trim); seats.add(seat);
  const av = new THREE.Group();
  const discMat = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true });
  const disc = new THREE.Mesh(new THREE.CircleGeometry(.72, 64), discMat);
  const frame = new THREE.Mesh(new THREE.TorusGeometry(.74, .045, 12, 96), gold);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(.9, .05, 12, 96), new THREE.MeshBasicMaterial({ color: '#4ade80', transparent: true, opacity: 0 }));
  const label = new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, depthWrite: false }));
  label.position.y = -1.12; label.scale.set(2.6, .65, 1);
  av.add(disc, frame, ring, label); seats.add(av);
  const M = { id: key, name, guest: !member, seat, av, disc, discMat, ring, label, present: false, muted: false, lv: 0, k: S.members.size };
  S.members.set(key, M);
  photoTexture(member || { name }).then(t => { if (S?.members.get(key) === M) { discMat.map = t; discMat.needsUpdate = true; } else t.dispose(); });
  setPresent(key, false);
}

function removeSeat(key) {
  const M = S.members.get(key); if (!M) return;
  [M.seat, M.av].forEach(g => { S.view.seats.remove(g); g.traverse(o => { o.geometry?.dispose(); if (o.material && o.material !== fabricMat && o.material !== S.view.gold) { o.material.map?.dispose(); o.material.dispose(); } }); });
  S.members.delete(key);
}

function layout() {
  const list = [...S.members.values()], n = list.length;
  const step = n <= 4 ? (Math.PI * 2 / 5) * 1.25 : Math.PI * 2 / n;
  const R = Math.max(5.4, n * .78);
  list.forEach((M, k) => {
    const a = Math.PI / 2 + (k - (n - 1) / 2) * step, x = Math.cos(a) * R, z = Math.sin(a) * R;
    M.seat.position.set(x, 0, z); M.seat.lookAt(0, 0, 0);
    M.av.position.set(x * .97, 2.55, z * .97);
  });
}

function setPresent(id, present, muted) {
  const M = S?.members.get(id); if (!M) return;
  const changed = M.present !== present || M.muted !== !!muted || !M.labelSet;
  M.present = present; M.muted = !!muted;
  M.discMat.color.set(present ? '#ffffff' : '#7a7a7a'); M.discMat.opacity = present ? 1 : .7;
  if (changed) {
    M.labelSet = true;
    M.label.material.map?.dispose();
    M.label.material.map = labelTexture(M.name + (S.me === id ? ' (أنت)' : ''), present ? (M.muted ? 'المايك مقفل' : 'حاضر') : 'غائب', present);
    M.label.material.needsUpdate = true;
  }
}

function labelTexture(name, sub, on) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 128;
  const g = c.getContext('2d'); g.direction = 'rtl'; g.textAlign = 'center';
  g.fillStyle = 'rgba(10,8,6,.72)'; roundRect(g, 46, 8, 420, 112, 30); g.fill();
  g.strokeStyle = on ? 'rgba(217,181,108,.7)' : 'rgba(255,255,255,.15)'; g.lineWidth = 3; g.stroke();
  g.fillStyle = on ? '#f5dfa8' : '#8a8a8a'; g.font = '600 46px "Readex Pro", system-ui, sans-serif'; g.fillText(name, 256, 62);
  g.fillStyle = on ? (sub === 'حاضر' ? '#4ade80' : '#fca5a5') : '#6b6b6b'; g.font = '400 30px "Readex Pro", system-ui, sans-serif'; g.fillText(sub, 256, 104);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function roundRect(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }

async function photoTexture(m) {
  const c = document.createElement('canvas'); c.width = c.height = 512;
  const g = c.getContext('2d');
  const grad = g.createLinearGradient(0, 0, 512, 512); grad.addColorStop(0, '#3a2a12'); grad.addColorStop(1, '#a8823d');
  g.fillStyle = grad; g.fillRect(0, 0, 512, 512);
  const src = m.photo ? store.img(m.photo) : '';
  if (src) {
    try {
      const im = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; });
      const s = Math.min(im.width, im.height), sx = (im.width - s) / 2, sy = Math.max(0, (im.height - s) * .2);
      g.drawImage(im, sx, sy, s, s, 0, 0, 512, 512);
    } catch (e) { initial(); }
  } else initial();
  function initial() { g.fillStyle = '#f5dfa8'; g.font = '700 240px "Readex Pro", system-ui'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(first(m.name)[0] || '؟', 256, 270); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

// سدو: نقشة بدوية بالأحمر والذهبي
function saduTexture(r) {
  const c = document.createElement('canvas'); c.width = c.height = 1024;
  const g = c.getContext('2d'), C = 512;
  g.fillStyle = '#1a0d0b'; g.fillRect(0, 0, 1024, 1024);
  const bands = [[500, '#5a1616'], [455, '#1a0d0b'], [430, '#b8893d'], [418, '#1a0d0b'], [330, '#4a1212'], [300, '#1a0d0b'], [285, '#b8893d'], [275, '#2a1410'], [170, '#5a1616'], [150, '#1a0d0b'], [140, '#d9b56c'], [130, '#1a0d0b']];
  bands.forEach(([rad, col]) => { g.beginPath(); g.arc(C, C, rad, 0, Math.PI * 2); g.fillStyle = col; g.fill(); });
  const teeth = (rad, h, n, col, out) => {
    g.fillStyle = col;
    for (let i = 0; i < n; i++) {
      const a0 = i / n * Math.PI * 2, a1 = (i + .5) / n * Math.PI * 2, a2 = (i + 1) / n * Math.PI * 2, r2 = out ? rad + h : rad - h;
      g.beginPath(); g.moveTo(C + Math.cos(a0) * rad, C + Math.sin(a0) * rad); g.lineTo(C + Math.cos(a1) * r2, C + Math.sin(a1) * r2); g.lineTo(C + Math.cos(a2) * rad, C + Math.sin(a2) * rad); g.fill();
    }
  };
  teeth(455, 36, 64, '#b8893d', false); teeth(300, 26, 48, '#d9b56c', true); teeth(150, 20, 24, '#b8893d', true);
  for (let i = 0; i < 32; i++) { const a = i / 32 * Math.PI * 2; g.save(); g.translate(C + Math.cos(a) * 375, C + Math.sin(a) * 375); g.rotate(a + Math.PI / 4); g.fillStyle = i % 2 ? '#d9b56c' : '#e8d5b0'; g.fillRect(-14, -14, 28, 28); g.restore(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = r.capabilities.getMaxAnisotropy(); return t;
}
