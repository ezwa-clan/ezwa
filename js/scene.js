// Hero 3D: a luxury gold rifle cartridge (brass case + copper head), the «طلق» logo.
// Light: a handful of meshes, renders only while visible.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

export function initEmblem(canvas) {
  const box = canvas.parentElement;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'low-power' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  const pm = new THREE.PMREMGenerator(renderer);
  scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
  pm.dispose();
  const cam = new THREE.PerspectiveCamera(35, 1, 0.1, 200);
  cam.position.set(0, 0, 64);

  const brass = new THREE.MeshPhysicalMaterial({ color: '#e2b65e', metalness: 1, roughness: .16, clearcoat: .8, clearcoatRoughness: .1 });
  const copper = new THREE.MeshPhysicalMaterial({ color: '#d98a4e', metalness: 1, roughness: .14, clearcoat: .9, clearcoatRoughness: .08 });
  const dark = new THREE.MeshStandardMaterial({ color: '#3a250c', metalness: .8, roughness: .5 });
  // profile in logo.svg units (radius from center x=40, y top→bottom), mapped to world (center y=158)
  const V = (r, y) => new THREE.Vector2(r / 10, (158 - y) / 10);
  const lathe = (pts, mat) => { const m = new THREE.Mesh(new THREE.LatheGeometry(pts, 96), mat); inner.add(m); return m; };
  const inner = new THREE.Group();
  // case: rim → groove → body → shoulder → neck
  lathe([V(0, 311), V(25, 311), V(25, 297), V(20, 297), V(20, 289), V(24, 289), V(23.6, 150), V(14, 130), V(14, 100), V(0, 100)], brass);
  // bullet head (ogive)
  const tip = [];
  for (let i = 0; i <= 24; i++) { const k = i / 24, y = 102 - k * 96; tip.push(V(13 * Math.sqrt(Math.max(0, 1 - Math.pow(k, 1.6))) * (1 - .06 * k), y)); }
  tip.push(V(0, 6));
  lathe(tip, copper);
  // engraved rings
  const ring = (r, y) => { const t = new THREE.Mesh(new THREE.TorusGeometry(r / 10, .07, 8, 96), dark); t.rotation.x = Math.PI / 2; t.position.y = (158 - y) / 10; inner.add(t); };
  ring(14.05, 106); ring(13.2, 92); ring(23.7, 156); ring(23.7, 283);
  const g = new THREE.Group();
  inner.rotation.z = -.32;
  g.add(inner);
  scene.add(g);

  const key = new THREE.DirectionalLight('#fff4e0', 2.4); key.position.set(10, 12, 20); scene.add(key);
  const rim = new THREE.DirectionalLight('#9aa6ff', 1.1); rim.position.set(-15, -5, -10); scene.add(rim);

  const size = () => {
    const w = box.clientWidth, h = box.clientHeight;
    renderer.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix();
  };
  size(); new ResizeObserver(size).observe(box);

  let mx = 0, my = 0, tx = 0, ty = 0, visible = true, raf = 0;
  addEventListener('pointermove', e => { mx = e.clientX / innerWidth - .5; my = e.clientY / innerHeight - .5; }, { passive: true });
  const clock = new THREE.Clock();
  const tick = () => {
    raf = 0;
    if (!visible || document.hidden) return;
    const t = clock.getElapsedTime();
    tx += (mx - tx) * .05; ty += (my - ty) * .05;
    g.rotation.y = t * .45 + tx * 1.2;
    g.rotation.x = ty * .25;
    g.position.y = Math.sin(t * .9) * .35;
    renderer.render(scene, cam);
    raf = requestAnimationFrame(tick);
  };
  const start = () => { if (!raf) raf = requestAnimationFrame(tick); };
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible) start(); }).observe(box);
  document.addEventListener('visibilitychange', start);
  start();
}
