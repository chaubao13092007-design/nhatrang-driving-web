// Lá rụng cuốn lên sau xe và sỏi/bùn văng khỏi lốp trên hai con đường núi.
import { registerFeature } from '../core/features.js';

const LEAVES = 140, CLODS = 60;
let leaf = null, clod = null, acc = 0;

function pool(THREE, geo, mat, n) {
  const mesh = new THREE.InstancedMesh(geo, mat, n);
  mesh.frustumCulled = false; mesh.castShadow = false; mesh.visible = false; mesh.name = 'ManhVung';
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  const zero = new THREE.Matrix4().makeScale(0, 0, 0);
  for (let i = 0; i < n; i++) mesh.setMatrixAt(i, zero);
  return { mesh, n, cur: 0, live: 0, p: new Float32Array(n * 3), v: new Float32Array(n * 3), life: new Float32Array(n), age: new Float32Array(n), spin: new Float32Array(n * 3), size: new Float32Array(n), floor: new Float32Array(n) };
}

function spawn(P, x, y, z, vx, vy, vz, life, size, floor) {
  const i = P.cur; P.cur = (i + 1) % P.n;
  P.p[i * 3] = x; P.p[i * 3 + 1] = y; P.p[i * 3 + 2] = z;
  P.v[i * 3] = vx; P.v[i * 3 + 1] = vy; P.v[i * 3 + 2] = vz;
  for (let k = 0; k < 3; k++) P.spin[i * 3 + k] = (Math.random() - 0.5) * 14;
  P.life[i] = life; P.age[i] = 0; P.size[i] = size; P.floor[i] = floor;
  P.mesh.visible = true;
}

export const forestDebris = registerFeature({
  id: 'forest-debris',
  order: 145,
  init(ctx) {
    const { THREE } = ctx;
    // lá: 2 nửa gập nhẹ theo gân giữa, đầu nhọn
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, -0.5, -0.24, 0.07, 0, 0, 0, 0.5, 0.24, 0.07, 0.05], 3));
    g.setIndex([0, 1, 2, 0, 2, 3]); g.computeVertexNormals();
    leaf = pool(THREE, g, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85, side: THREE.DoubleSide }), LEAVES);
    const c = new THREE.Color();
    for (let i = 0; i < LEAVES; i++) { const r = Math.random(); leaf.mesh.setColorAt(i, r < 0.55 ? c.setRGB(0.20, 0.105, 0.045) : r < 0.85 ? c.setRGB(0.33, 0.21, 0.06) : c.setRGB(0.10, 0.17, 0.04)); }
    clod = pool(THREE, new THREE.IcosahedronGeometry(0.5, 0), new THREE.MeshStandardMaterial({ color: 0x4a3a2b, roughness: 0.95, flatShading: true }), CLODS);
    this.m = new THREE.Matrix4(); this.q = new THREE.Quaternion(); this.e = new THREE.Euler(); this.s = new THREE.Vector3(); this.t = new THREE.Vector3();
    ctx.scene.add(leaf.mesh, clod.mesh);
    ctx.forestDebris = { leaf, clod };
  },
  update(dt, ctx) {
    if (!leaf || ctx.paused) return;
    const car = ctx.car, M = ctx.map.mountain, v = Math.abs(car.speedMS || 0);
    if (ctx.map.inMountain && M && v > 4) {
      acc += dt;
      if (acc > 0.03) {
        const lv = car.body.linvel(), wet = ctx.weather.wetness, k = Math.min(1, v / 18);
        for (const w of car.wheels) {
          const h = w.grounded && w.hitPoint; if (!h) continue;
          const q = M.f.near(h.x - M.off.x, h.z - M.off.z), e = q.d - q.w;        // > 0: ra khỏi mép nhựa
          const litter = e > -0.9 ? 0.75 : 0.10;                                     // lá dồn ở mép đường, giữa đường lác đác
          if (Math.random() < litter * k * (1 - wet * 0.75)) {
            spawn(leaf, h.x + (Math.random() - 0.5) * 0.7, h.y + 0.05, h.z + (Math.random() - 0.5) * 0.7,
              lv.x * (0.25 + Math.random() * 0.35) + (Math.random() - 0.5) * 2.4, 0.8 + Math.random() * 2.6 * k, lv.z * (0.25 + Math.random() * 0.35) + (Math.random() - 0.5) * 2.4,
              2.2 + Math.random() * 2, 0.05 + Math.random() * 0.05, h.y + 0.012);
          }
          if (e > 0.1 && Math.random() < 0.55 * k) {
            const s = w.front ? 0.35 : 0.1;
            spawn(clod, h.x, h.y + 0.04, h.z, lv.x * s + (Math.random() - 0.5) * 3, 1.2 + Math.random() * 2.8, lv.z * s + (Math.random() - 0.5) * 3,
              0.9 + Math.random() * 0.5, 0.012 + Math.random() * 0.022, h.y);
          }
        }
        acc = 0;
      }
    }
    this.step(leaf, dt, true); this.step(clod, dt, false);
  },
  step(P, dt, air) {
    if (!P.mesh.visible) return;
    let live = 0;
    const drag = air ? Math.exp(-2.6 * dt) : 1, g = air ? 2.4 : 9.81;
    for (let i = 0; i < P.n; i++) {
      if (P.life[i] <= 0) continue;
      const a = i * 3; P.life[i] -= dt; P.age[i] += dt; live++;
      let rest = P.p[a + 1] <= P.floor[i] && P.v[a + 1] <= 0;
      if (rest) { P.p[a + 1] = P.floor[i]; if (!air && P.v[a + 1] < -1) { P.v[a + 1] *= -0.3; P.v[a] *= 0.5; P.v[a + 2] *= 0.5; rest = false; } }
      if (!rest) {
        P.v[a] *= drag; P.v[a + 2] *= drag; P.v[a + 1] = (P.v[a + 1] - g * dt) * (air ? Math.exp(-1.2 * dt) : 1);
        if (air) { P.v[a] += Math.sin(P.age[i] * 7 + i) * 2.2 * dt; P.v[a + 2] += Math.cos(P.age[i] * 6 + i * 2) * 2.2 * dt; }
        for (let k = 0; k < 3; k++) P.p[a + k] += P.v[a + k] * dt;
      }
      const t = P.age[i], fade = Math.min(1, P.life[i] / 0.4);
      if (rest && air) this.e.set(0, P.spin[a + 1], 0); else this.e.set(P.spin[a] * t, P.spin[a + 1] * t, P.spin[a + 2] * t);
      const s = P.life[i] > 0 ? P.size[i] * fade : 0;
      this.m.compose(this.t.set(P.p[a], P.p[a + 1], P.p[a + 2]), this.q.setFromEuler(this.e), this.s.setScalar(s));
      P.mesh.setMatrixAt(i, this.m);
    }
    P.mesh.instanceMatrix.needsUpdate = true;
    if (!live) P.mesh.visible = false;
  },
});
