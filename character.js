// Four procedural crew models. Each returns { body, animate(t, dt, ctx) }.
import * as THREE from 'three';

const std = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, metalness: 0.8, roughness: 0.28, ...extra });
const neon = (color, power = 1.8, extra = {}) =>
  new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power), ...extra });
const holo = (color, opacity) => neon(color, 2, {
  transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
});

function add(parent, geometry, material, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(geometry, material);
  m.position.set(x, y, z);
  m.castShadow = true;
  parent.add(m);
  return m;
}
const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
const cyl = (a, b, h, n = 20) => new THREE.CylinderGeometry(a, b, h, n);
const ring = (r, t, arc = Math.PI * 2) => new THREE.TorusGeometry(r, t, 10, 40, arc);

// ARCHITECT: white twin-wing drone with a holographic projector ring.
function architect() {
  const body = new THREE.Group();
  const white = std('#eef4ff', { metalness: 0.5, roughness: 0.18 });
  const cyan = neon('#22e6ff');
  add(body, new THREE.SphereGeometry(0.34, 28, 18), white).scale.set(0.85, 0.7, 1.6);
  add(body, ring(0.3, 0.03, Math.PI), cyan, 0, 0.03, 0.22).rotation.x = Math.PI / 2;
  const wings = [-1, 1].map((s) => {
    const wing = new THREE.Group();
    add(wing, box(0.95, 0.05, 0.36), white, s * 0.62, 0, -0.05).rotation.y = s * 0.35;
    add(wing, box(0.95, 0.02, 0.05), cyan, s * 0.62, 0.04, 0.13).rotation.y = s * 0.35;
    add(wing, box(0.07, 0.34, 0.24), white, s * 1.08, 0.1, -0.22);
    body.add(wing);
    return wing;
  });
  const projector = add(body, ring(0.75, 0.025), cyan, 0, -0.42, 0);
  projector.rotation.x = Math.PI / 2;
  add(body, new THREE.ConeGeometry(0.72, 0.5, 32, 1, true), holo('#22e6ff', 0.14), 0, -0.45, 0);
  return {
    body,
    animate(t) {
      wings.forEach((w, i) => { w.rotation.z = Math.sin(t * 3) * 0.12 * (i ? 1 : -1); });
      projector.scale.setScalar(1 + Math.sin(t * 4) * 0.08);
    },
  };
}

// FOREMAN: wide yellow treaded rover with an amber beacon and twin claws.
function foreman() {
  const body = new THREE.Group();
  const yellow = std('#f5b800', { metalness: 0.55, roughness: 0.35 });
  const dark = std('#1d2430', { roughness: 0.5 });
  const wheels = [];
  for (const s of [-1, 1]) {
    add(body, box(0.34, 0.36, 1.35), dark, s * 0.68, -0.25, 0);
    for (const z of [-0.5, 0, 0.5]) {
      const wheel = add(body, cyl(0.17, 0.17, 0.4, 8), std('#596579'), s * 0.69, -0.28, z);
      wheel.rotation.z = Math.PI / 2;
      wheels.push(wheel);
    }
  }
  add(body, box(1.05, 0.38, 1.05), yellow, 0, 0.02, 0);
  add(body, box(0.62, 0.34, 0.55), yellow, 0, 0.36, -0.12);
  add(body, box(0.5, 0.13, 0.05), neon('#ffd60a', 1.6), 0, 0.38, 0.18);
  const claws = [-1, 1].map((s) => {
    const arm = new THREE.Group();
    arm.position.set(s * 0.45, 0.14, 0.45);
    add(arm, box(0.13, 0.13, 0.55), dark, 0, 0, 0.22);
    for (const f of [-1, 1]) add(arm, box(0.05, 0.09, 0.26), yellow, f * 0.1, 0, 0.6).rotation.y = -f * 0.3;
    body.add(arm);
    return arm;
  });
  add(body, cyl(0.1, 0.13, 0.08), dark, 0, 0.57, -0.2);
  const lamp = new THREE.Group();
  lamp.position.set(0, 0.68, -0.2);
  add(lamp, new THREE.SphereGeometry(0.11, 14, 10), neon('#ff9d00', 2.6));
  for (const s of [-1, 1]) add(lamp, new THREE.ConeGeometry(0.2, 0.8, 16, 1, true), holo('#ffae00', 0.18), s * 0.45, 0, 0).rotation.z = s * Math.PI / 2;
  body.add(lamp);
  return {
    body,
    animate(t, dt, { moving, working }) {
      lamp.rotation.y += dt * 7;
      if (moving) wheels.forEach((w) => { w.rotation.x += dt * 12; });
      claws.forEach((c, i) => { c.rotation.x = working ? Math.sin(t * 16 + i * 3) * 0.35 : 0; });
    },
  };
}

// BUILDER: orange spider-walker with four jointed legs and a plasma torch.
function builder() {
  const body = new THREE.Group();
  const orange = std('#ff7a1a', { metalness: 0.6 });
  const dark = std('#222a37');
  add(body, new THREE.DodecahedronGeometry(0.38), orange, 0, 0.12, 0).scale.set(1, 0.75, 1.15);
  add(body, new THREE.SphereGeometry(0.1, 12, 8), neon('#ffb070', 2.2), 0, 0.2, 0.42);
  const legs = [[-1, 1], [1, 1], [-1, -1], [1, -1]].map(([sx, sz]) => {
    const leg = new THREE.Group();
    leg.position.set(sx * 0.24, 0.08, sz * 0.24);
    leg.rotation.y = Math.atan2(sx, sz);
    add(leg, box(0.1, 0.1, 0.62), dark, 0, 0.17, 0.27).rotation.x = -0.6;
    add(leg, new THREE.SphereGeometry(0.09, 10, 8), orange, 0, 0.34, 0.54);
    add(leg, cyl(0.06, 0.02, 0.85, 8), orange, 0, -0.06, 0.67).rotation.x = -0.3;
    body.add(leg);
    return leg;
  });
  const torch = new THREE.Group();
  torch.position.set(0, 0.38, 0.12);
  add(torch, box(0.09, 0.09, 0.55), dark, 0, 0.08, 0.24);
  add(torch, cyl(0.06, 0.1, 0.2), orange, 0, 0.08, 0.56).rotation.x = Math.PI / 2;
  const flame = add(torch, new THREE.ConeGeometry(0.08, 0.4, 12), holo('#66c8ff', 0.9), 0, 0.08, 0.86);
  flame.rotation.x = Math.PI / 2;
  body.add(torch);
  return {
    body,
    animate(t, dt, { moving, working }) {
      legs.forEach((leg, i) => { leg.position.y = 0.08 + (moving ? Math.max(0, Math.sin(t * 16 + (i % 3 ? Math.PI : 0))) * 0.16 : 0); });
      flame.visible = working;
      flame.scale.y = 0.7 + Math.random() * 0.8;
      torch.rotation.x = working ? 0.25 + Math.sin(t * 20) * 0.1 : -0.15;
    },
  };
}

// INSPECTOR: tall magenta gyro-sphere with an orbiting scanner ring.
function inspector() {
  const body = new THREE.Group();
  const chrome = std('#c9d4e6', { metalness: 0.95, roughness: 0.15 });
  const magenta = neon('#ff3df0', 2.2);
  add(body, new THREE.SphereGeometry(0.34, 28, 20), std('#7a1f73'), 0, 0.3, 0);
  add(body, new THREE.SphereGeometry(0.13, 16, 12), magenta, 0, 0.34, 0.29);
  add(body, cyl(0.06, 0.16, 0.6), chrome, 0, -0.2, 0);
  add(body, new THREE.OctahedronGeometry(0.17), magenta, 0, -0.62, 0);
  add(body, cyl(0.02, 0.02, 0.5, 6), chrome, 0, 0.82, 0);
  add(body, new THREE.SphereGeometry(0.06, 10, 8), magenta, 0, 1.08, 0);
  const gyroA = add(body, ring(0.52, 0.03), chrome, 0, 0.3, 0);
  const gyroB = add(body, ring(0.63, 0.022), chrome, 0, 0.3, 0);
  const scanner = new THREE.Group();
  scanner.position.y = 0.3;
  add(scanner, ring(0.82, 0.014), magenta).rotation.x = Math.PI / 2;
  add(scanner, box(0.16, 0.12, 0.12), magenta, 0.82, 0, 0);
  body.add(scanner);
  return {
    body,
    animate(t, dt) {
      gyroA.rotation.x += dt * 2.2;
      gyroB.rotation.y += dt * 1.6;
      scanner.rotation.y += dt * 3;
      scanner.position.y = 0.3 + Math.sin(t * 2) * 0.35;
    },
  };
}

export const MODELS = { ARCHITECT: architect, FOREMAN: foreman, BUILDER: builder, INSPECTOR: inspector };
