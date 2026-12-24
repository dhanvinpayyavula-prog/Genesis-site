// GENESIS-SITE · click, smash, rebuild
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { CSS2DRenderer, CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutlinePass } from 'three/addons/postprocessing/OutlinePass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { sound } from './sound.js';

/* ───────────────────────── Config ───────────────────────── */
const DEPOT = new THREE.Vector3(-11, 0, 5);
const SITE = new THREE.Vector3(1, 0, 0);
const FLOORS = 8;
const FLOOR_H = 1.7;
const WELD_TIME = 0.8;
const QUAKE_TIME = 5;

const ROLES = [
  { id: 'ARCHITECT', color: '#22e6ff', speed: 9 },
  { id: 'FOREMAN', color: '#ffd60a', speed: 10 },
  { id: 'BUILDER-01', color: '#ff7a1a', speed: 11.5 },
  { id: 'INSPECTOR', color: '#ff3df0', speed: 8.5 },
];

/* ───────────────────────── Helpers ───────────────────────── */
const $ = (sel) => document.querySelector(sel);
const rand = (a, b) => a + Math.random() * (b - a);
const pick = (list) => list[Math.floor(Math.random() * list.length)];
const clamp = THREE.MathUtils.clamp;

function mesh(geometry, material, { x = 0, y = 0, z = 0, cast = true, parent } = {}) {
  const m = new THREE.Mesh(geometry, material);
  m.position.set(x, y, z);
  m.castShadow = cast;
  m.receiveShadow = true;
  parent?.add(m);
  return m;
}

const std = (color, extra = {}) =>
  new THREE.MeshStandardMaterial({ color, roughness: 0.55, metalness: 0.35, ...extra });

// Colours pushed past 1.0 are what the bloom pass picks up as neon.
const neon = (color, power = 2.5, extra = {}) =>
  new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power), ...extra });

function canvasTexture(size, draw, repeatX = 1, repeatY = 1) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  draw(c.getContext('2d'), size);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeatX, repeatY);
  t.anisotropy = 8;
  return t;
}

// A thin bar running from point a to point b.
function strut(a, b, radius, material, parent) {
  const dir = b.clone().sub(a);
  const bar = mesh(new THREE.CylinderGeometry(radius, radius, dir.length(), 6), material, { parent });
  bar.position.copy(a).addScaledVector(dir, 0.5);
  bar.quaternion.setFromUnitVectors(THREE.Object3D.DEFAULT_UP, dir.normalize());
  return bar;
}
const V = (x, y, z) => new THREE.Vector3(x, y, z);

function tag(text, color, className = 'tag') {
  const el = document.createElement('div');
  el.className = className;
  el.style.setProperty('--c', color);
  el.textContent = text;
  return new CSS2DObject(el);
}

/* ───────────────────────── Renderer & scene ───────────────────────── */
const host = $('#scene');
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.15;
host.appendChild(renderer.domElement);

const labels = new CSS2DRenderer();
Object.assign(labels.domElement.style, { position: 'absolute', inset: '0', pointerEvents: 'none' });
host.appendChild(labels.domElement);

const scene = new THREE.Scene();
scene.background = canvasTexture(512, (g, n) => {
  const sky = g.createLinearGradient(0, 0, 0, n);
  [[0, '#02040b'], [0.45, '#0a1a33'], [0.62, '#16304f'], [1, '#050b16']].forEach(([at, c]) => sky.addColorStop(at, c));
  g.fillStyle = sky;
  g.fillRect(0, 0, n, n);
});
scene.fog = new THREE.FogExp2('#0b1a30', 0.011);

const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(renderer), 0.04).texture;
pmrem.dispose();

const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 300);
camera.position.set(17, 17, 32);

const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(-1.5, 7, 0);
controls.enableDamping = true;
controls.maxPolarAngle = Math.PI * 0.48;
controls.minDistance = 10;
controls.maxDistance = 80;

// Multisampled HDR target keeps edges smooth through the post-processing chain.
const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 }));
composer.setPixelRatio(renderer.getPixelRatio());
composer.addPass(new RenderPass(scene, camera));
composer.addPass(new UnrealBloomPass(new THREE.Vector2(1, 1), 0.6, 0.4, 0.85));
const outline = new OutlinePass(new THREE.Vector2(innerWidth, innerHeight), scene, camera);
Object.assign(outline, { edgeStrength: 6, edgeGlow: 0.6, edgeThickness: 2 });
outline.visibleEdgeColor.set('#ffffff');
outline.hiddenEdgeColor.set('#88ccff');
composer.addPass(outline);
composer.addPass(new OutputPass());

function resize() {
  const w = innerWidth, h = innerHeight;
  renderer.setSize(w, h);
  composer.setSize(w, h);
  labels.setSize(w, h);
  camera.aspect = w / h;
  camera.fov = w > h ? 45 : 70;
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize);
resize();

/* ───────────────────────── Lights ───────────────────────── */
scene.add(new THREE.HemisphereLight('#8ec5ff', '#0a1020', 0.35));
const sun = new THREE.DirectionalLight('#fff1d6', 2.4);
sun.position.set(18, 30, 14);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -30, right: 30, top: 30, bottom: -30, near: 1, far: 90 });
sun.shadow.bias = -0.0004;
scene.add(sun);
const rim = new THREE.DirectionalLight('#3aa8ff', 1.2);
rim.position.set(-20, 12, -18);
scene.add(rim);

/* ───────────────────────── Platform ───────────────────────── */
const DECK = { x: -3, z: 1, w: 46, d: 34 };
mesh(new THREE.PlaneGeometry(300, 300), std('#050a14', { roughness: 1, metalness: 0, envMapIntensity: 0.1 }), { y: -0.8, cast: false, parent: scene })
  .rotation.x = -Math.PI / 2;
mesh(new THREE.BoxGeometry(DECK.w, 0.7, DECK.d), std('#0d131e', { metalness: 0.7, roughness: 0.4, envMapIntensity: 0.4 }),
  { x: DECK.x, y: -0.45, z: DECK.z, parent: scene });

// Real mirror underneath, seen through a slightly translucent slate surface.
const mirror = new Reflector(new THREE.PlaneGeometry(DECK.w, DECK.d), { textureWidth: 1024, textureHeight: 1024, color: 0x777f8c });
mirror.rotation.x = -Math.PI / 2;
mirror.position.set(DECK.x, -0.04, DECK.z);
scene.add(mirror);

const gridMap = canvasTexture(512, (g, n) => {
  g.fillStyle = '#000';
  g.fillRect(0, 0, n, n);
  g.strokeStyle = '#155a78';
  g.lineWidth = 2;
  for (let i = 1; i < 4; i++) {
    g.strokeRect((i * n) / 4, -2, 0, n + 4);
    g.strokeRect(-2, (i * n) / 4, n + 4, 0);
  }
  g.strokeStyle = '#4fe3ff';
  g.lineWidth = 5;
  g.strokeRect(0, 0, n, n);
}, DECK.w / 8, DECK.d / 8);
const slate = mesh(new THREE.PlaneGeometry(DECK.w, DECK.d), std('#111a28', {
  metalness: 0.65, roughness: 0.42, envMapIntensity: 0.3, transparent: true, opacity: 0.84,
  emissive: '#ffffff', emissiveMap: gridMap, emissiveIntensity: 0.6,
}), { y: -0.01, cast: false, parent: scene });
slate.rotation.x = -Math.PI / 2;

function hazard(length, x, z, turned, width = 0.8) {
  const map = canvasTexture(64, (g, n) => {
    g.fillStyle = '#14120a';
    g.fillRect(0, 0, n, n);
    g.fillStyle = '#f5b800';
    for (const o of [-n, 0, n]) {
      g.beginPath();
      g.moveTo(o, n); g.lineTo(o + n / 2, n); g.lineTo(o + n * 1.5, 0); g.lineTo(o + n, 0);
      g.fill();
    }
  }, length / width, 1);
  const strip = mesh(new THREE.BoxGeometry(length, 0.08, width), std('#ffffff', { map, metalness: 0.3, roughness: 0.5, envMapIntensity: 0.3 }),
    { x, y: 0.02, z, parent: scene });
  if (turned) strip.rotation.y = Math.PI / 2;
}
for (const side of [-1, 1]) {
  hazard(DECK.w, DECK.x, DECK.z + side * (DECK.d / 2 - 0.4), false);
  hazard(DECK.d - 1.6, DECK.x + side * (DECK.w / 2 - 0.4), DECK.z, true);
}

// Atmosphere: drifting mist and floodlight shafts.
const soft = canvasTexture(128, (g, n) => {
  const fade = g.createRadialGradient(n / 2, n / 2, 0, n / 2, n / 2, n / 2);
  fade.addColorStop(0, 'rgba(255,255,255,1)');
  fade.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = fade;
  g.fillRect(0, 0, n, n);
});
const mist = Array.from({ length: 16 }, (_, i) => {
  const puff = new THREE.Sprite(new THREE.SpriteMaterial({ map: soft, color: '#3f7fb8', opacity: 0.075, depthWrite: false }));
  const angle = (i / 16) * Math.PI * 2;
  puff.position.set(DECK.x + Math.cos(angle) * rand(22, 30), rand(0, 3), DECK.z + Math.sin(angle) * rand(17, 25));
  puff.scale.set(rand(18, 28), rand(5, 9), 1);
  scene.add(puff);
  return puff;
});
const shaftMat = new THREE.MeshBasicMaterial({ color: '#6fbfff', transparent: true, opacity: 0.028, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending });
for (const [x, z] of [[-22, -12], [16, -13], [-22, 14]]) {
  mesh(new THREE.CylinderGeometry(0.12, 0.18, 9, 8), std('#273244', { metalness: 0.85, roughness: 0.3 }), { x, y: 4.5, z, parent: scene });
  mesh(new THREE.BoxGeometry(0.9, 0.35, 0.5), neon('#bfe6ff', 2.5), { x, y: 9.1, z, cast: false, parent: scene });
  const shaft = mesh(new THREE.ConeGeometry(3.4, 9, 32, 1, true), shaftMat, { x, y: 4.6, z, cast: false, parent: scene });
  shaft.receiveShadow = false;
}

function zone(center, w, d, color, name) {
  const plane = new THREE.PlaneGeometry(w, d);
  const fill = new THREE.Mesh(plane, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.08, depthWrite: false }));
  fill.rotation.x = -Math.PI / 2;
  fill.position.copy(center).setY(0.04);
  const border = new THREE.LineSegments(new THREE.EdgesGeometry(plane), new THREE.LineBasicMaterial({ color }));
  border.rotation.copy(fill.rotation);
  border.position.copy(fill.position).setY(0.05);
  const label = tag(name, color, 'tag zone');
  label.position.set(center.x, 0.3, center.z + d / 2);
  scene.add(fill, border, label);
}
zone(DEPOT, 8, 8, '#ffd60a', 'STEEL SUPPLY DEPOT');
zone(SITE, 10, 10, '#22e6ff', 'BUILD FOUNDATION');
mesh(new THREE.BoxGeometry(7.4, 0.4, 7.4), std('#222c3d', { metalness: 0.7, roughness: 0.35, envMapIntensity: 0.5 }), { x: SITE.x, y: 0.2, z: SITE.z, parent: scene });
for (const side of [-1, 1]) {
  mesh(new THREE.BoxGeometry(7.45, 0.07, 0.07), neon('#22e6ff', 1.6), { x: SITE.x, y: 0.3, z: SITE.z + side * 3.72, cast: false, parent: scene });
  mesh(new THREE.BoxGeometry(0.07, 0.07, 7.45), neon('#22e6ff', 1.6), { x: SITE.x + side * 3.72, y: 0.3, z: SITE.z, cast: false, parent: scene });
  hazard(10, SITE.x, SITE.z + side * 5.3, false, 0.45);
  hazard(10, SITE.x + side * 5.3, SITE.z, true, 0.45);
}

/* ───────────────────────── Supply depot ───────────────────────── */
function iBeam(length, material) {
  const beam = new THREE.Group();
  const flange = new THREE.BoxGeometry(length, 0.07, 0.3);
  mesh(flange, material, { y: 0.12, parent: beam });
  mesh(flange, material, { y: -0.12, parent: beam });
  mesh(new THREE.BoxGeometry(length, 0.2, 0.07), material, { parent: beam });
  return beam;
}

const rawSteel = std('#c2703d', { metalness: 0.7, roughness: 0.4 });
const depotStack = Array.from({ length: 24 }, (_, i) => {
  const beam = iBeam(3.6, rawSteel);
  beam.position.set(DEPOT.x - 1, 0.2 + Math.floor(i / 6) * 0.34, DEPOT.z - 2.4 + (i % 6) * 0.55);
  scene.add(beam);
  return beam;
});

// Gantry crane frame over the depot
const craneMat = std('#e0b400');
for (const dx of [-3.4, 1.8]) {
  mesh(new THREE.BoxGeometry(0.22, 3.6, 0.22), craneMat, { x: DEPOT.x + dx, y: 1.8, z: DEPOT.z - 3.4, parent: scene });
}
mesh(new THREE.BoxGeometry(5.6, 0.3, 0.3), craneMat, { x: DEPOT.x - 0.8, y: 3.6, z: DEPOT.z - 3.4, parent: scene });

/* ───────────────────────── Blueprint & girders ───────────────────────── */
const tower = new THREE.Group();
tower.position.copy(SITE).setY(0.4);
scene.add(tower);

const ghostMat = new THREE.MeshBasicMaterial({
  color: '#22e6ff', transparent: true, opacity: 0.045, depthWrite: false, blending: THREE.AdditiveBlending,
});
const wireMat = new THREE.LineBasicMaterial({ color: new THREE.Color('#35d8ff').multiplyScalar(3), transparent: true, opacity: 0.4 });
const members = [];
const hitMat = new THREE.MeshBasicMaterial({ visible: false });

const braceMat = std('#8794a8', { metalness: 0.85, roughness: 0.25 });
const floorGlass = Array.from({ length: FLOORS }, () => new THREE.MeshPhysicalMaterial({
  color: '#35698f', metalness: 0, roughness: 0.1, transmission: 0.6, thickness: 0.15, ior: 1.45,
  emissive: '#ffad55', emissiveIntensity: 0.05, envMapIntensity: 0.35, specularIntensity: 0.6,
}));

// Curtain wall hung under a beam: tinted glass, mullions and an X brace.
function addFacade(member, position) {
  const [w, , d] = member.size;
  const alongX = w > d;
  const width = alongX ? w - 0.6 : d;
  const height = FLOOR_H - 0.3;
  const facade = new THREE.Group();
  const pane = mesh(new THREE.BoxGeometry(width, height, 0.04), floorGlass[member.floor], { cast: false, parent: facade });
  pane.receiveShadow = false;
  const x = width / 2, y = height / 2;
  strut(V(-x, -y, 0.06), V(x, y, 0.06), 0.028, braceMat, facade);
  strut(V(-x, y, 0.06), V(x, -y, 0.06), 0.028, braceMat, facade);
  for (const k of [-1 / 3, 0, 1 / 3]) mesh(new THREE.BoxGeometry(0.035, height, 0.09), braceMat, { x: k * width, parent: facade });
  facade.position.y = -FLOOR_H / 2 + 0.13;
  if (!alongX) facade.rotation.y = Math.PI / 2;
  member.solid.add(facade);
  member.facade = facade;
  member.side = alongX ? { axis: 'z', sign: Math.sign(position.z) } : { axis: 'x', sign: Math.sign(position.x) };

  member.facadeHit = new THREE.Mesh(new THREE.BoxGeometry(width, height, 0.12), hitMat);
  member.facadeHit.position.copy(position).y += facade.position.y;
  member.facadeHit.rotation.y = facade.rotation.y;
  member.facadeHit.userData.member = member;
  tower.add(member.facadeHit);
}

function addMember(floor, type, size, position) {
  const geo = new THREE.BoxGeometry(...size);
  const ghost = new THREE.Group();
  ghost.add(new THREE.Mesh(geo, ghostMat), new THREE.LineSegments(new THREE.EdgesGeometry(geo), wireMat));
  // Each member gets its own steel so it can heat up or turn gold independently.
  const mat = std('#566275', { metalness: 0.85, roughness: 0.25, emissive: '#ff6a00', emissiveIntensity: 0 });
  const solid = new THREE.Group();
  const [w, h, d] = size;
  if (type === 'column') {
    for (const side of [-1, 1]) mesh(new THREE.BoxGeometry(w, h, 0.07), mat, { z: side * 0.12, parent: solid });
    mesh(new THREE.BoxGeometry(0.09, h, d - 0.1), mat, { parent: solid });
    for (const end of [-1, 1]) mesh(new THREE.BoxGeometry(0.46, 0.1, 0.46), mat, { y: end * (h / 2 - 0.05), parent: solid });
  } else {
    const alongX = w > d;
    const flange = new THREE.BoxGeometry(w, 0.07, d);
    for (const end of [-1, 1]) mesh(flange, mat, { y: end * (h / 2 - 0.035), parent: solid });
    mesh(new THREE.BoxGeometry(alongX ? w : 0.08, h - 0.1, alongX ? 0.08 : d), mat, { parent: solid });
  }
  solid.visible = false;
  ghost.position.copy(position);
  solid.position.copy(position);
  // Invisible, chunkier box so thin girders are easy to click.
  const hit = new THREE.Mesh(new THREE.BoxGeometry(...size.map((s) => Math.max(s, 0.65))), hitMat);
  hit.position.copy(position);
  tower.add(ghost, solid, hit);
  const member = { index: members.length, floor, type, ghost, solid, hit, size, built: false, gold: false, owner: null };
  hit.userData.member = member;
  member.mat = mat;
  if (type === 'beam') addFacade(member, position);
  members.push(member);
}

// Tapering skyscraper: per floor, 4 columns then 4 beams.
for (let f = 0; f < FLOORS; f++) {
  const half = f < 4 ? 2.6 : f < 6 ? 2.0 : 1.4;
  const base = f * FLOOR_H;
  for (const [x, z] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
    addMember(f, 'column', [0.3, FLOOR_H, 0.3], new THREE.Vector3(x * half, base + FLOOR_H / 2, z * half));
  }
  const y = base + FLOOR_H - 0.13;
  for (const s of [-1, 1]) {
    addMember(f, 'beam', [half * 2 + 0.3, 0.26, 0.26], new THREE.Vector3(0, y, s * half));
    addMember(f, 'beam', [0.26, 0.26, half * 2 - 0.3], new THREE.Vector3(s * half, y, 0));
  }
}
// Warm interior light panels, one per floor, switched on when the floor is complete.
const interiors = Array.from({ length: FLOORS }, (_, f) => {
  const half = f < 4 ? 2.6 : f < 6 ? 2.0 : 1.4;
  const panel = mesh(new THREE.BoxGeometry(half * 1.1, 0.04, half * 1.1), neon('#ffb861', 1.3), { y: (f + 1) * FLOOR_H - 0.2, cast: false, parent: tower });
  panel.visible = false;
  return panel;
});
const spire = mesh(new THREE.CylinderGeometry(0.03, 0.14, 3, 8), std('#22e6ff', { emissive: '#22e6ff', emissiveIntensity: 2 }), {
  y: FLOORS * FLOOR_H + 1.5, parent: tower,
});
spire.visible = false;

/* ───────────────────────── Particles ───────────────────────── */
const SPARKS = 900;
const sparkPos = new Float32Array(SPARKS * 3).fill(-100);
const sparkVel = Array.from({ length: SPARKS }, () => new THREE.Vector3());
const sparkLife = new Float32Array(SPARKS);
let sparkCursor = 0;
const sparkGeo = new THREE.BufferGeometry();
sparkGeo.setAttribute('position', new THREE.BufferAttribute(sparkPos, 3));
const sparks = new THREE.Points(sparkGeo, new THREE.PointsMaterial({
  color: new THREE.Color('#ffc15a').multiplyScalar(3), size: 0.13, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
}));
sparks.frustumCulled = false;
scene.add(sparks);

function emitSparks(at, count) {
  for (let n = 0; n < count; n++) {
    const i = sparkCursor++ % SPARKS;
    at.toArray(sparkPos, i * 3);
    sparkVel[i].set(rand(-2.5, 2.5), rand(0, 4), rand(-2.5, 2.5));
    sparkLife[i] = rand(0.3, 0.9);
  }
}

function updateSparks(dt) {
  for (let i = 0; i < SPARKS; i++) {
    if (sparkLife[i] <= 0) continue;
    sparkLife[i] -= dt;
    sparkVel[i].y -= 9.8 * dt;
    sparkPos[i * 3] += sparkVel[i].x * dt;
    sparkPos[i * 3 + 1] += sparkVel[i].y * dt;
    sparkPos[i * 3 + 2] += sparkVel[i].z * dt;
    if (sparkLife[i] <= 0) sparkPos[i * 3 + 1] = -100;
  }
  sparkGeo.attributes.position.needsUpdate = true;
}

/* ───────────────────────── State & HUD ───────────────────────── */
const sim = { clock: 0, quake: 0, nextBreak: 0, drive: false, stress: 5, chatter: 1.2, shake: 0, complete: false, tool: 'beacon' };

const banner = $('#banner');
let bannerTimer;
function announce(text, color = '#ffd60a') {
  banner.textContent = text;
  banner.style.color = color;
  banner.classList.add('show');
  clearTimeout(bannerTimer);
  bannerTimer = setTimeout(() => banner.classList.remove('show'), 1300);
}

/* ───────────────────────── Blocks ───────────────────────── */
const debris = [];
const cubeGeo = new THREE.BoxGeometry(0.26, 0.26, 0.26);
const cubeSteel = std('#c4d8f2', { emissive: '#ff5a1f', emissiveIntensity: 0.5 });
const shardMat = std('#bfe6ff', { metalness: 0.9, roughness: 0.1, emissive: '#4fbfff', emissiveIntensity: 0.6 });
const cubeGold = std('#ffc933', { emissive: '#ffae00', emissiveIntensity: 0.9, metalness: 0.7 });

function updateArchitecture(dt) {
  for (let f = 0; f < FLOORS; f++) {
    const floor = members.slice(f * 8, f * 8 + 8);
    const done = floor.every((m) => m.built);
    interiors[f].visible = done;
    const glass = floorGlass[f];
    glass.emissiveIntensity += ((done ? 0.55 : 0.02) - glass.emissiveIntensity) * Math.min(1, dt * 3);
    for (const beam of floor) {
      if (!beam.facade) continue;
      beam.facade.visible = beam.built &&
        floor.filter((c) => c.type === 'column' && Math.sign(c.solid.position[beam.side.axis]) === beam.side.sign).every((c) => c.built);
    }
  }
}

const worldPos = (m) => m.solid.position.clone().add(tower.position);
const builtMembers = () => members.filter((m) => m.built);

function paintBlock(m, gold) {
  m.gold = gold;
  const mat = m.mat;
  mat.color.set(gold ? '#ffc933' : '#566275');
  mat.metalness = gold ? 1 : 0.85;
  mat.emissive.set(gold ? '#ff9d00' : '#ff6a00');
  mat.emissiveIntensity = gold ? 1.1 : 2.4;
}

function setBuilt(m, built) {
  m.built = built;
  m.owner = null;
  m.solid.visible = built;
  m.solid.scale.setScalar(1);
  m.ghost.visible = !built;
  if (!built) paintBlock(m, false);
}

function burst(at, material, count, push) {
  for (let i = 0; i < count; i++) {
    if (debris.length > 260) scene.remove(debris.shift().cube);
    const cube = mesh(cubeGeo, material, { parent: scene });
    cube.position.copy(at).add(new THREE.Vector3(rand(-0.5, 0.5), rand(-0.4, 0.4), rand(-0.5, 0.5)));
    const vel = new THREE.Vector3(rand(-4, 4), rand(1, 7), rand(-4, 4));
    if (push) vel.add(push);
    debris.push({ cube, vel, spin: rand(-8, 8), life: rand(1.8, 3) });
  }
}

// Smash blocks, collapse anything left unsupported, and re-plan the crew.
function destroy(list, push) {
  const queue = list.filter((m) => m.built);
  if (!queue.length) return;
  let lowest = Infinity;
  const remove = (m, shove) => {
    burst(worldPos(m), m.gold ? cubeGold : cubeSteel, 9, shove);
    emitSparks(worldPos(m), 25);
    if (m.facade?.visible) burst(worldPos(m).setY(worldPos(m).y - 0.7), shardMat, 7, shove);
    setBuilt(m, false);
    lowest = Math.min(lowest, m.index);
  };
  queue.forEach((m) => remove(m, push));

  for (let f = 0; f < FLOORS - 1; f++) {
    const columns = members.filter((m) => m.floor === f && m.type === 'column' && m.built);
    const above = builtMembers().filter((m) => m.floor > f);
    if (columns.length < 2 && above.length) {
      above.forEach((m) => remove(m));
      announce('TOTAL COLLAPSE!', '#ff4d5e');
      break;
    }
  }
  for (const bot of bots) if (bot.job && bot.job.index > lowest) bot.drop();
  sim.complete = false;
  spire.visible = false;
  sim.shake = Math.min(0.5, sim.shake + 0.22);
  sound.smash();
}

function reinforce(m) {
  if (m.gold) return;
  paintBlock(m, true);
  emitSparks(worldPos(m), 45);
  sound.gold();
  pick(bots).shout(pick(['SHINY!', 'TITANIUM!', 'NOW WE TALK!']));
}

// A click on gold strips the plating; a click on steel destroys it.
function strike(m) {
  if (m.gold) {
    paintBlock(m, false);
    burst(worldPos(m), cubeGold, 6);
    sound.smash();
  } else {
    destroy([m]);
    pick(bots).shout(pick(['HEY!!', 'WATCH OUT!', 'MY WELD!', 'WHO DID THAT?!']));
  }
}

/* ───────────────────────── Priority beacon ───────────────────────── */
const beacon = new THREE.Group();
const beaconMat = new THREE.MeshBasicMaterial({
  color: new THREE.Color('#ffd60a').multiplyScalar(1.8), transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
});
mesh(new THREE.CylinderGeometry(0.22, 0.5, 9, 24, 1, true), beaconMat, { y: 4.5, cast: false, parent: beacon });
const ringGeo = new THREE.RingGeometry(0.8, 1, 40);
const rings = [0, 1, 2].map(() => {
  const ring = mesh(ringGeo, beaconMat.clone(), { y: 0.5, cast: false, parent: beacon });
  ring.rotation.x = -Math.PI / 2;
  return ring;
});
const beaconLight = new THREE.PointLight('#ffd60a', 14, 10);
beaconLight.position.y = 2;
beacon.add(beaconLight);
beacon.visible = false;
scene.add(beacon);
let rally = 0;

function dropBeacon(point) {
  beacon.position.set(point.x, 0, point.z);
  beacon.visible = true;
  rally = 3.5;
  sound.beacon();
  bots.forEach((bot) => {
    bot.rallied();
    bot.shout(pick(['ON IT!', 'MOVE MOVE!', 'RUSH JOB!', 'COMING!']));
  });
}

/* ───────────────────────── Worker bots ───────────────────────── */
class Bot {
  constructor(role, index) {
    Object.assign(this, role);
    this.index = index;
    this.state = 'toDepot';
    this.timer = 0;
    this.job = null;
    this.target = new THREE.Vector3();
    this.group = new THREE.Group();
    this.group.position.set(-6 + index * 2.2, 1, 9);

    const chassis = std('#c9d4e6', { metalness: 0.9, roughness: 0.22 });
    const dark = std('#232c3b', { metalness: 0.85, roughness: 0.3 });
    const paint = std(role.color, { metalness: 0.6, roughness: 0.3, emissive: role.color, emissiveIntensity: 0.25 });
    const glow = neon(role.color, role.id === 'INSPECTOR' ? 2.4 : 1.5);
    const g = this.group;

    // Chassis, neon visor strip and antenna.
    mesh(new THREE.SphereGeometry(0.42, 32, 20), chassis, { parent: g }).scale.set(1, 0.78, 1.08);
    mesh(new THREE.CylinderGeometry(0.44, 0.44, 0.11, 32), dark, { y: -0.08, parent: g });
    mesh(new THREE.SphereGeometry(0.24, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), paint, { y: 0.24, parent: g });
    const visor = mesh(new THREE.TorusGeometry(0.43, 0.045, 10, 32, Math.PI * 0.72), glow, { y: 0.07, cast: false, parent: g });
    visor.rotation.set(Math.PI / 2, 0, Math.PI * 0.14);
    mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.4, 6), dark, { y: 0.6, z: -0.12, parent: g });

    // Two ducted fans on stub arms.
    this.rotors = [-1, 1].map((side) => {
      mesh(new THREE.BoxGeometry(0.32, 0.07, 0.14), dark, { x: side * 0.48, parent: g });
      const x = side * 0.82;
      const duct = mesh(new THREE.TorusGeometry(0.27, 0.07, 12, 32), chassis, { x, parent: g });
      duct.rotation.x = Math.PI / 2;
      const trim = mesh(new THREE.TorusGeometry(0.27, 0.015, 8, 32), glow, { x, y: 0.075, cast: false, parent: g });
      trim.rotation.x = Math.PI / 2;
      const rotor = new THREE.Group();
      rotor.position.x = x;
      for (let i = 0; i < 3; i++) {
        const blade = new THREE.Group();
        blade.rotation.y = (i / 3) * Math.PI * 2;
        mesh(new THREE.BoxGeometry(0.22, 0.015, 0.07), dark, { x: 0.11, parent: blade }).rotation.x = 0.35;
        rotor.add(blade);
      }
      mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.1, 12), paint, { parent: rotor });
      g.add(rotor);
      return rotor;
    });

    // Thruster nozzle and flame.
    mesh(new THREE.CylinderGeometry(0.2, 0.14, 0.18, 20), dark, { y: -0.36, parent: g });
    this.thruster = mesh(new THREE.ConeGeometry(0.13, 0.55, 16, 1, true), neon(role.color, 2, {
      transparent: true, opacity: 0.55, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    }), { y: -0.72, cast: false, parent: g });
    this.thruster.rotation.x = Math.PI;
    this.beacon = mesh(new THREE.SphereGeometry(0.07, 16, 12), glow, { y: 0.82, z: -0.12, cast: false, parent: g });

    this.laser = mesh(new THREE.CylinderGeometry(0.025, 0.025, 1, 8), neon(role.color, 4), { cast: false, parent: scene });
    this.laser.visible = false;
    this.light = new THREE.PointLight(role.color, 2, 5, 2);
    this.light.position.y = 0.9;
    this.cargo = iBeam(2.4, rawSteel);
    this.cargo.position.set(0, -0.15, 0.55);
    this.cargo.visible = false;
    const label = tag(role.id, role.color);
    label.position.y = -1.25;
    this.body = new THREE.Group();
    this.body.add(...this.group.children);
    this.group.add(this.body, this.light, this.cargo, label);
    this.group.scale.setScalar(1.25);

    this.hit = new THREE.Mesh(new THREE.SphereGeometry(0.95, 8, 8), hitMat);
    this.hit.userData.bot = this;
    this.group.add(this.hit);

    const anchor = document.createElement('div');
    anchor.className = 'bubble-anchor';
    this.bubble = document.createElement('div');
    this.bubble.className = 'bubble';
    this.bubble.style.setProperty('--c', role.color);
    anchor.appendChild(this.bubble);
    const bubble = new CSS2DObject(anchor);
    bubble.position.y = 1.2 + (index % 2) * 0.55;
    this.group.add(bubble);
    this.talk = 0;
    scene.add(this.group);

  }

  shout(text) {
    this.bubble.textContent = text;
    this.bubble.classList.add('show');
    this.talk = 1.6;
  }

  moveTo(point, dt) {
    const delta = point.clone().sub(this.group.position);
    const dist = delta.length();
    if (dist < 0.1) return true;
    const speed = this.speed * clamp(dist / 1.5, 0.3, 1);
    this.group.position.addScaledVector(delta.normalize(), Math.min(dist, speed * dt));
    this.face(point, dt);
    return false;
  }

  face(point, dt) {
    const yaw = Math.atan2(point.x - this.group.position.x, point.z - this.group.position.z);
    const diff = Math.atan2(Math.sin(yaw - this.group.rotation.y), Math.cos(yaw - this.group.rotation.y));
    this.group.rotation.y += diff * Math.min(1, dt * 10);
  }

  // A beacon interrupts the job without losing it.
  rallied() {
    if (this.state === 'welding') this.state = 'toSite';
    else if (this.state !== 'toSite') this.state = 'toDepot';
  }

  drop() {
    if (this.job && !this.job.built) {
      this.job.owner = null;
      this.job.solid.visible = false;
    }
    this.job = null;
    this.cargo.visible = false;
    this.light.intensity = 2;
    this.state = 'toDepot';
  }

  supported(job) {
    return members.every((m) => m.built || m.floor > job.floor ||
      (m.floor === job.floor && (job.type === 'column' || m.type === 'beam')));
  }

  workPoint(job) {
    const out = new THREE.Vector3(job.solid.position.x, 0, job.solid.position.z).normalize();
    return worldPos(job).addScaledVector(out, 1.1);
  }

  update(realDt) {
    if (this.talk > 0 && (this.talk -= realDt) <= 0) this.bubble.classList.remove('show');
    const dt = realDt * (sim.drive ? 3 : 1);
    const bob = Math.sin(sim.clock * 4 + this.index * 1.7) * 0.08;
    this.beacon.scale.setScalar(1 + 0.3 * Math.sin(sim.clock * 6 + this.index));
    this.thruster.scale.y = rand(0.7, 1.2) * (sim.drive || rally > 0 ? 2 : 1);
    this.rotors.forEach((rotor, i) => { rotor.rotation.y += realDt * (sim.drive || rally > 0 ? 60 : 28) * (i ? -1 : 1); });
    this.body.position.y = Math.sin(sim.clock * 2.6 + this.index * 1.3) * 0.07;
    this.body.rotation.z = Math.sin(sim.clock * 1.9 + this.index) * 0.05;
    this.laser.visible = false;

    if (rally > 0) {
      const a = (this.index / 4) * Math.PI * 2 + sim.clock * 2;
      this.target.set(beacon.position.x + Math.cos(a) * 1.8, 1.4 + bob, beacon.position.z + Math.sin(a) * 1.8);
      this.moveTo(this.target, dt * 3);
      return;
    }

    switch (this.state) {
      case 'toDepot':
        this.target.set(DEPOT.x + 2.6 + (this.index % 2) * 1.6, 1.2 + bob, DEPOT.z - 4 + this.index * 2.6);
        if (this.moveTo(this.target, dt)) this.state = 'waiting';
        break;
      case 'waiting':
        this.group.position.y = 1.2 + bob;
        if (!this.job) {
          this.job = members.find((m) => !m.built && !m.owner) ?? null;
          if (this.job) this.job.owner = this;
        }
        if (this.job) { this.timer = 0.25; this.state = 'loading'; }
        break;
      case 'loading':
        this.timer -= dt;
        if (this.timer <= 0) { this.cargo.visible = true; this.state = 'toSite'; }
        break;
      case 'toSite': {
        const goal = this.workPoint(this.job);
        const flat = Math.hypot(goal.x - this.group.position.x, goal.z - this.group.position.z);
        if (flat > 4.5) goal.y += 1.5;
        if (this.moveTo(goal, dt) && flat < 0.25) { this.timer = WELD_TIME; this.state = 'welding'; }
        break;
      }
      case 'welding': {
        const joint = worldPos(this.job);
        this.face(joint, dt);
        if (!this.supported(this.job)) break;
        this.timer -= dt;
        emitSparks(joint, 3);
        const from = this.group.position.clone();
        const beam = joint.clone().sub(from);
        this.laser.visible = true;
        this.laser.position.copy(from).addScaledVector(beam, 0.5);
        this.laser.scale.set(rand(0.6, 1.6), beam.length(), rand(0.6, 1.6));
        this.laser.quaternion.setFromUnitVectors(THREE.Object3D.DEFAULT_UP, beam.normalize());
        sound.zap();
        this.light.intensity = rand(8, 30);
        const k = clamp(1 - this.timer / WELD_TIME, 0.02, 1);
        const axis = this.job.type === 'column' ? 'y' : this.job.size[0] > 1 ? 'x' : 'z';
        this.job.solid.visible = true;
        this.job.solid.scale[axis] = k;
        this.job.mat.emissiveIntensity = 3;
        this.cargo.visible = k < 0.5;
        if (this.timer <= 0) this.finish();
        break;
      }
    }
  }

  finish() {
    setBuilt(this.job, true);
    this.job = null;
    this.cargo.visible = false;
    this.light.intensity = 2;
    this.state = 'toDepot';
    sound.place();
  }
}

const bots = ROLES.map((role, i) => new Bot(role, i));

/* ───────────────────────── Wrecking ball ───────────────────────── */
const CABLE = 18;
const rig = new THREE.Group(); // pivot of the pendulum
const arm = new THREE.Group();
mesh(new THREE.CylinderGeometry(0.07, 0.07, CABLE, 8), std('#9aa8bb'), { y: -CABLE / 2, parent: arm });
const ball = mesh(new THREE.SphereGeometry(1.7, 32, 24), std('#2b303a', { metalness: 0.85, roughness: 0.3, emissive: '#3a0d05' }), { y: -CABLE, parent: arm });
mesh(new THREE.TorusGeometry(1.72, 0.1, 8, 48), std('#ffd60a', { emissive: '#ffb000', emissiveIntensity: 2 }), { parent: ball });
rig.add(arm);
rig.visible = false;
scene.add(rig);
let swing = null;

function launchBall() {
  if (swing) return;
  const top = Math.max(0, ...builtMembers().map((m) => m.floor));
  rig.position.set(SITE.x, CABLE + clamp(top * FLOOR_H * 0.55, 1.8, 10), SITE.z);
  rig.rotation.y = rand(-0.5, 0.5);
  swing = { t: 0, hit: new Set() };
  arm.rotation.z = -1.25;
  rig.visible = true;
  sound.whoosh();
  announce('WRECKING BALL!', '#ff7a1a');
  bots.forEach((b) => b.shout(pick(['INCOMING!', 'WATCH OUT!', 'DUCK!', 'NOT AGAIN!'])));
}

function updateBall(dt) {
  if (!swing) return;
  swing.t += dt;
  arm.rotation.z = -1.25 * Math.cos(swing.t * Math.PI / 1.8);
  rig.updateMatrixWorld(true);
  const at = ball.getWorldPosition(new THREE.Vector3());
  const hits = [];
  for (const m of builtMembers()) {
    if (swing.hit.has(m)) continue;
    const box = new THREE.Box3().setFromCenterAndSize(worldPos(m), new THREE.Vector3(...m.size));
    if (box.distanceToPoint(at) > 1.7) continue;
    swing.hit.add(m);
    if (m.gold) { paintBlock(m, false); burst(worldPos(m), cubeGold, 5); sound.gold(); }
    else hits.push(m);
  }
  if (hits.length) {
    destroy(hits, new THREE.Vector3(9, 2, 0).applyAxisAngle(THREE.Object3D.DEFAULT_UP, rig.rotation.y));
    sim.shake = 0.5;
  }
  if (swing.t > 1.9) { swing = null; rig.visible = false; }
}

/* ───────────────────────── Tower crane ───────────────────────── */
const MAST = 18.5;
const crane = new THREE.Group();
crane.position.set(SITE.x + 8.5, 0, SITE.z - 6.5);
scene.add(crane);
const yellow = std('#f2b705', { metalness: 0.55, roughness: 0.35 });
const steelDark = std('#252e3d', { metalness: 0.85, roughness: 0.3 });

// Lattice girder between two points along an axis: four chords plus zig-zag bracing.
function lattice(parent, start, end, half, bays) {
  const axis = end.clone().sub(start);
  const u = Math.abs(axis.y) > Math.abs(axis.x) ? V(half, 0, 0) : V(0, half, 0);
  const v = V(0, 0, half);
  const corners = [u.clone().add(v), u.clone().sub(v), u.clone().add(v).negate(), v.clone().sub(u)];
  corners.forEach((c, i) => {
    strut(start.clone().add(c), end.clone().add(c), 0.055, yellow, parent);
    const next = corners[(i + 1) % 4];
    for (let b = 0; b < bays; b++) {
      const lo = start.clone().addScaledVector(axis, b / bays);
      const hi = start.clone().addScaledVector(axis, (b + 1) / bays);
      strut(lo.add(b % 2 ? next : c), hi.add(b % 2 ? c : next), 0.028, yellow, parent);
    }
  });
}
mesh(new THREE.BoxGeometry(2.6, 0.5, 2.6), steelDark, { y: 0.25, parent: crane });
lattice(crane, V(0, 0.5, 0), V(0, MAST, 0), 0.45, 16);

const slew = new THREE.Group();
slew.position.y = MAST;
crane.add(slew);
lattice(slew, V(0, 0.35, 0), V(14.5, 0.35, 0), 0.32, 16);
lattice(slew, V(0, 0.35, 0), V(-4.5, 0.35, 0), 0.32, 5);
mesh(new THREE.BoxGeometry(1.6, 1.1, 1.1), steelDark, { x: -3.9, y: 0, parent: slew });
mesh(new THREE.BoxGeometry(1, 0.9, 0.9), yellow, { x: 0.3, y: -0.4, z: 0.75, parent: slew });
mesh(new THREE.BoxGeometry(0.72, 0.42, 0.06), neon('#7fe4ff', 1.6), { x: 0.42, y: -0.3, z: 1.23, cast: false, parent: slew });
strut(V(0, 0.3, 0), V(0, 2.4, 0), 0.12, yellow, slew);
strut(V(0, 2.4, 0), V(10, 0.7, 0), 0.025, steelDark, slew);
strut(V(0, 2.4, 0), V(-4.3, 0.7, 0), 0.025, steelDark, slew);
const lamp = mesh(new THREE.SphereGeometry(0.13, 12, 8), neon('#ff3348', 4), { y: 2.55, cast: false, parent: slew });

const trolley = new THREE.Group();
slew.add(trolley);
mesh(new THREE.BoxGeometry(0.6, 0.22, 0.8), steelDark, { parent: trolley });
const cable = mesh(new THREE.CylinderGeometry(0.025, 0.025, 1, 6), steelDark, { parent: trolley });
const hook = new THREE.Group();
trolley.add(hook);
mesh(new THREE.BoxGeometry(0.38, 0.3, 0.38), yellow, { parent: hook });
mesh(new THREE.TorusGeometry(0.16, 0.045, 8, 20, Math.PI * 1.5), steelDark, { y: -0.3, parent: hook });

const craneAim = { yaw: 2.5, reach: 9, drop: 5, target: null };
function updateCrane(dt) {
  // Follow the current weld; stay with it until it is finished before switching.
  const welding = bots.filter((b) => b.state === 'welding' && b.job && b.supported(b.job)).map((b) => b.job);
  if (!welding.includes(craneAim.target)) craneAim.target = welding[0] ?? null;
  let yaw = craneAim.yaw, reach = craneAim.reach, drop = 3;
  if (craneAim.target) {
    const at = worldPos(craneAim.target);
    const dx = at.x - crane.position.x, dz = at.z - crane.position.z;
    yaw = Math.atan2(-dz, dx);
    reach = Math.hypot(dx, dz);
    drop = MAST - at.y - 1.1;
  }
  const ease = Math.min(1, dt * 3.5);
  craneAim.yaw += Math.atan2(Math.sin(yaw - craneAim.yaw), Math.cos(yaw - craneAim.yaw)) * ease;
  craneAim.reach += (reach - craneAim.reach) * ease;
  craneAim.drop += (Math.max(1, drop) - craneAim.drop) * ease;
  slew.rotation.y = craneAim.yaw;
  trolley.position.x = craneAim.reach;
  cable.scale.y = craneAim.drop;
  cable.position.y = -craneAim.drop / 2;
  hook.position.y = -craneAim.drop;
  lamp.visible = Math.sin(sim.clock * 4) > 0;
}

/* ───────────────────────── Quake & overdrive ───────────────────────── */
function startQuake() {
  if (sim.quake > 0) return;
  sim.quake = QUAKE_TIME;
  sim.nextBreak = 0.8;
  sound.rumble(QUAKE_TIME);
  announce('MAGNITUDE 8!', '#ff4d5e');
  bots.forEach((b) => b.shout(pick(['HOLD ON!', 'TOO RISKY!', 'BRACE!', 'RUN!'])));
}

function updateQuake(dt) {
  let power = 0;
  if (sim.quake > 0) {
    sim.quake -= dt;
    power = Math.sin(clamp(1 - sim.quake / QUAKE_TIME, 0, 1) * Math.PI);
    if ((sim.nextBreak -= dt) <= 0) {
      sim.nextBreak = 0.45;
      // Upper floors fail first. Titanium holds.
      const weak = builtMembers().filter((m) => !m.gold).sort((a, b) => b.index - a.index).slice(0, 10);
      destroy(weak.sort(() => Math.random() - 0.5).slice(0, 3));
    }
  }
  tower.rotation.z = Math.sin(sim.clock * 17) * 0.05 * power;
  tower.rotation.x = Math.cos(sim.clock * 13) * 0.035 * power;
  return power;
}

const toolButtons = [...document.querySelectorAll('.hotbar button')];
function selectTool(name) {
  sim.tool = name;
  toolButtons.forEach((b) => {
    if (['beacon', 'reinforce'].includes(b.dataset.tool)) b.classList.toggle('active', b.dataset.tool === name);
  });
}

function useTool(name) {
  if (name === 'beacon' || name === 'reinforce') selectTool(name);
  if (name === 'ball') launchBall();
  if (name === 'quake') startQuake();
  if (name === 'drive') {
    sim.drive = !sim.drive;
    const button = toolButtons.find((b) => b.dataset.tool === 'drive');
    button.classList.toggle('active', sim.drive);
    button.setAttribute('aria-pressed', sim.drive);
    announce(sim.drive ? 'OVERDRIVE ×3' : 'OVERDRIVE OFF', '#22e6ff');
    if (sim.drive) { sound.beacon(); bots.forEach((b) => b.shout(pick(['TURBO!', 'FASTER!', 'WHEEE!', 'TOO FAST!']))); }
  }
}

// Q drops the costliest effects on slower laptops.
let fast = false;
function togglePerformance() {
  fast = !fast;
  mirror.visible = !fast;
  floorGlass.forEach((g) => { g.transmission = fast ? 0 : 0.6; g.transparent = fast; g.opacity = fast ? 0.45 : 1; g.needsUpdate = true; });
  const ratio = fast ? 1 : Math.min(devicePixelRatio, 2);
  renderer.setPixelRatio(ratio);
  composer.setPixelRatio(ratio);
  resize();
  announce(fast ? 'PERFORMANCE MODE' : 'CINEMATIC MODE', '#22e6ff');
}

function toggleMute() {
  const muted = sound.toggle ? sound.toggle() : false;
  const btn = $('#btn-mute');
  if (btn) {
    btn.textContent = muted ? '🔇' : '🔊';
    btn.setAttribute('aria-pressed', muted);
  }
}

toolButtons.forEach((b) => b.addEventListener('click', () => useTool(b.dataset.tool)));
$('#btn-mute')?.addEventListener('click', toggleMute);
addEventListener('keydown', (e) => {
  if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
  const name = { 1: 'beacon', 2: 'ball', 3: 'quake', 4: 'drive', r: 'reinforce' }[e.key.toLowerCase()];
  if (name) useTool(name);
  if (e.key.toLowerCase() === 'm') toggleMute();
  if (e.key.toLowerCase() === 'q') togglePerformance();
});

/* ───────────────────────── Pointer & raycasting ───────────────────────── */
const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
const ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const canvas = renderer.domElement;
let hovering = false;
let press = null;

function setPointer(e) {
  pointer.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
}

function pickTarget() {
  raycaster.setFromCamera(pointer, camera);
  const targets = [...bots.map((b) => b.hit), ...builtMembers().flatMap((m) => (m.facade?.visible ? [m.hit, m.facadeHit] : [m.hit]))];
  const hit = raycaster.intersectObjects(targets, false)[0];
  if (hit) return hit.object.userData;
  const point = raycaster.ray.intersectPlane(ground, new THREE.Vector3());
  return point && Math.abs(point.x) < 40 && Math.abs(point.z) < 40 ? { point } : {};
}

function updateHover() {
  const { bot, member } = hovering ? pickTarget() : {};
  outline.selectedObjects = bot ? [bot.body] : member ? [member.solid] : [];
  canvas.style.cursor = bot || member ? 'pointer' : 'crosshair';
}

canvas.addEventListener('pointermove', (e) => { setPointer(e); hovering = e.pointerType === 'mouse'; });
canvas.addEventListener('pointerleave', () => { hovering = false; });
canvas.addEventListener('pointerdown', (e) => {
  press = e.isPrimary && e.button === 0 ? { x: e.clientX, y: e.clientY } : null;
});
canvas.addEventListener('pointerup', (e) => {
  // A drag orbits the camera; only a still click acts on the world.
  if (!press || Math.hypot(e.clientX - press.x, e.clientY - press.y) > 7) return;
  press = null;
  setPointer(e);
  const { bot, member, point } = pickTarget();
  if (bot) {
    bot.shout(pick(['HEY!', 'BOOP!', 'I AM BUSY!', 'MORE STEEL!']));
    bot.group.position.y += 1.2;
    sound.beacon();
  } else if (member) {
    if (e.shiftKey || sim.tool === 'reinforce') reinforce(member);
    else strike(member);
  } else if (point) {
    dropBeacon(point);
  }
});

/* ───────────────────────── Crew banter ───────────────────────── */
const ARGUMENTS = [
  ['MORE STEEL!', 'TOO RISKY!'], ['SHIP IT!', 'CHECK IT!'], ['GO TALLER!', 'ABSOLUTELY NOT!'],
  ['WELD FASTER!', 'WELD BETTER!'], ['MY DESIGN!', 'MY SITE!'], ['LOOKS FINE!', 'IT WOBBLES!'],
];
let reply = null;

function banter(dt) {
  if (reply && (reply.wait -= dt) <= 0) {
    reply.bot.shout(reply.text);
    reply = null;
  }
  if ((sim.chatter -= dt) > 0 || sim.quake > 0 || rally > 0) return;
  sim.chatter = rand(2.2, 3.5);
  const [first, second] = [...bots].sort(() => Math.random() - 0.5);
  const [claim, comeback] = pick(ARGUMENTS);
  first.shout(sim.complete ? pick(['WE DID IT!', 'DO NOT TOUCH!']) : claim);
  if (!sim.complete) reply = { bot: second, text: comeback, wait: 0.7 };
}

/* ───────────────────────── Main loop ───────────────────────── */
function update(dt) {
  sim.clock += dt;
  if (rally > 0) {
    rally -= dt;
    rings.forEach((ring, i) => {
      const k = (sim.clock * 1.2 + i / 3) % 1;
      ring.scale.setScalar(0.3 + k * 3);
      ring.material.opacity = (1 - k) * 0.8;
    });
    beacon.visible = rally > 0;
  }

  const power = updateQuake(dt);
  updateBall(dt);
  for (const bot of bots) bot.update(dt);
  updateCrane(dt);
  updateArchitecture(dt);
  wireMat.opacity = 0.32 + Math.sin(sim.clock * 2.5) * 0.1;
  mist.forEach((puff, i) => { puff.position.x += Math.sin(sim.clock * 0.2 + i) * dt * 0.4; });
  banter(dt);

  for (const m of members) {
    if (!m.built || m.gold) continue;
    const mat = m.mat;
    mat.emissiveIntensity = Math.max(0.06, mat.emissiveIntensity - dt * 1.5);
    mat.emissive.set(mat.emissiveIntensity > 0.1 ? '#ff6a00' : '#7fb4ff');
  }

  for (let i = debris.length - 1; i >= 0; i--) {
    const d = debris[i];
    d.life -= dt;
    d.vel.y -= 16 * dt;
    d.cube.position.addScaledVector(d.vel, dt);
    if (d.cube.position.y < 0.15) {
      d.cube.position.y = 0.15;
      d.vel.set(d.vel.x * 0.6, Math.abs(d.vel.y) * 0.35, d.vel.z * 0.6);
      d.spin *= 0.6;
    }
    d.cube.rotation.x += d.spin * dt;
    d.cube.rotation.z += d.spin * dt * 0.7;
    d.cube.scale.setScalar(Math.min(1, d.life * 2));
    if (d.life <= 0) { scene.remove(d.cube); debris.splice(i, 1); }
  }
  updateSparks(dt);

  const built = builtMembers();
  if (built.length === members.length && !sim.complete) {
    sim.complete = true;
    spire.visible = true;
    announce('TOWER COMPLETE! NOW SMASH IT', '#22e6ff');
    sound.gold();
  }
  const goldCount = built.filter((m) => m.gold).length;
  const goal = 5 + (built.length / members.length) * 35 + power * 60 + (swing ? 25 : 0) - goldCount * 0.4;
  sim.stress += (clamp(goal, 0, 99) - sim.stress) * Math.min(1, dt * 3);

  const progress = (built.length / members.length) * 100;
  $('#out-build').textContent = `${Math.floor(progress)}%`;
  $('#bar-build').style.width = `${progress}%`;
  $('#out-stress').textContent = `${Math.round(sim.stress)}%`;
  $('#bar-stress').style.width = `${sim.stress}%`;
  $('#bar-stress').style.background = sim.stress > 65 ? '#ff4d5e' : sim.stress > 40 ? '#ffd60a' : '#3ddc97';
  $('#out-gold').textContent = goldCount;
  toolButtons.find((b) => b.dataset.tool === 'quake').disabled = sim.quake > 0;
  toolButtons.find((b) => b.dataset.tool === 'ball').disabled = Boolean(swing);
  return power;
}

// Start with three floors up so there is something to smash right away.
members.filter((m) => m.floor < 3).forEach((m) => setBuilt(m, true));

const timer = new THREE.Clock();
const jitter = new THREE.Vector3();
renderer.setAnimationLoop(() => {
  const dt = Math.min(timer.getDelta(), 0.05);
  const power = update(dt);
  controls.update();
  updateHover();
  sim.shake = Math.max(0, sim.shake - dt * 1.4);
  jitter.set(rand(-1, 1), rand(-1, 1), rand(-1, 1)).multiplyScalar(sim.shake + power * 0.55);
  camera.position.add(jitter);
  composer.render();
  labels.render(scene, camera);
  camera.position.sub(jitter);
});

$('#boot').classList.add('done');
announce('SMASH SOMETHING!');
bots[1].shout('BUILD IT!');
