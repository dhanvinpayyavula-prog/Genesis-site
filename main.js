// GENESIS-SITE · Autonomous AI Construction Crew simulator
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { CSS2DRenderer, CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

/* ───────────────────────── Config ───────────────────────── */
const DEPOT = new THREE.Vector3(-14, 0, 6);
const SITE = new THREE.Vector3(2, 0, 0);
const FLOORS = 8;
const FLOOR_H = 1.7;
const MAX_STOCK = 24;
const QUAKE_TIME = 7;
const SHORTAGE_TIME = 20;

const ROLES = [
  { id: 'ARCHITECT', color: '#22e6ff', speed: 4.6 },
  { id: 'FOREMAN', color: '#ffd60a', speed: 5.0 },
  { id: 'BUILDER-01', color: '#ff7a1a', speed: 5.8 },
  { id: 'INSPECTOR', color: '#ff3df0', speed: 4.3 },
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
host.appendChild(renderer.domElement);

const labels = new CSS2DRenderer();
Object.assign(labels.domElement.style, { position: 'absolute', inset: '0', pointerEvents: 'none' });
host.appendChild(labels.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color('#061326');
scene.fog = new THREE.Fog('#061326', 55, 120);

const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 300);
camera.position.set(17, 19, 30);

const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(-2, 5, 0);
controls.enableDamping = true;
controls.maxPolarAngle = Math.PI * 0.48;
controls.minDistance = 10;
controls.maxDistance = 80;

const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
composer.addPass(new UnrealBloomPass(new THREE.Vector2(1, 1), 0.65, 0.4, 0.55));
composer.addPass(new OutputPass());

function resize() {
  const w = innerWidth, h = innerHeight;
  renderer.setSize(w, h);
  composer.setSize(w, h);
  labels.setSize(w, h);
  camera.aspect = w / h;
  // Shift the view so the site is centred in the space the HUD leaves free.
  if (w > 800) camera.setViewOffset(w, h, 170, 0, w, h);
  else camera.setViewOffset(w, h, 0, h * 0.12, w, h);
  camera.fov = w > 800 ? 45 : 62;
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize);
resize();

/* ───────────────────────── Lights ───────────────────────── */
scene.add(new THREE.HemisphereLight('#8ec5ff', '#0a1830', 0.9));
const sun = new THREE.DirectionalLight('#fff1d6', 2.4);
sun.position.set(18, 30, 14);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -30, right: 30, top: 30, bottom: -30, near: 1, far: 90 });
sun.shadow.bias = -0.0004;
scene.add(sun);

/* ───────────────────────── Terrain ───────────────────────── */
mesh(new THREE.PlaneGeometry(200, 200), std('#0b2344', { roughness: 0.95, metalness: 0 }), { cast: false, parent: scene })
  .rotation.x = -Math.PI / 2;

function grid(size, divisions, color, opacity, y) {
  const g = new THREE.GridHelper(size, divisions, color, color);
  Object.assign(g.material, { transparent: true, opacity, depthWrite: false });
  g.position.y = y;
  scene.add(g);
}
grid(80, 80, '#2b6cb0', 0.22, 0.01);
grid(80, 16, '#58b7ff', 0.45, 0.02);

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
mesh(new THREE.BoxGeometry(7.4, 0.4, 7.4), std('#3b4d66', { roughness: 0.9 }), { x: SITE.x, y: 0.2, z: SITE.z, parent: scene });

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
const depotStack = Array.from({ length: MAX_STOCK }, (_, i) => {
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
  color: '#22e6ff', transparent: true, opacity: 0.05, depthWrite: false, blending: THREE.AdditiveBlending,
});
const wireMat = new THREE.LineBasicMaterial({ color: '#35d8ff', transparent: true, opacity: 0.4 });
const members = [];

function addMember(floor, type, size, position) {
  const geo = new THREE.BoxGeometry(...size);
  const ghost = new THREE.Group();
  ghost.add(new THREE.Mesh(geo, ghostMat), new THREE.LineSegments(new THREE.EdgesGeometry(geo), wireMat));
  const solidMat = std('#c4d8f2', { metalness: 0.4, roughness: 0.35, emissive: '#ff6a00', emissiveIntensity: 0 });
  const solid = mesh(geo, solidMat);
  solid.visible = false;
  ghost.position.copy(position);
  solid.position.copy(position);
  tower.add(ghost, solid);
  members.push({ floor, type, ghost, solid, built: false, owner: null });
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
const spire = mesh(new THREE.CylinderGeometry(0.03, 0.14, 3, 8), std('#22e6ff', { emissive: '#22e6ff', emissiveIntensity: 2 }), {
  y: FLOORS * FLOOR_H + 1.5, parent: tower,
});
spire.visible = false;

const buildOrder = []; // newest last, so a quake can shake loose recent work

/* ───────────────────────── Particles ───────────────────────── */
const SPARKS = 900;
const sparkPos = new Float32Array(SPARKS * 3).fill(-100);
const sparkVel = Array.from({ length: SPARKS }, () => new THREE.Vector3());
const sparkLife = new Float32Array(SPARKS);
let sparkCursor = 0;
const sparkGeo = new THREE.BufferGeometry();
sparkGeo.setAttribute('position', new THREE.BufferAttribute(sparkPos, 3));
const sparks = new THREE.Points(sparkGeo, new THREE.PointsMaterial({
  color: '#ffc15a', size: 0.13, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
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

/* ───────────────────────── Simulation state ───────────────────────── */
const sim = {
  speed: 1, clock: 0, stock: MAX_STOCK, delivery: 0, shortage: 0, quake: 0,
  stress: 4, chatter: 3, done: 0, warned: false,
};

/* ───────────────────────── Radio log ───────────────────────── */
const logEl = $('#log');
function say(who, text) {
  const role = ROLES.find((r) => r.id === who);
  const li = document.createElement('li');
  if (role) li.style.setProperty('--c', role.color);
  const m = String(Math.floor(sim.clock / 60)).padStart(2, '0');
  const s = String(Math.floor(sim.clock % 60)).padStart(2, '0');
  li.innerHTML = '<time></time><b></b> <span></span>';
  li.children[0].textContent = `T+${m}:${s}`;
  li.children[1].textContent = `${who}:`;
  li.children[2].textContent = text;
  logEl.appendChild(li);
  while (logEl.children.length > 60) logEl.firstChild.remove();
  logEl.scrollTop = logEl.scrollHeight;
}

// Queued lines give debates a natural back-and-forth rhythm (in sim seconds).
const radioQueue = [];
function dialogue(lines) {
  lines.forEach(([who, text], i) => radioQueue.push({ at: sim.clock + i * 1.3, who, text }));
}

const builtCount = () => members.filter((m) => m.built).length;
const currentFloor = () => Math.min(FLOORS, (members.find((m) => !m.built)?.floor ?? FLOORS - 1) + 1);
const pct = (v) => `${Math.round(v)}%`;

const DEBATES = [
  () => [['ARCHITECT', `Level ${currentFloor()} geometry holds. I want the taper exactly as drawn.`],
         ['FOREMAN', `Drawings don't lift steel. Depot's at ${sim.stock}/${MAX_STOCK}.`],
         ['INSPECTOR', `Stress reads ${pct(sim.stress)}. Within tolerance, for now.`]],
  () => [['BUILDER-01', 'Can we skip the second weld pass? Saves a full second per joint.'],
         ['INSPECTOR', `Denied. Stress is ${pct(sim.stress)} and I'd like it to stay there.`],
         ['FOREMAN', 'Two passes. End of debate.']],
  () => [['FOREMAN', `Bottleneck check: ${sim.stock < 8 ? 'depot is running thin' : 'haul distance, not steel'}.`],
         ['ARCHITECT', 'I could reroute crew closer to the east face.'],
         ['BUILDER-01', 'Or I just fly faster.']],
  () => [['INSPECTOR', `Ultrasonic scan of ${builtCount()} members: joint load ${pct(sim.stress * 1.3)} of rated.`],
         ['ARCHITECT', 'Columns first on every floor keeps that number honest.']],
];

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

    const shell = std('#dfe8f5', { roughness: 0.35 });
    const paint = std(role.color, { emissive: role.color, emissiveIntensity: 0.25 });
    const glow = new THREE.MeshBasicMaterial({ color: role.color });
    mesh(new THREE.CapsuleGeometry(0.38, 0.35, 6, 16), shell, { parent: this.group });
    mesh(new THREE.CylinderGeometry(0.4, 0.4, 0.2, 20), paint, { parent: this.group });
    mesh(new THREE.BoxGeometry(0.46, 0.14, 0.1), glow, { y: 0.28, z: 0.36, parent: this.group });
    for (const s of [-1, 1]) mesh(new THREE.BoxGeometry(0.13, 0.55, 0.18), paint, { x: s * 0.52, y: -0.05, parent: this.group });
    this.thruster = mesh(new THREE.ConeGeometry(0.2, 0.45, 12, 1, true), new THREE.MeshBasicMaterial({
      color: role.color, transparent: true, opacity: 0.6, depthWrite: false, side: THREE.DoubleSide,
    }), { y: -0.75, cast: false, parent: this.group });
    this.thruster.rotation.x = Math.PI;

    this.beacon = mesh(new THREE.SphereGeometry(0.13, 16, 12), glow, { y: 0.85, parent: this.group });
    this.light = new THREE.PointLight(role.color, 6, 6, 2);
    this.light.position.y = 0.9;
    this.cargo = iBeam(2.4, rawSteel);
    this.cargo.position.set(0, -0.15, 0.55);
    this.cargo.visible = false;
    const label = tag(role.id, role.color);
    label.position.y = 1.45;
    this.group.add(this.light, this.cargo, label);
    scene.add(this.group);

    const li = document.createElement('li');
    li.style.setProperty('--c', role.color);
    li.innerHTML = `<span class="dot"></span><b>${role.id}</b><span>starting</span>`;
    $('#crew').appendChild(li);
    this.statusEl = li.lastElementChild;
  }

  status(text) {
    if (this.statusEl.textContent !== text) this.statusEl.textContent = text;
  }

  // Eased flight toward a point; returns true on arrival.
  moveTo(point, dt) {
    const delta = point.clone().sub(this.group.position);
    const dist = delta.length();
    if (dist < 0.08) return true;
    const speed = this.speed * clamp(dist / 2, 0.25, 1);
    this.group.position.addScaledVector(delta.normalize(), Math.min(dist, speed * dt));
    this.face(point, dt);
    return false;
  }

  face(point, dt) {
    const yaw = Math.atan2(point.x - this.group.position.x, point.z - this.group.position.z);
    const diff = Math.atan2(Math.sin(yaw - this.group.rotation.y), Math.cos(yaw - this.group.rotation.y));
    this.group.rotation.y += diff * Math.min(1, dt * 8);
  }

  claimJob() {
    const job = members.find((m) => !m.built && !m.owner);
    if (job) job.owner = this;
    return job;
  }

  // A member may be welded once everything that supports it is in place.
  supported(job) {
    return members.every((m) => m.built || m.floor > job.floor ||
      (m.floor === job.floor && (job.type === 'column' || m.type === 'beam')));
  }

  workPoint(job) {
    const p = job.solid.position.clone().add(tower.position);
    const out = new THREE.Vector3(job.solid.position.x, 0, job.solid.position.z);
    if (out.lengthSq() < 0.01) out.set(0, 0, 1);
    return p.addScaledVector(out.normalize(), 1);
  }

  update(dt) {
    const bob = Math.sin(sim.clock * 3 + this.index * 1.7) * 0.05;
    this.beacon.scale.setScalar(1 + 0.3 * Math.sin(sim.clock * 6 + this.index));
    this.thruster.scale.y = rand(0.7, 1.2);

    switch (this.state) {
      case 'toDepot': {
        this.target.set(DEPOT.x + 2.2, 1 + bob, DEPOT.z - 2.4 + this.index * 1.4);
        this.status('flying to depot');
        if (this.moveTo(this.target, dt)) this.state = 'waiting';
        break;
      }
      case 'waiting': {
        this.group.position.y = 1 + bob;
        if (!this.job) this.job = this.claimJob();
        if (!this.job) { this.status('standing by'); break; }
        if (sim.stock < 1) { this.status('⚠ waiting for steel'); break; }
        sim.stock--;
        this.timer = 0.8;
        this.state = 'loading';
        break;
      }
      case 'loading': {
        this.status('picking up beam');
        this.face(DEPOT, dt);
        this.timer -= dt;
        this.group.position.y = 1 - Math.sin(clamp(this.timer / 0.8, 0, 1) * Math.PI) * 0.35;
        if (this.timer <= 0) { this.cargo.visible = true; this.state = 'toSite'; }
        break;
      }
      case 'toSite': {
        this.status(`hauling to level ${this.job.floor + 1}`);
        const goal = this.workPoint(this.job);
        // Climb first and cross high, so bots clear finished floors.
        const flat = Math.hypot(goal.x - this.group.position.x, goal.z - this.group.position.z);
        if (flat > 4.5) goal.y += 1.5;
        if (this.moveTo(goal, dt) && flat < 0.2) { this.timer = 2.2; this.state = 'welding'; }
        break;
      }
      case 'welding': {
        const joint = this.job.solid.position.clone().add(tower.position);
        this.face(joint, dt);
        if (!this.supported(this.job)) { this.status('holding for supports'); break; }
        this.status(`welding ${this.job.type}`);
        this.timer -= dt;
        emitSparks(joint, Math.random() < 0.7 ? 3 : 0);
        this.light.intensity = rand(8, 30);
        // Ghost hands over to a solid girder that grows in while still glowing hot.
        const k = clamp(1 - this.timer / 2.2, 0.02, 1);
        this.job.solid.visible = true;
        this.job.solid.scale.setScalar(1);
        this.job.solid.scale[this.job.type === 'column' ? 'y' : this.job.solid.geometry.parameters.width > 1 ? 'x' : 'z'] = k;
        this.job.solid.material.emissiveIntensity = 1.6;
        this.cargo.visible = k < 0.5;
        if (this.timer <= 0) this.finish();
        break;
      }
    }
  }

  finish() {
    const job = this.job;
    job.built = true;
    job.owner = null;
    job.ghost.visible = false;
    buildOrder.push(job);
    this.job = null;
    this.light.intensity = 6;
    this.state = 'toDepot';
    if (members.filter((m) => m.floor === job.floor).every((m) => m.built)) {
      dialogue([['INSPECTOR', `Level ${job.floor + 1} of ${FLOORS} signed off. Stress ${pct(sim.stress)}.`],
                ['FOREMAN', job.floor + 1 < FLOORS ? 'Good work. Next deck, move it.' : 'That is the top. Hard hats off!']]);
    } else if (Math.random() < 0.12) {
      say(this.id, pick([`${job.type} seated and welded.`, 'Joint is clean. Heading back.', `Level ${job.floor + 1} ${job.type} locked in.`]));
    }
  }

  abort(job) {
    if (this.job !== job) return;
    this.job = null;
    this.cargo.visible = false;
    this.light.intensity = 6;
    this.state = 'toDepot';
  }
}

const bots = ROLES.map((role, i) => new Bot(role, i));

/* ───────────────────────── Events ───────────────────────── */
const alertEl = $('#alert');
const debris = [];

function shakeLoose() {
  const count = Math.min(3, Math.floor(buildOrder.length / 6));
  const lost = buildOrder.splice(buildOrder.length - count, count);
  if (!lost.length) {
    say('INSPECTOR', 'Frame is low and stable. Nothing shook loose.');
    return;
  }
  // Release any claimed jobs that depended on the fallen steel.
  for (const bot of bots) {
    if (!bot.job) continue;
    const job = bot.job;
    job.solid.visible = false;
    job.owner = null;
    if (['loading', 'toSite', 'welding'].includes(bot.state)) sim.stock = Math.min(MAX_STOCK, sim.stock + 1);
    bot.abort(job);
  }
  for (const m of lost) {
    m.built = false;
    m.solid.visible = false;
    m.ghost.visible = true;
    const piece = m.solid.clone();
    piece.material = m.solid.material.clone();
    piece.material.emissive.set('#ff2030');
    piece.material.emissiveIntensity = 1.2;
    piece.visible = true;
    piece.position.add(tower.position);
    scene.add(piece);
    debris.push({ piece, vel: new THREE.Vector3(rand(-3, 3), rand(1, 3), rand(-3, 3)), spin: rand(-4, 4), life: 3.5 });
    emitSparks(piece.position, 40);
  }
  dialogue([['INSPECTOR', `FAILURE: ${lost.length} member(s) sheared off. Re-queuing.`],
            ['ARCHITECT', 'The blueprint survives. Rebuild from the ghost frame.']]);
}

function startQuake() {
  if (sim.quake > 0) return;
  sim.quake = QUAKE_TIME;
  sim.warned = false;
  $('#btn-quake').disabled = true;
  radioQueue.length = 0;
  say('SITE', '⚠ SEISMIC EVENT · magnitude 6.4 stress test');
  dialogue([['FOREMAN', 'BRACE! Everyone clear of the frame!'],
            ['INSPECTOR', 'Stress climbing fast. Watching the newest welds.'],
            ['ARCHITECT', `Design sway allows for this. Level ${currentFloor()} is the weak point.`]]);
}

function startShortage() {
  if (sim.shortage > 0) return;
  sim.shortage = SHORTAGE_TIME;
  sim.stock = Math.min(sim.stock, 2);
  $('#btn-supply').disabled = true;
  radioQueue.length = 0;
  say('SITE', '⚠ SUPPLY CHAIN ALERT · steel convoy delayed');
  dialogue([['FOREMAN', `We are down to ${sim.stock} beams. Ration them.`],
            ['BUILDER-01', 'I vote we finish columns and idle the rest.'],
            ['ARCHITECT', 'Agreed. Never leave a floor half braced.'],
            ['INSPECTOR', `Holding at ${pct(sim.stress)} stress. No shortcuts to save steel.`]]);
}

$('#btn-quake').addEventListener('click', startQuake);
$('#btn-supply').addEventListener('click', startShortage);
$('#btn-speed').addEventListener('click', (e) => {
  sim.speed = sim.speed === 1 ? 2 : 1;
  e.currentTarget.setAttribute('aria-pressed', sim.speed === 2);
  say('FOREMAN', sim.speed === 2 ? 'Double time, crew!' : 'Back to normal pace.');
});

/* ───────────────────────── Update loop ───────────────────────── */
function resetSite() {
  for (const m of members) {
    m.built = false;
    m.owner = null;
    m.solid.visible = false;
    m.ghost.visible = true;
  }
  buildOrder.length = 0;
  spire.visible = false;
  sim.done = 0;
  say('ARCHITECT', 'Loading a fresh blueprint. Let us build it again.');
}

function update(dt) {
  sim.clock += dt;

  // Supply: steady deliveries unless the convoy is delayed.
  if (sim.shortage > 0) {
    sim.shortage -= dt;
    if (sim.shortage <= 0) {
      sim.stock = MAX_STOCK;
      $('#btn-supply').disabled = false;
      say('FOREMAN', 'Convoy is in! Depot restocked. Back to work.');
    }
  } else if ((sim.delivery += dt) > 1.6) {
    sim.delivery = 0;
    sim.stock = Math.min(MAX_STOCK, sim.stock + 1);
  }

  // Earthquake: sway grows and fades over the event.
  let shake = 0;
  if (sim.quake > 0) {
    sim.quake -= dt;
    shake = Math.sin(clamp(1 - sim.quake / QUAKE_TIME, 0, 1) * Math.PI);
    if (sim.quake < QUAKE_TIME / 2 && !sim.warned) { sim.warned = true; shakeLoose(); }
    if (sim.quake <= 0) {
      $('#btn-quake').disabled = false;
      say('INSPECTOR', 'Shaking has stopped. Structure re-certified, resume work.');
    }
  }
  tower.rotation.z = Math.sin(sim.clock * 14) * 0.025 * shake;
  tower.rotation.x = Math.cos(sim.clock * 11) * 0.018 * shake;

  const height = builtCount() / members.length;
  const goal = 4 + height * 34 + shake * 55 + (sim.shortage > 0 ? 5 : 0) + Math.sin(sim.clock * 1.3) * 2;
  sim.stress += (clamp(goal, 0, 99) - sim.stress) * Math.min(1, dt * 2);

  for (const bot of bots) bot.update(dt);
  for (const m of members) {
    if (m.built) {
      const mat = m.solid.material;
      mat.emissiveIntensity = Math.max(0.06, mat.emissiveIntensity - dt * 0.8);
      mat.emissive.set(mat.emissiveIntensity > 0.1 ? '#ff6a00' : '#7fb4ff');
    }
  }

  for (let i = debris.length - 1; i >= 0; i--) {
    const d = debris[i];
    d.life -= dt;
    d.vel.y -= 9.8 * dt;
    d.piece.position.addScaledVector(d.vel, dt);
    if (d.piece.position.y < 0.3) { d.piece.position.y = 0.3; d.vel.multiplyScalar(0.6); d.vel.y = Math.abs(d.vel.y) * 0.3; d.spin *= 0.8; }
    d.piece.rotation.x += d.spin * dt;
    d.piece.rotation.z += d.spin * dt * 0.6;
    if (d.life <= 0) { scene.remove(d.piece); d.piece.material.dispose(); debris.splice(i, 1); }
  }

  updateSparks(dt);

  // Radio
  while (radioQueue.length && radioQueue[0].at <= sim.clock) {
    const line = radioQueue.shift();
    say(line.who, line.text);
  }
  if ((sim.chatter -= dt) <= 0 && !radioQueue.length && sim.quake <= 0) {
    sim.chatter = rand(7, 11);
    dialogue(pick(DEBATES)());
  }

  // Completion, then loop for an endless demo.
  if (builtCount() === members.length) {
    if (!sim.done) {
      spire.visible = true;
      dialogue([['ARCHITECT', 'GENESIS tower complete. It matches the blueprint.'],
                ['INSPECTOR', `Final stress ${pct(sim.stress)}. Certified.`]]);
    }
    if ((sim.done += dt) > 14) resetSite();
  }
}

function meter(id, value, text, color) {
  $(`#out-${id}`).textContent = text;
  const bar = $(`#bar-${id}`);
  bar.style.width = `${value}%`;
  bar.style.background = color;
}

function updateHud() {
  const progress = (builtCount() / members.length) * 100;
  meter('progress', progress, `${pct(progress)} · ${builtCount()}/${members.length}`, 'var(--cyan)');
  meter('stress', sim.stress, pct(sim.stress), sim.stress > 65 ? 'var(--danger)' : sim.stress > 40 ? 'var(--yellow)' : '#3ddc97');
  meter('stock', (sim.stock / MAX_STOCK) * 100, `${sim.stock}/${MAX_STOCK}`, sim.stock < 6 ? 'var(--danger)' : 'var(--orange)');
  depotStack.forEach((beam, i) => { beam.visible = i < sim.stock; });

  const message = sim.quake > 0 ? '⚠ EARTHQUAKE STRESS TEST'
    : sim.shortage > 0 ? `⚠ SUPPLY SHORTAGE · ${Math.ceil(sim.shortage)}s` : '';
  if (alertEl.textContent !== message) alertEl.textContent = message;
  alertEl.classList.toggle('show', Boolean(message));
}

const timer = new THREE.Clock();
const jitter = new THREE.Vector3();
renderer.setAnimationLoop(() => {
  // Clamp long frames (tab switches); 2x runs two steps so physics stays stable.
  const dt = Math.min(timer.getDelta(), 0.05);
  for (let i = 0; i < sim.speed; i++) update(dt);
  updateHud();
  controls.update();

  const strength = sim.quake > 0 ? Math.sin(clamp(1 - sim.quake / QUAKE_TIME, 0, 1) * Math.PI) * 0.3 : 0;
  jitter.set(rand(-1, 1), rand(-1, 1), rand(-1, 1)).multiplyScalar(strength);
  camera.position.add(jitter);
  composer.render();
  labels.render(scene, camera);
  camera.position.sub(jitter);
});

$('#boot').classList.add('done');
say('FOREMAN', 'Crew online. Blueprint is projected, depot is full. Build!');
say('ARCHITECT', `${members.length} steel members across ${FLOORS} levels. Columns first.`);
