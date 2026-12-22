// Cần gạt mưa: lấy đúng hai cần gạt có sẵn trong mô hình ra khỏi thân xe, cho quét theo mặt kính cong, và nối với lớp nước
// trên kính (src/windshield.js). Phím X đổi nấc: tắt → ngắt quãng → chậm → nhanh. Lái bằng tay cầm (không có nút trống) thì
// tự gạt khi mưa, như xe có cảm biến mưa.
import * as THREE from 'three';
import { registerFeature } from '../core/features.js';
import { ORDER } from '../core/post_chain.js';
import { components, materialAt, removeTriangles } from '../core/mesh_parts.js';
import { RainGlass, GlassSurface, VIOS_GLASS, frontGlass, toGlass } from '../windshield.js';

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

// Xe khác Vios: cần gạt dựng sẵn bằng hình khối theo mặt kính đã khớp. Số theo tỉ lệ nửa rộng (u) và chiều cao kính (v)
const RACE = {
  gt_v8: [{ id: 'lai', u: 0.66, v: 0.0, len: 0.86, sweep: 86 * DEG, side: 1 }, { id: 'phu', u: -0.06, v: 0.0, len: 0.80, sweep: 82 * DEG, side: 1 }],
  supercar_gt: [{ id: 'giua', u: 0.10, v: 0.0, len: 0.92, sweep: 118 * DEG, side: 1 }],
};
const sets = new Map(); // specId → { glass, blades }

function buildWipers(car, S, list) {
  const metal = new THREE.MeshStandardMaterial({ color: 0x0b0c0d, roughness: 0.45, metalness: 0.4 });
  metal.name = 'CanGat';
  return list.map((q) => {
    const pu = q.u * S.uMax, pv = q.v * S.vMax - 0.03, L = Math.min(q.len * (S.vMax + 0.03), pu + S.uMax * 0.93), loc = [], nor = [], uv = [];
    const lift = 5 * DEG, cs = Math.cos(lift), sn = Math.sin(lift); // lúc nằm hơi chếch lên cho khỏi lấn nắp ca-pô
    // hộp thuôn dọc bán kính: r0→r1, bề ngang w0→w1, độ cao h, dày t, lệch ngang o
    const bar = (r0, r1, w0, w1, h0, h1, t, o = 0, seg = 10) => {
      for (let i = 0; i < seg; i++) {
        const A = i / seg, B = (i + 1) / seg, at = (k, sx, sy) => { const r = r0 + (r1 - r0) * k, w = (w0 + (w1 - w0) * k) / 2 * sx + o, h = h0 + (h1 - h0) * k + (sy > 0 ? t : 0); return [-(r * cs - w * sn), r * sn + w * cs, h]; };
        const quad = (a, b, c, d, n) => { for (const p of [a, b, c, a, c, d]) { loc.push(...p); nor.push(...n); uv.push(0, 0); } };
        const nm = (x, y, z) => [x, y * S.ev.y + z * S.en.y, y * S.ev.z + z * S.en.z];
        quad(at(A, -1, 1), at(A, 1, 1), at(B, 1, 1), at(B, -1, 1), nm(0, 0, 1));
        quad(at(A, 1, 1), at(A, 1, -1), at(B, 1, -1), at(B, 1, 1), nm(0, 1, 0));
        quad(at(A, -1, -1), at(A, -1, 1), at(B, -1, 1), at(B, -1, -1), nm(0, -1, 0));
      }
    };
    const r0 = L * 0.24;
    bar(-0.025, 0.05, 0.036, 0.030, 0.006, 0.010, 0.018, 0, 2);       // chụp chốt
    bar(0.03, L * 0.62, 0.020, 0.010, 0.012, 0.017, 0.009);            // cần
    bar(r0, L, 0.011, 0.007, 0.0085, 0.0085, 0.008);                   // gọng lưỡi
    bar(r0, L, 0.0035, 0.0035, 0.0008, 0.0008, 0.009);                 // cao su chạm kính
    const n = loc.length / 3, geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(nor), 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(uv), 2));
    const mesh = new THREE.Mesh(geo, metal); metal.side = THREE.DoubleSide;
    mesh.name = `CanGat_${q.id}`; mesh.castShadow = true; mesh.receiveShadow = true; mesh.frustumCulled = false; mesh.userData.noFarShadow = true;
    car.modelWrap.add(mesh);
    return { S, spec: { id: q.id, pivot: [pu, pv], sweep: q.sweep - lift }, loc: new Float32Array(loc), nor: new Float32Array(nor), mesh, a: [-r0 * cs, r0 * sn], b: [-L * cs, L * sn], ang: -1 };
  });
}

function setFor(car, ctx) {
  const id = car.specId || 'vios';
  if (sets.has(id)) return sets.get(id);
  let e = { glass: null, blades: [] };
  try {
    const tris = frontGlass(car.modelWrap, (o) => o.material?.name === 'SC_Glass');
    if (tris.length < 90) throw new Error('không thấy kính trước');
    const S = GlassSurface.fit(tris);
    if (S.err > 0.03) console.warn(`[gạt mưa] ${id}: mặt kính khớp lệch ${(S.err * 1000).toFixed(0)} mm`);
    e.blades = buildWipers(car, S, RACE[id] || RACE.gt_v8); e.blades.forEach((b) => pose(b, 0));
    e.glass = new RainGlass({ renderer: ctx.renderer, postfx: ctx.postfx, car, surface: S, tris });
    ctx.postfx.chain.add('kinh-uot-' + id, ORDER.TAA + 20, e.glass.pass, 'kính ướt');
  } catch (err) { console.warn('[gạt mưa]', id, err); }
  sets.set(id, e);
  return e;
}

let glass = null, blades = [], mode = 0, phase = 0, angle01 = 0, wait = 0, hinted = false, swish = null, sky = new THREE.Color();

function extractWipers(car) {
  const wrap = car.modelWrap;
  wrap.updateWorldMatrix(true, true);
  let trim = null;
  wrap.traverse((o) => { if (o.name === 'Vios_Exterior_Trim') trim = o; });
  const g = trim.geometry, P = g.attributes.position, N = g.attributes.normal, UV = g.attributes.uv, I = g.index;
  const M = wrap.matrixWorld.clone().invert().multiply(trim.matrixWorld), NM = new THREE.Matrix3().getNormalMatrix(M), p = new THREE.Vector3(), q = new THREE.Vector3();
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
    const mesh = new THREE.Mesh(geo, materialAt(trim, list[0]));
    mesh.name = `CanGat_${spec.id}`; mesh.castShadow = true; mesh.receiveShadow = true; mesh.frustumCulled = false;
    mesh.userData.noFarShadow = true;
    wrap.add(mesh);
    return { spec, loc, nor, mesh, a: rel(a), b: rel(b), ang: -1 };
  });
  removeTriangles(trim, taken);
  return out;
}

const _p = new THREE.Vector3();
function pose(b, t) {
  if (Math.abs(t - b.ang) < 1e-4) return;
  b.ang = t;
  const S = b.S || VIOS_GLASS, ey = S.ev.y, ez = -S.ev.z, c = Math.cos(t), s = Math.sin(t), P = b.mesh.geometry.attributes.position, N = b.mesh.geometry.attributes.normal, L = b.loc, [pu, pv] = b.spec.pivot;
  // hệ trục kính: eu = +x, ev = dọc kính, en = pháp tuyến
  for (let i = 0; i < P.count; i++) {
    const u = L[i * 3], v = L[i * 3 + 1];
    S.point(pu + u * c + v * s, pv - u * s + v * c, L[i * 3 + 2], _p);
    P.setXYZ(i, _p.x, _p.y, _p.z);
    const x = b.nor[i * 3], y = b.nor[i * 3 + 1], z = b.nor[i * 3 + 2];
    const nv = y * ey - z * ez, nn = y * ez + z * ey, x2 = x * c + nv * s, v2 = -x * s + nv * c;
    N.setXYZ(i, x2, v2 * ey + nn * ez, -v2 * ez + nn * ey);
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
    sets.set('vios', { glass, blades });
    ctx.wipers = { get mode() { return mode; }, set(m) { mode = m; }, get glass() { return glass; }, get blades() { return blades; } };
    ctx.keymap.on('wiper', () => {
      mode = (mode + 1) % MODES.length;
      wait = 0;
      ctx.hud.showToast(`Gạt mưa: ${MODES[mode].label}`, 1600);
    });
  },
  onVehicleChange(car, ctx) {
    if (glass) { glass.pass.enabled = false; glass.lite.visible = false; }
    ({ glass, blades } = setFor(car, ctx)); phase = 0; angle01 = 0; blades.forEach((b) => pose(b, 0));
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
