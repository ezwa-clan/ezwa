// Hero 3D: «عِزوة» in geometric Musnad (ancient Arabian script), stacked top → bottom, in gold.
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
  cam.position.set(0, 0, 58);

  const gold = new THREE.MeshPhysicalMaterial({ color: '#dcb86e', metalness: 1, roughness: .2, clearcoat: .7, clearcoatRoughness: .12 });
  const T = .55; // stroke thickness (square profile, sharp like the 2D logo)
  const g = new THREE.Group();
  // svg (x,y) → world, logo center at y=158
  const P = (x, y) => new THREE.Vector3((x - 40) / 10, (158 - y) / 10, 0);
  const bar = (a, b, ext = T / 2) => {
    const d = new THREE.Vector3().subVectors(b, a), len = d.length();
    const m = new THREE.Mesh(new THREE.BoxGeometry(T, len + ext * 2, T), gold);
    m.position.copy(a).addScaledVector(d, .5);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
    g.add(m);
  };
  const loop = pts => pts.forEach((p, i) => bar(p, pts[(i + 1) % pts.length]));

  // ع — rhombus
  loop([P(40, 10), P(58, 40), P(40, 70), P(22, 40)]);
  // ز — hourglass
  loop([P(22, 84), P(58, 84), P(22, 144), P(58, 144)]);
  // و — rhombus split by a vertical line
  loop([P(40, 162), P(60, 192), P(40, 222), P(20, 192)]);
  bar(P(40, 152), P(40, 232), 0);
  // ت — X
  bar(P(22, 246), P(58, 306), 0); bar(P(58, 246), P(22, 306), 0);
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
