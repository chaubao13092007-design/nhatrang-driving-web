// Cần gạt mưa: lấy đúng hai cần gạt có sẵn trong mô hình ra khỏi thân xe, cho quét theo mặt kính cong, và nối với lớp nước
// trên kính (src/windshield.js). Phím X đổi nấc: tắt → ngắt quãng → chậm → nhanh. Lái bằng tay cầm (không có nút trống) thì
// tự gạt khi mưa, như xe có cảm biến mưa.
import * as THREE from 'three';
import { registerFeature } from '../core/features.js';
import { ORDER } from '../core/post_chain.js';
import { RainGlass, glassPoint, toGlass } from '../windshield.js';

const MODES = [
  { label: 'TẮT', period: 0 },
  { label: 'NGẮT QUÃNG', period: 1.25, pause: 3.2 },
  { label: 'CHẬM', period: 1.25, pause: 0 },
  { label: 'NHANH', period: 0.85, pause: 0 },
];
const DEG = Math.PI / 180;
// Chốt quay đo từ mô hình (u, v). Lưỡi bên lái của mô hình dài quá khổ kính khi dựng đứng → thu theo bán kính.
const SPEC = [
  { id: 'lai', pivot: [0.527, 0.080], scale: 0.86, sweep: 84 * DEG },
  { id: 'phu', pivot: [0.066, 0.045], scale: 1.0, sweep: 82 * DEG },
];

let glass = null, blades = [], mode = 0, phase = 0, angle01 = 0, wait = 0, hinted = false, swish = null, sky = new THREE.Color();

// Các mảnh rời (nối nhau qua đỉnh trùng vị trí) của lưới, theo thứ tự tam giác
function components(P, I) {
  const id = new Map(), par = [], find = (a) => { while (par[a] !== a) a = par[a] = par[par[a]]; return a; };
  const node = new Int32Array(I.count);
  for (let i = 0; i < I.count; i++) {
    const k = I.getX(i), key = `${Math.round(P.getX(k) * 1e4)},${Math.round(P.getY(k) * 1e4)},${Math.round(P.getZ(k) * 1e4)}`;
    let n = id.get(key);
    if (n === undefined) { n = par.length; par.push(n); id.set(key, n); }
    node[i] = n;
  }
  for (let i = 0; i < I.count; i += 3) { const a = find(node[i]); par[find(node[i + 1])] = a; par[find(node[i + 2])] = a; }
  const out = new Map();
  for (let i = 0; i < I.count; i += 3) { const r = find(node[i]); if (!out.has(r)) out.set(r, []); out.get(r).push(i); }
  return [...out.values()];
}

function extractWipers(car) {
  const wrap = car.modelWrap;
  wrap.updateWorldMatrix(true, true);
  let trim = null;
  wrap.traverse((o) => { if (o.name === 'Vios_Exterior_Trim') trim = o; });
  const g = trim.geometry, P = g.attributes.position, N = g.attributes.normal, UV = g.attributes.uv, I = g.index;
  const M = wrap.matrixWorld.clone().invert().multiply(trim.matrixWorld), NM = new THREE.Matrix3().getNormalMatrix(M), p = new THREE.Vector3(), q = new THREE.Vector3();
  const groups = g.groups.length ? g.groups : [{ start: 0, count: I.count, materialIndex: 0 }];
  const matAt = (t) => (Array.isArray(trim.material) ? trim.material[groups.find((q) => t >= q.start && t < q.start + q.count)?.materialIndex ?? 0] : trim.material);
  const parts = [];
  for (const tris of components(P, I)) {
    const lo = [9, 9, 9], hi = [-9, -9, -9];
    for (const t of tris) for (let k = 0; k < 3; k++) {
      p.fromBufferAttribute(P, I.getX(t + k)).applyMatrix4(M);
      [p.x, p.y, p.z].forEach((c, a) => { lo[a] = Math.min(lo[a], c); hi[a] = Math.max(hi[a], c); });
    }
    if (lo[1] < 0.915 || lo[2] < 1.03 || hi[2] > 1.195 || hi[0] - lo[0] > 1) continue; // không phải vùng cần gạt
    if (hi[1] < 0.943 && hi[0] < 0) continue; // nẹp ca-pô
    parts.push({ tris, u0: lo[0], u1: hi[0], first: tris[0] });
  }
  // cần bên lái nằm sau trong lưới, bắt đầu từ mảnh lưỡi dài có đầu vượt u = 0,3
  const split = Math.min(...parts.filter((c) => c.u1 > 0.15).map((c) => c.first));
  const sets = [parts.filter((c) => c.first >= split && c.u1 !== c.u0 && !(c.u0 > 0.07 && c.u1 < 0.11)), parts.filter((c) => c.first < split || (c.u0 > 0.07 && c.u1 < 0.11))];
  if (!sets[0].length || !sets[1].length) throw new Error('không tách được cần gạt');

  const taken = new Set();
  const out = SPEC.map((spec, s) => {
    const list = sets[s].flatMap((c) => c.tris);
    list.forEach((t) => taken.add(t));
    const n = list.length * 3, loc = new Float32Array(n * 3), nor = new Float32Array(n * 3), uv = new Float32Array(n * 2);
    list.forEach((t, i) => { for (let k = 0; k < 3; k++) {
      const v = I.getX(t + k), j = i * 3 + k;
      toGlass(p.fromBufferAttribute(P, v).applyMatrix4(M), q);
      loc[j * 3] = (q.x - spec.pivot[0]) * spec.scale; loc[j * 3 + 1] = (q.y - spec.pivot[1]) * spec.scale; loc[j * 3 + 2] = q.z;
      if (N) p.fromBufferAttribute(N, v).applyMatrix3(NM).normalize().toArray(nor, j * 3);
      uv[j * 2] = UV.getX(v); uv[j * 2 + 1] = UV.getY(v);
    } });
    // ép lưỡi sát kính: trừ độ hở nhỏ nhất theo từng đoạn bán kính (trong mô hình, chỗ lún chỗ hở vài mm tới 2 cm)
    const B = 16, R = 0.8, base = new Float32Array(B + 1).fill(1);
    for (let j = 0; j < n; j++) { const r = Math.hypot(loc[j * 3], loc[j * 3 + 1]), b = Math.min(B, Math.round((r / R) * B)); base[b] = Math.min(base[b], loc[j * 3 + 2]); }
    const blade0 = s === 0 ? 0.20 : 0.10; // từ bán kính này trở ra mới có lưỡi cao su
    for (let j = 0; j < n; j++) {
      const r = Math.hypot(loc[j * 3], loc[j * 3 + 1]), x = Math.min(B - 1e-3, (r / R) * B), a = Math.floor(x), h0 = base[a] > 0.9 ? 0 : base[a], h1 = base[a + 1] > 0.9 ? h0 : base[a + 1];
      loc[j * 3 + 2] -= (h0 + (h1 - h0) * (x - a) - 0.0015) * Math.min(1, Math.max(0, (r - blade0) / 0.08));
    }
    // hai đầu lưỡi: mảnh dài nhất
    const long = sets[s].reduce((a, c) => (c.u1 - c.u0 > a.u1 - a.u0 ? c : a));
    let a = null, b = null;
    for (const t of long.tris) for (let k = 0; k < 3; k++) {
      toGlass(p.fromBufferAttribute(P, I.getX(t + k)).applyMatrix4(M), q);
      if (!a || q.x > a[0]) a = [q.x, q.y];
      if (!b || q.x < b[0]) b = [q.x, q.y];
    }
    const rel = (e) => [(e[0] - spec.pivot[0]) * spec.scale, (e[1] - spec.pivot[1]) * spec.scale];
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(nor), 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    const mesh = new THREE.Mesh(geo, matAt(list[0]));
    mesh.name = `CanGat_${spec.id}`; mesh.castShadow = true; mesh.receiveShadow = true; mesh.frustumCulled = false;
    mesh.userData.noFarShadow = true;
    wrap.add(mesh);
    return { spec, loc, nor, mesh, a: rel(a), b: rel(b), ang: -1 };
  });
  // bỏ các tam giác đó khỏi lưới thân xe, giữ nguyên nhóm vật liệu
  const keep = [], ng = g.clone();
  ng.clearGroups();
  for (const gr of groups) {
    const start = keep.length;
    for (let t = gr.start; t < Math.min(gr.start + gr.count, I.count); t += 3) if (!taken.has(t)) keep.push(I.getX(t), I.getX(t + 1), I.getX(t + 2));
    if (Array.isArray(trim.material)) ng.addGroup(start, keep.length - start, gr.materialIndex);
  }
  ng.setIndex(P.count > 65535 ? new THREE.Uint32BufferAttribute(keep, 1) : new THREE.Uint16BufferAttribute(keep, 1));
  trim.geometry = ng;
  return out;
}

const _p = new THREE.Vector3();
function pose(b, t) {
  if (Math.abs(t - b.ang) < 1e-4) return;
  b.ang = t;
  const c = Math.cos(t), s = Math.sin(t), P = b.mesh.geometry.attributes.position, N = b.mesh.geometry.attributes.normal, L = b.loc, [pu, pv] = b.spec.pivot;
  // hệ trục kính: eu = +x, ev = dọc kính, en = pháp tuyến
  for (let i = 0; i < P.count; i++) {
    const u = L[i * 3], v = L[i * 3 + 1];
    glassPoint(pu + u * c + v * s, pv - u * s + v * c, L[i * 3 + 2], _p);
    P.setXYZ(i, _p.x, _p.y, _p.z);
    const x = b.nor[i * 3], y = b.nor[i * 3 + 1], z = b.nor[i * 3 + 2];
    const nv = y * 0.48610661 - z * 0.87389952, nn = y * 0.87389952 + z * 0.48610661, x2 = x * c + nv * s, v2 = -x * s + nv * c;
    N.setXYZ(i, x2, v2 * 0.48610661 + nn * 0.87389952, -v2 * 0.87389952 + nn * 0.48610661);
  }
  P.needsUpdate = N.needsUpdate = true;
}

// tiếng cao su quét kính + tiếng "cộp" nhẹ lúc đổi chiều
function makeSwish(ac) {
  const n = Math.floor(ac.sampleRate * 0.55), buf = ac.createBuffer(1, n, ac.sampleRate), d = buf.getChannelData(0);
  let a = 0, b = 0;
  for (let i = 0; i < n; i++) {
    const t = i / n, w = Math.random() * 2 - 1;
    a += (w - a) * 0.22; b += (a - b) * 0.05;
    d[i] = (a - b) * Math.sin(Math.PI * t) ** 1.4 * 0.7 + Math.sin(i * 0.034) * Math.exp(-((i - n * 0.94) ** 2) / (2 * 260 ** 2)) * 0.5;
  }
  return buf;
}

registerFeature({
  id: 'wipers',
  order: 40,
  init(ctx) {
    blades = extractWipers(ctx.car);
    blades.forEach((b) => pose(b, 0));
    glass = new RainGlass({ renderer: ctx.renderer, postfx: ctx.postfx, car: ctx.car });
    ctx.postfx.chain.add('kinh-uot', ORDER.TAA + 20, glass.pass, 'kính ướt');
    ctx.wipers = { get mode() { return mode; }, set(m) { mode = m; }, glass, blades };
    ctx.keymap.on('wiper', () => {
      mode = (mode + 1) % MODES.length;
      wait = 0;
      ctx.hud.showToast(`Gạt mưa: ${MODES[mode].label}`, 1600);
    });
  },
  update(dt, ctx) {
    if (ctx.paused || !glass) return;
    const w = ctx.weather, rain = w.rainIntensity, pad = !!ctx.gamepad?.connected;
    const auto = pad && mode === 0 && rain > 0.05 ? (rain > 0.85 ? 3 : rain > 0.4 ? 2 : 1) : 0;
    const M = MODES[mode || auto], on = M.period > 0;
    if (rain > 0.3 && mode === 0 && !auto && !hinted && ctx.camMode === 'Cockpit') { hinted = true; ctx.hud.showToast('Trời mưa: bấm X để gạt nước', 3200); }

    const prev = angle01;
    if (wait > 0) wait -= dt * (1 + Math.abs(ctx.car.speedMS) * 0.05); // chạy nhanh thì nghỉ ngắn lại
    else if (on || phase > 0) { // tắt giữa chừng vẫn quét nốt về chỗ nằm
      const half = Math.floor(phase * 2);
      phase += dt / (M.period || 1.25);
      if (Math.floor(phase * 2) !== half || phase - dt / (M.period || 1.25) <= 0) {
        const a = ctx.audio;
        if (a?.started && a.ctx && ctx.camMode === 'Cockpit') a._playBuf(swish ||= makeSwish(a.ctx), rain > 0.05 ? 0.10 : 0.16, 0.06);
      }
      if (phase >= 1) { phase = on && !M.pause ? phase - 1 : 0; wait = on ? M.pause || 0 : 0; }
    }
    angle01 = 0.5 - 0.5 * Math.cos(phase * 2 * Math.PI);

    const visible = ctx.camMode === 'Cockpit' && !ctx.player?.active;
    sky.copy(ctx.scene.fog?.color || sky.setRGB(0.7, 0.75, 0.8)).multiplyScalar(ctx.map._isNight ? 0.5 : 1.0);
    glass.update(dt, rain, ctx.car.speedMS, visible, sky);
    if (angle01 !== prev) {
      if (glass.active) glass.wipeSweep(blades.map((b) => ({ pivot: b.spec.pivot, a: b.a, b: b.b, from: prev * b.spec.sweep, to: angle01 * b.spec.sweep })));
      if (ctx.camMode !== 'ChaseFar' || on) blades.forEach((b) => pose(b, angle01 * b.spec.sweep));
    }
  },
});
