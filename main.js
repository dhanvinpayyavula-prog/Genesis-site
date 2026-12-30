// GENESIS-SITE · five-level construction survival campaign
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
import { MODELS } from './characters.js';

/* ───────────────────────── Config ───────────────────────── */
const DEPOT = new THREE.Vector3(-10, 0, 3);      // refined girders wait here
const REFINERY = new THREE.Vector3(-13, 0, -6);
const SITE = new THREE.Vector3(1, 0, 0);
const MAX_FLOORS = 10;
const FLOOR_H = 1.7;
const WELD_TIME = 0.8;

const ROLES = [
  { id: 'ARCHITECT', model: 'ARCHITECT', color: '#22e6ff', speed: 11, ground: 2.2, ult: 'q' },
  { id: 'FOREMAN', model: 'FOREMAN', color: '#ffd60a', speed: 10, ground: 0.6, ult: 'w' },
  { id: 'BUILDER', model: 'BUILDER', color: '#ff7a1a', speed: 12, ground: 0.8, ult: 'e' },
  { id: 'INSPECTOR', model: 'INSPECTOR', color: '#ff3df0', speed: 10, ground: 1.6, ult: 'r' },
];

// Tier 0 Steel, 1 Titanium, 2 Nano-Alloy. Each smelt yields two girders.
const TIERS = [
  { name: 'Steel', color: '#566275', glow: '#7fb4ff', hp: 1, time: 1.5, cost: { iron: 1 }, price: 20 },
  { name: 'Titanium', color: '#c99a2e', glow: '#ff9d00', hp: 3, time: 3, cost: { ti: 2 }, price: 45 },
  { name: 'Nano-Alloy', color: '#8fe9ff', glow: '#19c8ff', hp: 5, time: 4.5, cost: { ti: 2, crystal: 1 }, price: 90 },
];
const tierOfFloor = (f) => (f < 2 ? 0 : f < 4 ? 1 : 2);

const ORES = {
  iron: { name: 'IRON VEIN', color: '#ff8a4c', mine: 1.1, load: 2 },
  ti: { name: 'TITANIUM', color: '#ffd34d', mine: 2, load: 2 },
  crystal: { name: 'QUANTUM CRYSTAL', color: '#c77dff', mine: 2.6, load: 1 },
};

// Threat values are seconds between events (0 = never).
const LEVELS = [
  { name: 'Harbor Tower', floors: 4, time: 95, cash: 1000, spread: 0.9, saboteur: 32, wind: 0, quake: 0, inspect: 1, sky: '#0b1a30' },
  { name: 'Wind Tunnel Spire', floors: 6, time: 140, cash: 2000, spread: 0.96, saboteur: 34, wind: 36, quake: 0, inspect: 2, sky: '#0d2a33' },
  { name: 'Saboteur Alley', floors: 7, time: 150, cash: 2400, spread: 1.02, saboteur: 14, wind: 62, quake: 0, inspect: 2, sky: '#22101c' },
  { name: 'Magma Faultline', floors: 8, time: 180, cash: 3000, spread: 1.08, saboteur: 26, wind: 0, quake: 30, inspect: 3, sky: '#2a1208' },
  { name: 'Genesis Citadel', floors: 10, time: 225, cash: 4100, spread: 1.14, saboteur: 20, wind: 46, quake: 40, inspect: 4, sky: '#150f33' },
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
camera.position.set(17, 24, 40);

const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(-3, 5, 0);
controls.enableDamping = true;
controls.maxPolarAngle = Math.PI * 0.48;
controls.minDistance = 10;
controls.maxDistance = 95;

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
zone(DEPOT, 8, 8, '#ffd60a', 'ALLOY DEPOT');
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
  const beam = iBeam(3, rawSteel);
  beam.position.set(DEPOT.x, 0.2 + Math.floor(i / 6) * 0.34, DEPOT.z - 2.4 + (i % 6) * 0.55);
  scene.add(beam);
  return beam;
});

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
const floorGlass = Array.from({ length: MAX_FLOORS }, () => new THREE.MeshPhysicalMaterial({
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
  const member = { index: members.length, floor, type, ghost, solid, hit, size, built: false, tier: tierOfFloor(floor), hp: 1, owner: null };
  hit.userData.member = member;
  member.mat = mat;
  if (type === 'beam') addFacade(member, position);
  members.push(member);
}

// Tapering skyscraper: per floor, 4 columns then 4 beams.
const halfOf = (f) => (f < 4 ? 2.6 : f < 7 ? 2.0 : 1.4);
for (let f = 0; f < MAX_FLOORS; f++) {
  const half = halfOf(f);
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
const interiors = Array.from({ length: MAX_FLOORS }, (_, f) => {
  const half = halfOf(f);
  const panel = mesh(new THREE.BoxGeometry(half * 1.1, 0.04, half * 1.1), neon('#ffb861', 1.3), { y: (f + 1) * FLOOR_H - 0.2, cast: false, parent: tower });
  panel.visible = false;
  return panel;
});
const spire = mesh(new THREE.CylinderGeometry(0.03, 0.14, 3, 8), std('#22e6ff', { emissive: '#22e6ff', emissiveIntensity: 2 }), {
  y: 1.5, parent: tower,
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

/* ───────────────────────── Game state ───────────────────────── */
const sim = { clock: 0, mode: 'menu', level: 0, shake: 0 };
let cfg = LEVELS[0];
let game;

function freshGame() {
  return {
    time: cfg.time, cash: cfg.cash, ore: { iron: 4, ti: 0, crystal: 0 }, girders: [4, 0, 0],
    smelt: null, overclock: 0, overclockWait: 0, stun: 0, priority: null,
    cooldown: { q: 0, w: 0, e: 0, r: 0 }, rally: 0, scaffold: 0, shield: false,
    stress: 5, peak: 0, inspect: 0, struck: false, event: null,
    next: { saboteur: cfg.saboteur, wind: cfg.wind, quake: cfg.quake * 1.5, crate: 12 },
  };
}
game = freshGame();

const banner = $('#banner');
let bannerTimer;
function announce(text, color = '#ffd60a', ms = 1500) {
  banner.textContent = text;
  banner.style.color = color;
  banner.classList.add('show');
  clearTimeout(bannerTimer);
  bannerTimer = setTimeout(() => banner.classList.remove('show'), ms);
}

/* ───────────────────────── Blocks ───────────────────────── */
const debris = [];
const cubeGeo = new THREE.BoxGeometry(0.26, 0.26, 0.26);
const cubeMats = TIERS.map((t) => std(t.color, { emissive: t.glow, emissiveIntensity: 0.6 }));
const shardMat = std('#bfe6ff', { metalness: 0.9, roughness: 0.1, emissive: '#4fbfff', emissiveIntensity: 0.6 });

const inLevel = (m) => m.floor < cfg.floors;
const levelMembers = () => members.filter(inLevel);
const worldPos = (m) => m.solid.position.clone().add(tower.position);
const builtMembers = () => members.filter((m) => m.built);
const restGlow = (m) => (m.hp < TIERS[m.tier].hp ? 0.7 : m.tier === 0 ? 0.06 : 0.3);

function paint(m, heat = 0) {
  const tier = TIERS[m.tier];
  m.mat.color.set(tier.color);
  m.mat.metalness = m.tier ? 1 : 0.85;
  m.mat.emissive.set(m.hp < tier.hp ? '#ff2a2a' : tier.glow);
  m.mat.emissiveIntensity = Math.max(heat, restGlow(m));
}

function setTier(m, tier) {
  m.tier = tier;
  m.hp = TIERS[tier].hp;
  paint(m, 2.4);
}

function setBuilt(m, built) {
  m.built = built;
  m.owner = null;
  m.solid.visible = built;
  m.solid.scale.setScalar(1);
  m.ghost.visible = !built && inLevel(m);
  if (built) { m.hp = TIERS[m.tier].hp; paint(m, 2.4); }
  else m.tier = tierOfFloor(m.floor);
}

function updateArchitecture(dt) {
  for (let f = 0; f < MAX_FLOORS; f++) {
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

function burst(at, material, count) {
  for (let i = 0; i < count; i++) {
    if (debris.length > 240) scene.remove(debris.shift().cube);
    const cube = mesh(cubeGeo, material, { parent: scene });
    cube.position.copy(at).add(V(rand(-0.5, 0.5), rand(-0.4, 0.4), rand(-0.5, 0.5)));
    debris.push({ cube, vel: V(rand(-4, 4), rand(1, 7), rand(-4, 4)), spin: rand(-8, 8), life: rand(1.6, 2.6) });
  }
}

function updateDebris(dt) {
  for (let i = debris.length - 1; i >= 0; i--) {
    const d = debris[i];
    d.life -= dt;
    d.vel.y -= 16 * dt;
    d.cube.position.addScaledVector(d.vel, dt);
    if (d.cube.position.y < 0.15) {
      d.cube.position.y = 0.15;
      d.vel.set(d.vel.x * 0.6, Math.abs(d.vel.y) * 0.35, d.vel.z * 0.6);
    }
    d.cube.rotation.x += d.spin * dt;
    d.cube.scale.setScalar(Math.min(1, d.life * 2));
    if (d.life <= 0) { scene.remove(d.cube); debris.splice(i, 1); }
  }
}

// Apply damage; broken blocks fly apart and unsupported floors fall with them.
function damage(list, amount) {
  let broke = 0;
  let lowest = Infinity;
  const remove = (m) => {
    burst(worldPos(m), cubeMats[m.tier], 7);
    emitSparks(worldPos(m), 20);
    if (m.facade?.visible) burst(worldPos(m).setY(worldPos(m).y - 0.7), shardMat, 5);
    setBuilt(m, false);
    lowest = Math.min(lowest, m.index);
    broke++;
  };
  for (const m of list) {
    if (!m.built) continue;
    m.hp -= amount;
    if (m.hp <= 0) remove(m);
    else { paint(m, 1.5); emitSparks(worldPos(m), 12); }
  }
  if (broke) {
    for (let f = 0; f < cfg.floors - 1; f++) {
      const columns = members.filter((m) => m.floor === f && m.type === 'column' && m.built);
      const above = builtMembers().filter((m) => m.floor > f);
      if (columns.length < 2 && above.length) { above.forEach(remove); break; }
    }
    for (const bot of bots) if (bot.job && bot.job.index > lowest) bot.drop();
    spire.visible = false;
    sound.smash();
  }
  sim.shake = Math.min(0.5, sim.shake + 0.2);
  const playing = sim.mode === 'play' || sim.mode === 'inspect';
  if (playing && game.peak >= 20 && builtMembers().length < game.peak * 0.4) endLevel(false, 'Tower Collapsed');
  return broke;
}

// The shield eats one tremor or one explosion.
function shielded() {
  if (!game.shield) return false;
  game.shield = false;
  shieldDome.visible = false;
  announce('STASIS SHIELD HELD!', '#ff3df0');
  sound.gold();
  return true;
}

/* ───────────────────────── Priority marker ───────────────────────── */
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

function markPriority(node) {
  game.priority = node;
  beacon.position.copy(node.group.position);
  beacon.visible = true;
}

/* ───────────────────────── Resource nodes ───────────────────────── */
const rockGeo = new THREE.IcosahedronGeometry(1, 0);
const spikeGeo = new THREE.ConeGeometry(0.45, 2.2, 5);
const gemGeo = new THREE.OctahedronGeometry(0.6);

function makeNode(type, x, z) {
  const ore = ORES[type];
  const group = new THREE.Group();
  if (type === 'iron') {
    const rock = std('#5a3a2c', { metalness: 0.5, roughness: 0.7 });
    const vein = std('#ff7a3c', { emissive: '#ff5a1f', emissiveIntensity: 1.2 });
    for (const [px, py, pz, s] of [[0, 0.5, 0, 1], [1, 0.3, 0.3, 0.6], [-0.8, 0.3, -0.5, 0.7]]) {
      mesh(rockGeo, rock, { x: px, y: py, z: pz, parent: group }).scale.setScalar(s);
      mesh(rockGeo, vein, { x: px + 0.2, y: py + s * 0.8, z: pz, parent: group }).scale.setScalar(s * 0.28);
    }
  } else if (type === 'ti') {
    const metal = std('#d9d2b0', { metalness: 1, roughness: 0.2, emissive: '#8a6a10', emissiveIntensity: 0.5 });
    for (const [px, pz, s, tilt] of [[0, 0, 1.2, 0], [0.8, 0.3, 0.8, -0.4], [-0.8, 0.1, 0.9, 0.4], [0.1, -0.8, 0.7, 0.2]]) {
      const spike = mesh(spikeGeo, metal, { x: px, y: s, z: pz, parent: group });
      spike.scale.setScalar(s);
      spike.rotation.z = tilt;
    }
  } else {
    const gem = neon('#b15cff', 1.6, { transparent: true, opacity: 0.9 });
    for (const [px, py, pz, s] of [[0, 1.4, 0, 1.3], [0.9, 0.7, 0.2, 0.7], [-0.9, 0.8, -0.2, 0.8]]) {
      mesh(gemGeo, gem, { x: px, y: py, z: pz, parent: group }).scale.set(s * 0.7, s * 1.6, s * 0.7);
    }
  }
  const pad = mesh(new THREE.RingGeometry(1.7, 1.95, 32), neon(ore.color, 1.2, { side: THREE.DoubleSide }), { y: 0.05, cast: false, parent: group });
  pad.rotation.x = -Math.PI / 2;
  const label = tag(ore.name, ore.color, 'tag zone');
  label.position.y = 3.2;
  group.add(label);
  const hit = mesh(new THREE.SphereGeometry(2, 8, 8), hitMat, { y: 1, parent: group });
  scene.add(group);
  const node = { type, group, label, home: V(x, 0, z), locked: false };
  hit.userData.node = node;
  node.hit = hit;
  return node;
}

const nodes = [
  makeNode('iron', -15, 9), makeNode('iron', 9, 9),
  makeNode('ti', -21, -3), makeNode('ti', 13, -9),
  makeNode('crystal', -22, 11), makeNode('crystal', 15, 11),
];

/* ───────────────────────── Refinery ───────────────────────── */
const refinery = new THREE.Group();
refinery.position.copy(REFINERY);
scene.add(refinery);
const shell = std('#2b3648', { metalness: 0.85, roughness: 0.3 });
mesh(new THREE.BoxGeometry(5, 2.4, 3.6), shell, { y: 1.2, parent: refinery });
mesh(new THREE.BoxGeometry(5.3, 0.25, 3.9), std('#f2b705', { metalness: 0.5 }), { y: 2.5, parent: refinery });
const furnaceMat = neon('#ff7a1a', 1);
mesh(new THREE.BoxGeometry(1.8, 1.2, 0.1), furnaceMat, { y: 0.8, z: 1.82, cast: false, parent: refinery });
for (const x of [-1.6, 1.6]) {
  mesh(new THREE.CylinderGeometry(0.35, 0.5, 2.6, 16), shell, { x, y: 3.9, z: -0.8, parent: refinery });
  mesh(new THREE.TorusGeometry(0.37, 0.07, 8, 24), neon('#ff9d2e', 1.6), { x, y: 5.2, z: -0.8, cast: false, parent: refinery }).rotation.x = Math.PI / 2;
}
const crucible = mesh(new THREE.OctahedronGeometry(0.4), neon('#ffd08a', 2), { y: 3.5, z: 0.6, cast: false, parent: refinery });
const smeltLasers = [-2.3, 2.3].map((x) => strut(V(x, 2.6, 0.6), V(0, 3.5, 0.6), 0.045, neon('#ff5a2a', 3), refinery));
const smoke = Array.from({ length: 14 }, (_, i) => {
  const puff = new THREE.Sprite(new THREE.SpriteMaterial({ map: soft, color: '#9fb4cc', transparent: true, depthWrite: false }));
  scene.add(puff);
  return { puff, age: i / 14, x: i % 2 ? -1.6 : 1.6 };
});
const refineryLabel = tag('REFINERY', '#ff9d2e', 'tag zone');
refineryLabel.position.y = 6.4;
refinery.add(refineryLabel);
const refineryHit = mesh(new THREE.BoxGeometry(5.4, 5, 4), hitMat, { y: 2.4, parent: refinery });
refineryHit.userData.refinery = true;

const canAfford = (tier) => game.cash >= TIERS[tier].price &&
  Object.entries(TIERS[tier].cost).every(([k, v]) => game.ore[k] >= v);

// Which tiers the next girders in the blueprint are short of, in build order.
function shortages(lookahead = 14) {
  const have = [...game.girders];
  const short = [];
  for (const m of members.filter((x) => inLevel(x) && !x.built && !x.owner).slice(0, lookahead)) {
    if (have[m.tier] > 0) have[m.tier]--;
    else short.push(m.tier);
  }
  return short;
}

function updateRefinery(dt) {
  game.overclock = Math.max(0, game.overclock - dt);
  game.overclockWait = Math.max(0, game.overclockWait - dt);
  game.stun = Math.max(0, game.stun - dt);
  if (!game.smelt && !game.stun) {
    const tier = shortages().find(canAfford);
    if (tier !== undefined) {
      for (const [k, v] of Object.entries(TIERS[tier].cost)) game.ore[k] -= v;
      game.cash -= TIERS[tier].price;
      game.smelt = { tier, done: 0 };
    }
  }
  if (game.smelt && !game.stun) {
    const speed = (game.overclock > 0 ? 2 : 1) * (game.rally > 0 ? 2 : 1);
    game.smelt.done += (dt * speed) / TIERS[game.smelt.tier].time;
    if (game.smelt.done >= 1) {
      game.girders[game.smelt.tier] += 2;
      game.smelt = null;
      sound.place();
    }
  }
}

function animateRefinery(dt) {
  const busy = Boolean(game.smelt) && !game.stun && sim.mode === 'play';
  smeltLasers.forEach((l) => { l.visible = busy; l.scale.x = l.scale.z = rand(0.6, 1.5); });
  crucible.visible = busy;
  crucible.rotation.y += dt * 4;
  furnaceMat.color.set(game.stun ? '#ff1030' : '#ff7a1a').multiplyScalar(busy ? rand(1.6, 2.4) : 0.7);
  for (const s of smoke) {
    s.age = (s.age + dt * (busy ? 0.5 : 0.18)) % 1;
    s.puff.position.set(REFINERY.x + s.x + s.age * 1.5, 5.3 + s.age * 4, REFINERY.z - 0.8);
    s.puff.scale.setScalar(0.6 + s.age * 2.4);
    s.puff.material.opacity = (1 - s.age) * (busy ? 0.4 : 0.14);
  }
}

function overclock() {
  if (game.overclockWait > 0 || game.cash < 60) return announce('REFINERY NOT READY', '#8fb0d8', 800);
  game.cash -= 50;
  game.overclock = 6;
  game.overclockWait = 14;
  announce('OVERCLOCK! SMELTING ×2', '#ff9d2e');
  sound.beacon();
}

/* ───────────────────────── Worker bots ───────────────────────── */
class Bot {
  constructor(role, index) {
    Object.assign(this, role);
    this.index = index;
    this.group = new THREE.Group();
    this.model = MODELS[role.model]();
    this.group.add(this.model.body);

    this.pad = mesh(new THREE.CylinderGeometry(0.85, 0.6, 0.1, 24), neon(role.color, 1.2, { transparent: true, opacity: 0.5 }),
      { y: -0.62, cast: false, parent: this.group });
    this.light = new THREE.PointLight(role.color, 1.5, 5, 2);
    this.light.position.y = 0.9;
    this.cargo = iBeam(2.2, rawSteel.clone());
    this.cargo.position.set(0, -0.1, 0.75);
    this.sack = mesh(rockGeo, std('#888'), { y: 1.1, parent: this.group });
    this.sack.scale.setScalar(0.28);
    const label = tag(role.id, role.color);
    label.position.y = -1.05;
    this.group.add(this.light, this.cargo, label);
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
    bubble.position.y = 1.4 + (index % 2) * 0.55;
    this.group.add(bubble);

    this.laser = mesh(new THREE.CylinderGeometry(0.03, 0.03, 1, 8), neon(role.color, 4), { cast: false, parent: scene });
    scene.add(this.group);
    this.reset();
  }

  reset() {
    this.state = 'idle';
    this.job = null;
    this.node = null;
    this.ore = null;
    this.timer = 0;
    this.talk = 0;
    this.moving = false;
    this.target = new THREE.Vector3();
    this.group.position.set(-6 + this.index * 2.2, this.ground, 8);
    this.cargo.visible = this.sack.visible = this.laser.visible = false;
    this.bubble.classList.remove('show');
  }

  shout(text) {
    this.bubble.textContent = text;
    this.bubble.classList.add('show');
    this.talk = 1.6;
  }

  moveTo(point, dt) {
    const delta = point.clone().sub(this.group.position);
    const dist = delta.length();
    if (dist < 0.15) return true;
    this.moving = true;
    const speed = this.speed * clamp(dist / 1.5, 0.35, 1);
    this.group.position.addScaledVector(delta.normalize(), Math.min(dist, speed * dt));
    this.face(point, dt);
    return false;
  }

  face(point, dt) {
    const yaw = Math.atan2(point.x - this.group.position.x, point.z - this.group.position.z);
    const diff = Math.atan2(Math.sin(yaw - this.group.rotation.y), Math.cos(yaw - this.group.rotation.y));
    this.group.rotation.y += diff * Math.min(1, dt * 10);
  }

  // Abandon a weld; the girder goes back to the stack.
  drop() {
    if (this.job && !this.job.built) {
      this.job.owner = null;
      this.job.solid.visible = false;
      game.girders[this.jobTier]++;
    }
    this.job = null;
    this.cargo.visible = false;
    this.state = 'idle';
  }

  supported(job) {
    return members.every((m) => m.built || m.floor > job.floor ||
      (m.floor === job.floor && (job.type === 'column' || m.type === 'beam')));
  }

  workPoint(job) {
    const out = V(job.solid.position.x, 0, job.solid.position.z).normalize();
    const p = worldPos(job).addScaledVector(out, 1.1);
    p.y = Math.max(p.y, this.ground);
    return p;
  }

  chooseTask() {
    // Split Crew: Architect and Foreman feed the refinery, Builder and Inspector weld.
    const miner = splitCrew && this.index < 2;
    const next = members.find((m) => inLevel(m) && !m.built && !m.owner);
    if (next && game.girders[next.tier] > 0 && !(miner && this.wantedOre())) {
      game.girders[next.tier]--;
      next.owner = this;
      this.job = next;
      this.jobTier = next.tier;
      this.state = 'toDepot';
      return;
    }
    if (splitCrew && !miner) return;
    const type = this.wantedOre();
    if (!type) return;
    const sites = nodes.filter((n) => n.type === type && !n.locked);
    const dist = (n) => n.group.position.distanceTo(this.group.position);
    this.node = game.priority?.type === type ? game.priority : sites.sort((a, b) => dist(a) - dist(b))[0];
    this.ore = type;
    this.state = 'toNode';
  }

  wantedOre() {
    const incoming = { iron: 0, ti: 0, crystal: 0 };
    for (const b of bots) if (b !== this && b.ore) incoming[b.ore] += ORES[b.ore].load;
    const p = game.priority;
    if (p && !p.locked && game.ore[p.type] + incoming[p.type] < 14) return p.type;
    const need = { iron: 0, ti: 0, crystal: 0 };
    for (const tier of shortages(24)) for (const [k, v] of Object.entries(TIERS[tier].cost)) need[k] += v / 2;
    let best = null;
    let most = 0;
    for (const k of Object.keys(need)) {
      const gap = (need[k] - game.ore[k] - incoming[k]) * ORES[k].mine;
      if (gap > most && nodes.some((n) => n.type === k && !n.locked)) { best = k; most = gap; }
    }
    return best;
  }

  update(realDt, t) {
    if (this.talk > 0 && (this.talk -= realDt) <= 0) this.bubble.classList.remove('show');
    const boost = game.rally > 0 ? 2 : 1;
    const dt = realDt * boost;
    this.moving = false;
    this.laser.visible = false;
    const bob = Math.sin(t * 3 + this.index * 1.7) * 0.06;
    let working = false;

    if (sim.mode !== 'play') {
      this.moveTo(this.target.set(-7 + this.index * 3.4, this.ground + bob, 8), dt);
    } else switch (this.state) {
      case 'idle':
        this.chooseTask();
        if (this.state === 'idle') this.moveTo(this.target.set(-7 + this.index * 3.4, this.ground + bob, 7), dt);
        break;
      case 'toNode':
        if (this.moveTo(this.target.copy(this.node.group.position).add(V((this.index - 1.5) * 0.9, this.ground, 2)), dt)) {
          this.timer = ORES[this.ore].mine;
          this.state = 'mining';
        }
        break;
      case 'mining': {
        working = true;
        const rock = this.node.group.position.clone().add(V(0, 1, 0));
        this.face(rock, dt);
        this.beamAt(rock);
        emitSparks(rock, 1);
        sound.zap();
        if ((this.timer -= dt) <= 0) {
          this.sack.material.color.set(ORES[this.ore].color);
          this.sack.visible = true;
          this.state = 'toRefinery';
        }
        break;
      }
      case 'toRefinery':
        if (this.moveTo(this.target.set(REFINERY.x + (this.index - 1.5) * 1.1, this.ground, REFINERY.z + 3.4), dt)) {
          game.ore[this.ore] += ORES[this.ore].load;
          this.ore = null;
          this.sack.visible = false;
          this.state = 'idle';
        }
        break;
      case 'toDepot':
        if (this.moveTo(this.target.set(DEPOT.x + 2.2, this.ground, DEPOT.z - 1.5 + this.index), dt)) {
          this.timer = 0.2;
          this.state = 'loading';
        }
        break;
      case 'loading':
        if ((this.timer -= dt) <= 0) {
          this.cargo.visible = true;
          this.cargo.children.forEach((c) => c.material.color.set(TIERS[this.jobTier].color));
          this.state = 'toSite';
        }
        break;
      case 'toSite': {
        const goal = this.workPoint(this.job);
        const flat = Math.hypot(goal.x - this.group.position.x, goal.z - this.group.position.z);
        if (flat > 4.5) goal.y += 1.2;
        if (this.moveTo(goal, dt) && flat < 0.3) { this.timer = WELD_TIME; this.state = 'welding'; }
        break;
      }
      case 'welding': {
        const joint = worldPos(this.job);
        this.face(joint, dt);
        if (!this.supported(this.job)) break;
        working = true;
        const scaffolded = game.scaffold > 0 && this.job.floor <= game.scaffold;
        this.timer -= dt * (scaffolded ? 3 : 1);
        emitSparks(joint, 3);
        this.beamAt(joint);
        sound.zap();
        const k = clamp(1 - this.timer / WELD_TIME, 0.02, 1);
        const axis = this.job.type === 'column' ? 'y' : this.job.size[0] > 1 ? 'x' : 'z';
        this.job.tier = this.jobTier;
        paint(this.job, 3);
        this.job.solid.visible = true;
        this.job.solid.scale[axis] = k;
        this.cargo.visible = k < 0.5;
        if (this.timer <= 0) this.finish();
        break;
      }
    }

    this.pad.visible = this.group.position.y > this.ground + 0.8;
    this.light.intensity = working ? rand(6, 20) : 1.5;
    this.model.animate(t + this.index, dt, { moving: this.moving, working });
  }

  beamAt(point) {
    const from = this.group.position.clone();
    const ray = point.clone().sub(from);
    this.laser.visible = true;
    this.laser.position.copy(from).addScaledVector(ray, 0.5);
    this.laser.scale.set(rand(0.6, 1.6), ray.length(), rand(0.6, 1.6));
    this.laser.quaternion.setFromUnitVectors(THREE.Object3D.DEFAULT_UP, ray.normalize());
  }

  finish() {
    setBuilt(this.job, true);
    this.job = null;
    this.cargo.visible = false;
    this.state = 'idle';
    game.peak = Math.max(game.peak, builtMembers().length);
    sound.place();
  }
}

let splitCrew = false;
const bots = ROLES.map((role, i) => new Bot(role, i));

/* ───────────────────────── Tower crane ───────────────────────── */
const MAST = 21;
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

/* ───────────────────────── Defense turret & shield ───────────────────────── */
const turret = new THREE.Group();
turret.position.set(SITE.x - 6.5, 0, SITE.z + 7);
scene.add(turret);
mesh(new THREE.CylinderGeometry(0.5, 0.8, 1.6, 8), std('#38445a', { metalness: 0.9 }), { y: 0.8, parent: turret });
mesh(new THREE.SphereGeometry(0.5, 20, 14), neon('#35ff9a', 1.4), { y: 1.8, cast: false, parent: turret });
const zapBeam = mesh(new THREE.CylinderGeometry(0.11, 0.11, 1, 8), neon('#5dffb0', 4), { cast: false, parent: scene });
zapBeam.visible = false;
let zapTime = 0;

const shieldDome = mesh(new THREE.SphereGeometry(1, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2), neon('#ff3df0', 1.4, {
  transparent: true, opacity: 0.13, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
}), { x: -5, cast: false, parent: scene });
shieldDome.visible = false;

/* ───────────────────────── Saboteur drones ───────────────────────── */
const saboteurs = [];
const hullMat = std('#5c0a12', { metalness: 0.8, emissive: '#ff1030', emissiveIntensity: 0.6 });
const spikeMat = neon('#ff2a3c', 2.4);
const thornGeo = new THREE.ConeGeometry(0.14, 0.7, 6);

function spawnSaboteur() {
  const group = new THREE.Group();
  mesh(new THREE.IcosahedronGeometry(0.6, 0), hullMat, { parent: group });
  for (const d of [V(1, 0, 0), V(-1, 0, 0), V(0, 1, 0), V(0, -1, 0), V(0, 0, 1), V(0, 0, -1)]) {
    const thorn = mesh(thornGeo, spikeMat, { parent: group });
    thorn.position.copy(d).multiplyScalar(0.8);
    thorn.quaternion.setFromUnitVectors(THREE.Object3D.DEFAULT_UP, d);
  }
  const label = tag('⚠ CLICK!', '#ff5a6a', 'tag zone');
  label.position.y = 1.5;
  group.add(label);
  const hit = mesh(new THREE.SphereGeometry(1.6, 8, 8), hitMat, { parent: group });
  const angle = rand(0, Math.PI * 2);
  group.position.set(Math.cos(angle) * 30 - 3, rand(9, 14), Math.sin(angle) * 22);
  const columns = builtMembers().filter((m) => m.type === 'column' && m.floor < 2);
  const column = columns.length && Math.random() < 0.6 ? pick(columns) : null;
  const goal = column ? worldPos(column).add(V(column.solid.position.x, 0, column.solid.position.z).normalize().multiplyScalar(1.2))
    : REFINERY.clone().add(V(0, 4, 2));
  const drone = { group, label, column, goal, fuse: 2.5 };
  hit.userData.saboteur = drone;
  drone.hit = hit;
  saboteurs.push(drone);
  scene.add(group);
  announce(`SABOTEUR INBOUND → ${column ? 'TOWER' : 'REFINERY'}`, '#ff4d5e', 1100);
  sound.whoosh();
}

function removeSaboteur(drone) {
  drone.group.remove(drone.label);
  scene.remove(drone.group);
  saboteurs.splice(saboteurs.indexOf(drone), 1);
}

function zap(drone) {
  const from = turret.position.clone().add(V(0, 1.8, 0));
  const ray = drone.group.position.clone().sub(from);
  zapBeam.position.copy(from).addScaledVector(ray, 0.5);
  zapBeam.scale.set(1, ray.length(), 1);
  zapBeam.quaternion.setFromUnitVectors(THREE.Object3D.DEFAULT_UP, ray.normalize());
  zapBeam.visible = true;
  zapTime = 0.18;
  emitSparks(drone.group.position, 70);
  burst(drone.group.position, hullMat, 10);
  removeSaboteur(drone);
  game.cash += 20;
  announce('ZAPPED! +$20', '#35ff9a', 700);
  sound.zap();
  sound.smash();
}

function detonate(drone) {
  const at = drone.group.position.clone();
  removeSaboteur(drone);
  emitSparks(at, 120);
  burst(at, hullMat, 14);
  sound.smash();
  if (shielded()) return;
  if (drone.column) {
    const near = builtMembers().filter((m) => worldPos(m).distanceTo(worldPos(drone.column)) < 2.2).slice(0, 3);
    announce('TOWER BOMBED!', '#ff4d5e');
    damage(near, 2);
  } else {
    game.stun = 5;
    game.smelt = null;
    game.cash -= 150;
    game.girders = game.girders.map((g) => Math.floor(g / 2));
    announce('REFINERY BOMBED! −$150', '#ff4d5e');
  }
}

function updateSaboteurs(dt) {
  for (const d of [...saboteurs]) {
    d.group.rotation.y += dt * 4;
    d.group.rotation.x += dt * 2;
    const delta = d.goal.clone().sub(d.group.position);
    if (delta.length() > 0.3) d.group.position.addScaledVector(delta.normalize(), Math.min(delta.length(), dt * 6));
    else {
      d.fuse -= dt;
      d.group.scale.setScalar(1 + Math.abs(Math.sin(d.fuse * 9)) * 0.35);
      if (d.fuse <= 0) detonate(d);
    }
  }
  if ((zapTime -= dt) <= 0) zapBeam.visible = false;
}

/* ───────────────────────── Supply crates ───────────────────────── */
const crates = [];
const crateMat = std('#2f8f6b', { metalness: 0.6, roughness: 0.4, emissive: '#1dffa8', emissiveIntensity: 0.25 });
const chuteMat = std('#ffffff', { metalness: 0.1, roughness: 0.8, side: THREE.DoubleSide });

function spawnCrate() {
  const group = new THREE.Group();
  mesh(new THREE.BoxGeometry(1.3, 1.1, 1.3), crateMat, { y: 0.55, parent: group });
  mesh(new THREE.BoxGeometry(1.36, 0.18, 1.36), neon('#ffd60a', 1.4), { y: 0.55, cast: false, parent: group });
  const chute = new THREE.Group();
  mesh(new THREE.SphereGeometry(1.5, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2.4), chuteMat, { y: 2.6, parent: chute });
  for (const x of [-1, 1]) strut(V(x * 0.6, 1.1, 0), V(x * 1.3, 3.4, 0), 0.02, chuteMat, chute);
  group.add(chute);
  const hit = mesh(new THREE.SphereGeometry(1.8, 8, 8), hitMat, { y: 1.2, parent: group });
  group.position.set(rand(-19, 11), 16, rand(4, 11));
  const crate = { group, chute, hit, ground: 0 };
  hit.userData.crate = crate;
  crates.push(crate);
  scene.add(group);
}

function lootCrate(crate) {
  const loot = pick([
    ['+6 TITANIUM', () => { game.ore.ti += 6; }],
    [cfg.floors > 4 ? '+3 CRYSTALS' : '+6 IRON', () => { if (cfg.floors > 4) game.ore.crystal += 3; else game.ore.iron += 6; }],
    ['+$150', () => { game.cash += 150; }],
  ]);
  loot[1]();
  announce(`SUPPLY DROP ${loot[0]}`, '#35ff9a', 900);
  emitSparks(crate.group.position, 50);
  scene.remove(crate.group);
  crates.splice(crates.indexOf(crate), 1);
  sound.gold();
}

function updateCrates(dt) {
  for (const c of [...crates]) {
    if (c.group.position.y > 0) {
      c.group.position.y = Math.max(0, c.group.position.y - dt * 4);
      c.group.rotation.y += dt;
    } else {
      c.chute.visible = false;
      if ((c.ground += dt) > 7) { scene.remove(c.group); crates.splice(crates.indexOf(c), 1); }
    }
  }
}

/* ───────────────────────── Wind & quakes ───────────────────────── */
const gusts = Array.from({ length: 60 }, () => {
  const line = mesh(new THREE.BoxGeometry(2.4, 0.03, 0.03), neon('#bfe6ff', 1, { transparent: true, opacity: 0.45 }), { cast: false, parent: scene });
  line.position.set(rand(-28, 22), rand(1, 20), rand(-12, 14));
  return line;
});

function startEvent(type) {
  game.event = { type, warn: 3.5, left: type === 'quake' ? 4 : 6, tick: 0.5 };
  announce(type === 'quake' ? '⚠ TREMOR INCOMING — SHIELD [R]!' : '⚠ WINDSTORM INCOMING — COAT [E]!', '#ff9d2e', 2500);
  sound.beacon();
}

function updateEvent(dt) {
  const e = game.event;
  let power = 0;
  if (e && e.warn > 0) {
    if ((e.warn -= dt) <= 0) {
      if (e.type === 'quake' && shielded()) game.event = null;
      else {
        sound.rumble(e.left);
        if (e.type === 'wind') sound.whoosh();
        announce(e.type === 'quake' ? 'EARTHQUAKE!' : 'WINDSTORM!', '#ff4d5e');
      }
    }
  } else if (e) {
    e.left -= dt;
    power = e.type === 'quake' ? 1 : 0.45;
    if ((e.tick -= dt) <= 0) {
      e.tick = e.type === 'quake' ? 1.1 : 1.5;
      // Nano-Alloy ignores wind and shrugs off half of all tremor hits.
      let exposed = builtMembers().filter((m) => !(m.floor === 0 && m.type === 'column') && (e.type === 'wind' ? m.tier < 2 : m.tier < 2 || Math.random() < 0.5));
      if (e.type === 'wind') exposed = exposed.sort((a, b) => b.floor - a.floor).slice(0, 8);
      damage(exposed.sort(() => Math.random() - 0.5).slice(0, e.type === 'quake' ? 2 : 1), 1);
    }
    if (e.left <= 0) game.event = null;
  }
  const wind = e?.type === 'wind' && e.warn <= 0;
  gusts.forEach((g) => {
    g.visible = wind;
    if (wind && (g.position.x += dt * 34) > 22) g.position.x = -28;
  });
  const sway = sim.mode === 'inspect' ? 0.7 : power;
  tower.rotation.z = Math.sin(sim.clock * (wind ? 4 : 17)) * 0.045 * sway;
  tower.rotation.x = Math.cos(sim.clock * 13) * 0.02 * sway;
  return wind ? 0.15 : sway;
}

/* ───────────────────────── Ultimates ───────────────────────── */
const ULTS = {
  q: { bot: 0, cool: 30, name: 'HOLO-SCAFFOLD', use() {
    const next = members.find((m) => inLevel(m) && !m.built);
    game.scaffold = Math.min(cfg.floors - 1, (next?.floor ?? 0) + 1);
    for (const m of members) if (inLevel(m) && !m.built && m.floor <= game.scaffold) emitSparks(worldPos(m), 8);
    game.scaffoldTime = 12;
  } },
  w: { bot: 1, cool: 35, name: 'OVERTIME RALLY ×2', use() { game.rally = 10; } },
  e: { bot: 2, cool: 26, name: 'INSTANT ALLOY COAT', use() {
    const weak = builtMembers().filter((m) => m.tier === 0 || m.hp < TIERS[m.tier].hp)
      .sort((a, b) => a.tier - b.tier || a.floor - b.floor).slice(0, 12);
    if (!weak.length) return false;
    for (const m of weak) { setTier(m, Math.max(1, m.tier)); emitSparks(worldPos(m), 16); }
  } },
  r: { bot: 3, cool: 28, name: 'STASIS SHIELD UP', use() {
    if (game.shield) return false;
    game.shield = true;
    shieldDome.visible = true;
    shieldDome.scale.set(17, cfg.floors * FLOOR_H + 5, 13);
  } },
};

function useUlt(key) {
  const ult = ULTS[key];
  if (sim.mode !== 'play' && !(sim.mode === 'inspect' && (key === 'r' || key === 'e'))) return;
  if (game.cooldown[key] > 0) return;
  const bot = bots[ult.bot];
  if (ult.use() === false) return bot.shout('NOT NEEDED!');
  game.cooldown[key] = ult.cool;
  bot.shout(pick(['ON IT!', 'WATCH THIS!', 'MY TURN!']));
  announce(ult.name, bot.color, 1000);
  sound.gold();
}

/* ───────────────────────── Levels, screens, progress ───────────────────────── */
function load(key, fallback) {
  try { return Number(localStorage.getItem(key)) || fallback; } catch { return fallback; }
}
let unlocked = load('genesis-unlocked', 1);

function showScreen({ title, text, rank, actions = [], levels = false }) {
  $('#screen').hidden = false;
  $('#screen-title').textContent = title;
  $('#screen-text').textContent = text;
  $('#screen-rank').hidden = !rank;
  $('#screen-rank').textContent = rank ?? '';
  $('#howto').hidden = !levels;
  const list = $('#levels');
  list.replaceChildren();
  if (levels) LEVELS.forEach((l, i) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.disabled = i >= unlocked;
    b.innerHTML = `Level ${i + 1}<br>${l.name}<small>${i >= unlocked ? '🔒 Locked' : `${l.floors} floors · ${l.time}s · $${l.cash}`}</small>`;
    b.addEventListener('click', () => startLevel(i));
    list.appendChild(b);
  });
  const box = $('#screen-actions');
  box.replaceChildren();
  for (const [label, fn] of actions) {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = label;
    b.addEventListener('click', fn);
    box.appendChild(b);
  }
}

function clearSite() {
  for (const d of [...saboteurs]) removeSaboteur(d);
  for (const c of crates.splice(0)) scene.remove(c.group);
  for (const d of debris.splice(0)) scene.remove(d.cube);
  shieldDome.visible = beacon.visible = false;
  tower.rotation.set(0, 0, 0);
}

function setupLevel(i) {
  sim.level = i;
  cfg = LEVELS[i];
  clearSite();
  game = freshGame();
  bots.forEach((b) => b.reset());
  members.forEach((m) => setBuilt(m, false));
  spire.visible = false;
  spire.position.y = cfg.floors * FLOOR_H + 1.5;
  for (const n of nodes) {
    // Harder levels push nodes outward; rarer ore moves furthest.
    const push = n.type === 'iron' ? 0.55 + cfg.spread * 0.45 : cfg.spread;
    n.group.position.set((n.home.x + 3) * push - 3, 0, n.home.z * push);
  }
  scene.fog.color.set(cfg.sky);
}

function startLevel(i) {
  setupLevel(i);
  sim.mode = 'play';
  $('#screen').hidden = true;
  announce(`LEVEL ${i + 1}: ${cfg.name.toUpperCase()}`, '#22e6ff', 2200);
  bots[1].shout('BUILD IT!');
  sound.beacon();
}

function showMenu() {
  setupLevel(sim.level);
  // A finished tower behind the title screen.
  levelMembers().forEach((m) => setBuilt(m, true));
  sim.mode = 'menu';
  showScreen({ title: 'GENESIS-SITE', text: 'Farm ore. Forge alloy. Raise the tower before something knocks it down.', levels: true });
}

function endLevel(won, reason) {
  if (sim.mode === 'won' || sim.mode === 'lost') return;
  sim.mode = won ? 'won' : 'lost';
  for (const d of [...saboteurs]) removeSaboteur(d);
  game.event = null;
  const i = sim.level;
  const retry = ['Retry Level', () => startLevel(i)];
  const menu = ['Level Select', showMenu];
  if (won) {
    const score = (game.time / cfg.time + game.cash / cfg.cash) / 2;
    const rank = score > 0.5 ? 'S' : score > 0.3 ? 'A' : 'B';
    unlocked = Math.max(unlocked, Math.min(LEVELS.length, i + 2));
    try { localStorage.setItem('genesis-unlocked', unlocked); } catch { /* private window */ }
    const next = i + 1 < LEVELS.length ? [['Next Level', () => startLevel(i + 1)]] : [];
    showScreen({
      title: i + 1 < LEVELS.length ? 'CONTRACT COMPLETE' : 'CAMPAIGN COMPLETE', rank,
      text: `${cfg.name} certified with ${Math.ceil(game.time)}s and $${Math.round(game.cash)} to spare.`,
      actions: [...next, retry, menu],
    });
    sound.gold();
  } else {
    showScreen({ title: 'CONTRACT FAILED', text: `${reason}. ${cfg.name} still needs a crew.`, actions: [retry, menu] });
    sound.smash();
  }
}

function startInspection() {
  sim.mode = 'inspect';
  game.inspect = 5;
  game.struck = false;
  game.event = null;
  for (const d of [...saboteurs]) removeSaboteur(d);
  spire.visible = true;
  sound.rumble(5);
}

function updateInspection(dt) {
  game.inspect -= dt;
  const atRisk = !game.struck && !game.failed && !game.shield && builtMembers().some((m) => m.tier === 0);
  announce(`FINAL STRESS INSPECTION ${Math.max(1, Math.ceil(game.inspect))}${atRisk ? ' · PRESS R OR E!' : ''}`, atRisk ? '#ffd60a' : '#22e6ff', 400);
  if (!game.struck && !game.failed && game.inspect <= 2.5) {
    game.struck = true;
    // Plain steel is the weak link: coat it (E) or shield it (R).
    const steel = builtMembers().filter((m) => m.tier === 0).sort(() => Math.random() - 0.5).slice(0, cfg.inspect);
    if (steel.length && !shielded() && damage(steel, 1) && sim.mode === 'inspect') {
      sim.mode = 'play';
      game.failed = true;
      announce('INSPECTION FAILED — REPAIR IT!', '#ff4d5e', 2200);
      return;
    }
  }
  if (game.inspect <= 0 && sim.mode === 'inspect') endLevel(true);
}

/* ───────────────────────── Input ───────────────────────── */
const ultButtons = [...document.querySelectorAll('.hotbar button')];
ultButtons.forEach((b) => b.addEventListener('click', () => useUlt(b.dataset.ult)));

// P drops the costliest effects on slower laptops.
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

function toggleSplit() {
  splitCrew = !splitCrew;
  $('#btn-split').textContent = splitCrew ? 'CREW: SPLIT' : 'CREW: AUTO';
  $('#btn-split').setAttribute('aria-pressed', splitCrew);
  announce(splitCrew ? '2 MINING · 2 BUILDING' : 'CREW ON AUTO', '#22e6ff', 1200);
  sound.beacon();
}

function toggleMute() {
  const muted = sound.toggle();
  $('#btn-mute').textContent = muted ? '🔇' : '🔊';
  $('#btn-mute').setAttribute('aria-pressed', muted);
}

$('#btn-mute').addEventListener('click', toggleMute);
$('#btn-split').addEventListener('click', toggleSplit);
$('#btn-menu').addEventListener('click', showMenu);
addEventListener('keydown', (e) => {
  if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
  const key = e.key.toLowerCase();
  if (ULTS[key]) useUlt(key);
  // Demo shortcut: Shift+U unlocks every level.
  if (key === 'u' && e.shiftKey) { unlocked = LEVELS.length; if (sim.mode === 'menu') showMenu(); }
  if (key === 't') toggleSplit();
  if (key === 'm') toggleMute();
  if (key === 'p') togglePerformance();
});

const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
const canvas = renderer.domElement;
let hovering = false;
let press = null;

function setPointer(e) {
  pointer.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
}

// Threats and loot win over scenery, so a drone in front of the tower is easy to hit.
function pickTarget() {
  raycaster.setFromCamera(pointer, camera);
  const groups = [
    saboteurs.map((d) => d.hit), crates.map((c) => c.hit),
    [...bots.map((b) => b.hit), ...nodes.map((n) => n.hit), refineryHit],
  ];
  for (const targets of groups) {
    const hit = raycaster.intersectObjects(targets, false)[0];
    if (hit) return hit.object.userData;
  }
  return {};
}

function updateHover() {
  const t = hovering && sim.mode !== 'menu' ? pickTarget() : {};
  const object = t.saboteur?.group ?? t.crate?.group ?? t.node?.group ?? t.bot?.model.body ?? (t.refinery ? refinery : null);
  outline.selectedObjects = object ? [object] : [];
  canvas.style.cursor = object ? 'pointer' : 'grab';
}

canvas.addEventListener('pointermove', (e) => { setPointer(e); hovering = e.pointerType === 'mouse'; });
canvas.addEventListener('pointerleave', () => { hovering = false; });
canvas.addEventListener('pointerdown', (e) => {
  press = e.isPrimary && e.button === 0 ? { x: e.clientX, y: e.clientY } : null;
});
canvas.addEventListener('pointerup', (e) => {
  // A drag orbits the camera; only a still click acts on the world.
  if (!press || Math.hypot(e.clientX - press.x, e.clientY - press.y) > 9) return;
  press = null;
  if (sim.mode !== 'play') return;
  setPointer(e);
  const { saboteur, crate, node, bot, refinery: foundry } = pickTarget();
  if (saboteur) zap(saboteur);
  else if (crate) lootCrate(crate);
  else if (node) {
    if (node.locked) return announce('CRYSTALS UNLOCK AT FLOOR 5', '#c77dff', 900);
    markPriority(node);
    bots.forEach((b) => { if (b.state === 'toNode') { b.ore = null; b.state = 'idle'; } });
    announce(`PRIORITY: ${ORES[node.type].name}`, ORES[node.type].color, 900);
    sound.beacon();
  } else if (foundry) overclock();
  else if (bot) useUlt(bot.ult);
});

/* ───────────────────────── Main loop ───────────────────────── */
function updateNodes() {
  const next = members.find((m) => inLevel(m) && !m.built);
  const open = cfg.floors > 4 && (next?.floor ?? cfg.floors) >= 3;
  for (const n of nodes) {
    if (n.type !== 'crystal') continue;
    n.locked = !open;
    n.group.visible = cfg.floors > 4;
    n.group.scale.setScalar(open ? 1 : 0.55);
    n.label.element.textContent = open ? ORES.crystal.name : '🔒 CRYSTAL';
  }
  rings.forEach((ring, i) => {
    const k = (sim.clock * 1.2 + i / 3) % 1;
    ring.scale.setScalar(1 + k * 1.8);
    ring.material.opacity = (1 - k) * 0.8;
  });
}

function updateThreats(dt) {
  for (const type of ['saboteur', 'wind', 'quake', 'crate']) {
    const every = type === 'crate' ? 22 : cfg[type];
    if (!every || (game.next[type] -= dt) > 0) continue;
    if ((type === 'wind' || type === 'quake') && game.event) { game.next[type] = 5; continue; }
    game.next[type] = every * rand(0.85, 1.15);
    if (type === 'saboteur') spawnSaboteur();
    else if (type === 'crate') spawnCrate();
    else startEvent(type);
  }
}

function updatePlay(dt) {
  game.time -= dt;
  game.cash -= dt * 4; // crew wages
  updateThreats(dt);
  updateRefinery(dt);
  updateSaboteurs(dt);
  updateCrates(dt);
  if (sim.mode !== 'play') return;
  if (levelMembers().every((m) => m.built)) startInspection();
  else if (game.time <= 0) endLevel(false, 'Out of Time');
  else if (game.cash <= 0) endLevel(false, 'Bankrupt');
}

function update(dt) {
  sim.clock += dt;
  const active = sim.mode === 'play' || sim.mode === 'inspect';
  if (active) {
    for (const k in game.cooldown) game.cooldown[k] = Math.max(0, game.cooldown[k] - dt);
    game.rally = Math.max(0, game.rally - dt);
    if ((game.scaffoldTime = Math.max(0, (game.scaffoldTime ?? 0) - dt)) === 0) game.scaffold = 0;
  }
  if (sim.mode === 'play') updatePlay(dt);
  if (sim.mode === 'inspect') updateInspection(dt);
  const power = updateEvent(active ? dt : 0);
  for (const bot of bots) bot.update(dt, sim.clock);
  updateNodes();
  updateCrane(dt);
  updateArchitecture(dt);
  animateRefinery(dt);
  updateDebris(dt);
  updateSparks(dt);
  wireMat.opacity = game.scaffold ? 0.9 : 0.3 + Math.sin(sim.clock * 2.5) * 0.1;
  mist.forEach((puff, i) => { puff.position.x += Math.sin(sim.clock * 0.2 + i) * dt * 0.4; });
  for (const m of members) {
    if (m.built && m.mat.emissiveIntensity > restGlow(m)) {
      m.mat.emissiveIntensity = Math.max(restGlow(m), m.mat.emissiveIntensity - dt * 1.5);
    }
  }
  return power;
}

const text = (id, value) => {
  const el = $(id);
  if (el.textContent !== String(value)) el.textContent = value;
};

function updateHud() {
  const total = levelMembers().length;
  const built = builtMembers().length;
  const next = members.find((m) => inLevel(m) && !m.built);
  const goal = 5 + (built / total) * 35 + (game.event && game.event.warn <= 0 ? 45 : 0) + (sim.mode === 'inspect' ? 50 : 0) + saboteurs.length * 8;
  game.stress += (clamp(goal, 0, 99) - game.stress) * 0.05;

  text('#out-level', `L${sim.level + 1} ${cfg.name.toUpperCase()}`);
  text('#out-floor', next ? `Floor ${next.floor + 1}/${cfg.floors} · ${TIERS[next.tier].name}` : 'Topped out');
  const t = Math.max(0, Math.ceil(game.time));
  text('#out-time', `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`);
  text('#out-cash', `$${Math.max(0, Math.round(game.cash))}`);
  $('#out-time').classList.toggle('low', t < 30);
  $('#out-cash').classList.toggle('low', game.cash < 300);
  const progress = Math.floor((built / total) * 100);
  text('#out-build', `${progress}%`);
  $('#bar-build').style.width = `${progress}%`;
  text('#out-stress', `${Math.round(game.stress)}%`);
  $('#bar-stress').style.width = `${game.stress}%`;
  $('#bar-stress').style.background = game.stress > 65 ? '#ff4d5e' : game.stress > 40 ? '#ffd60a' : '#3ddc97';
  for (const k of ['iron', 'ti', 'crystal']) text(`#out-${k}`, game.ore[k]);
  ['steel', 'rtitanium', 'nano'].forEach((k, i) => text(`#out-${k}`, game.girders[i]));
  const s = game.smelt;
  const status = game.stun > 0 ? 'Refinery damaged!' : s ? `Smelting ${TIERS[s.tier].name}${game.overclock > 0 ? ' ×2' : ''}` : 'Refinery idle';
  text('#out-smelt', status);
  $('#bar-smelt').style.width = `${s ? s.done * 100 : 0}%`;
  refineryLabel.element.textContent = game.stun > 0 ? '⚠ REFINERY' : game.overclockWait > 0 ? 'REFINERY' : 'REFINERY · OVERCLOCK';
  depotStack.forEach((beam, i) => { beam.visible = i < game.girders[0] + game.girders[1] + game.girders[2]; });

  for (const b of ultButtons) {
    const left = game.cooldown[b.dataset.ult];
    b.disabled = left > 0;
    const veil = b.querySelector('em');
    veil.style.height = `${(left / ULTS[b.dataset.ult].cool) * 100}%`;
    veil.textContent = left > 0 ? Math.ceil(left) : '';
  }
}

const timer = new THREE.Clock();
const jitter = new THREE.Vector3();
renderer.setAnimationLoop(() => {
  const dt = Math.min(timer.getDelta(), 0.05);
  const power = update(dt);
  updateHud();
  controls.update();
  updateHover();
  sim.shake = Math.max(0, sim.shake - dt * 1.4);
  jitter.set(rand(-1, 1), rand(-1, 1), rand(-1, 1)).multiplyScalar(sim.shake + power * 0.4);
  camera.position.add(jitter);
  composer.render();
  labels.render(scene, camera);
  camera.position.sub(jitter);
});

showMenu();
$('#boot').classList.add('done');
