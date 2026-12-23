// Kính cửa trước: phím Y (chạm = kính bên lái, giữ = cả hai kính). Kính trượt thật xuống trong cánh cửa, có tiếng mô-tơ,
// và âm thanh trong khoang lái mở dần ra theo độ hạ kính (audio.windowOpen).
import * as THREE from 'three';
import { dimInside, glassInside } from '../clear_glass.js';
import { registerFeature } from '../core/features.js';
import { VEHICLES } from '../vehicles_db.js';
import { boxedComponents, partMesh, removeTriangles } from '../core/mesh_parts.js';

const TRAVEL = 2.9; // giây để hạ hết
const DROP = new THREE.Vector3(0.165, -0.435, 0); // hướng trượt (mét, bên lái; bên phụ đảo dấu x)
const cars = new Map(); // specId → [bên lái, bên phụ]; mảng rỗng = xe kính cố định
let win = [];       // [bên lái, bên phụ]: { open, target, mesh, home, side }
let motor = null, holdT = 0, held = false, both = false;

function clipBelow(mesh, side, z0 = -0.2, z1 = 0.5) {
  // đường gờ dưới cửa sổ: nội suy thẳng từ mép dưới của chính tấm kính, phần tụt xuống dưới gờ thì giấu trong cánh cửa
  const P = mesh.geometry.attributes.position, bins = new Map();
  for (let i = 0; i < P.count; i++) { const k = Math.round((P.getZ(i) + mesh.position.z) * 20) / 20, y = P.getY(i) + mesh.position.y; if (!bins.has(k) || bins.get(k) > y) bins.set(k, y); }
  const pts = [...bins].filter(([z]) => z < z1 && z > z0);
  let sz = 0, sy = 0, szz = 0, szy = 0;
  for (const [z, y] of pts) { sz += z; sy += y; szz += z * z; szy += z * y; }
  const n = pts.length, k = (n * szy - sz * sy) / (n * szz - sz * sz || 1), b = (sy - k * sz) / n;
  const m = mesh.material.clone(), belt = { value: new THREE.Vector4(b + 0.004, k, 0, 0) }; // zw: độ dời hiện tại
  m.name = `Vios_KinhCua_${side}`;
  const old = m.onBeforeCompile;
  m.onBeforeCompile = (sh, r) => {
    old?.call(m, sh, r);
    sh.uniforms.uBelt = belt;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform vec4 uBelt;\nvarying float vBelt;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvBelt = position.y + ${mesh.position.y.toFixed(4)} + uBelt.z - (uBelt.x + uBelt.y * (position.z + ${mesh.position.z.toFixed(4)}));`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec4 uBelt;\nvarying float vBelt;')
      .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nif (uBelt.z < -0.001 && vBelt < 0.0) discard;');
  };
  m.customProgramCacheKey = () => 'nt_kinh_cua_' + side;
  if (m.blending === THREE.CustomBlending) dimInside(m); // clone() không chép shader
  mesh.material = m;
  return belt;
}

function extract(car) {
  const wrap = car.modelWrap;
  wrap.updateWorldMatrix(true, true);
  let glass = null;
  wrap.traverse((o) => { if (o.name === 'Vios_Glass') glass = o; });
  const M = wrap.matrixWorld.clone().invert().multiply(glass.matrixWorld), taken = new Set();
  const list = boxedComponents(glass, M).filter((c) => c.hi.z > 0.6 && c.hi.z < 0.8 && c.lo.z < -0.2);
  for (const s of [1, -1]) {
    const c = list.find((q) => Math.sign(q.lo.x + q.hi.x) === s);
    if (!c) throw new Error('không thấy kính cửa trước');
    c.tris.forEach((t) => taken.add(t));
    const mesh = partMesh(glass, M, c.tris);
    mesh.name = s > 0 ? 'KinhCua_lai' : 'KinhCua_phu';
    mesh.renderOrder = glass.renderOrder;
    win.push({ open: 0, target: 0, mesh, side: s, belt: clipBelow(mesh, s > 0 ? 'lai' : 'phu'), drop: new THREE.Vector3(DROP.x * s, DROP.y, 0) });
  }
  removeTriangles(glass, taken);
  for (const w of win) wrap.add(w.mesh);
}

// Xe khác: tìm tấm kính bên cạnh ghế trước trong kính của mô hình, trượt xuống theo mặt phẳng của chính nó
function extractSide(car, eyeZ) {
  const wrap = car.modelWrap, out = [], a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), nm = new THREE.Vector3(), id = car.specId;
  wrap.updateWorldMatrix(true, true);
  const src = []; wrap.traverse((o) => { if (o.isMesh && o.material?.name === 'SC_Glass' && o.geometry.index) src.push(o); });
  for (const s of [1, -1]) for (const g of src) {
    const M = wrap.matrixWorld.clone().invert().multiply(g.matrixWorld), P = g.geometry.attributes.position, I = g.geometry.index, sum = new THREE.Vector3();
    const list = boxedComponents(g, M).filter((q) => {
      if (Math.sign(q.lo.x + q.hi.x) !== s || Math.abs(q.lo.x + q.hi.x) < 0.9 || q.hi.z - q.lo.z < 0.4 || q.lo.z > eyeZ || q.hi.z < eyeZ) return false;
      nm.set(0, 0, 0);
      let area = 0;
      for (const t of q.tris) { a.fromBufferAttribute(P, I.getX(t)).applyMatrix4(M); b.fromBufferAttribute(P, I.getX(t + 1)).applyMatrix4(M).sub(a); c.fromBufferAttribute(P, I.getX(t + 2)).applyMatrix4(M).sub(a); b.cross(c); area += b.length(); if (b.x * s < 0) b.negate(); nm.add(b); }
      if (Math.abs(nm.x) / (area || 1) < 0.6) return false;
      sum.add(nm); return true;
    });
    if (!list.length) continue;
    const tris = list.flatMap((q) => q.tris), lo = Math.min(...list.map((q) => q.lo.y)), hi = Math.max(...list.map((q) => q.hi.y)), z0 = Math.min(...list.map((q) => q.lo.z)), z1 = Math.max(...list.map((q) => q.hi.z)), dz = (z1 - z0) * 0.18;
    const mesh = partMesh(g, M, tris), key = `${id}_${s > 0 ? 'lai' : 'phu'}`;
    mesh.name = 'KinhCua_' + key; mesh.renderOrder = g.renderOrder; mesh.castShadow = false;
    sum.normalize(); const drop = new THREE.Vector3(0, -1, 0).addScaledVector(sum, sum.y); drop.multiplyScalar((hi - lo) * 1.02 / -drop.y); drop.z = 0;
    out.push({ open: 0, target: 0, mesh, side: s, belt: clipBelow(mesh, key, z0 + dz, z1 - dz), drop });
    removeTriangles(g, new Set(tris)); wrap.add(mesh);
    break;
  }
  return out.length === 2 ? out : [];
}

function buildMotor(audio) {
  const c = audio.ctx, g = c.createGain(), o = c.createOscillator(), o2 = c.createOscillator(), lp = c.createBiquadFilter(), g2 = c.createGain();
  g.gain.value = 0; g2.gain.value = 0.4; o.type = 'sawtooth'; o.frequency.value = 142; o2.type = 'triangle'; o2.frequency.value = 1130; lp.type = 'lowpass'; lp.frequency.value = 900;
  o.connect(lp); lp.connect(g); o2.connect(g2); g2.connect(g); g.connect(audio.dryBus); o.start(); o2.start();
  motor = { g, o, o2 };
}

registerFeature({
  id: 'windows',
  order: 62,
  init(ctx) {
    extract(ctx.car); cars.set('vios', win);
    ctx.audio.whenBuilt(buildMotor);
    const toggle = (all) => {
      if (!win.length) { ctx.hud.showToast('Xe này kính cố định', 1600); return; }
      const w = win[0], moving = Math.abs(w.open - w.target) > 0.01;
      const to = moving ? w.open : w.open > 0.5 ? 0 : 1; // đang chạy mà bấm thì dừng ngay chỗ đó
      w.target = to; if (all) win[1].target = to;
      if (!moving) ctx.hud.showToast(to ? (all ? 'Hạ cả hai kính trước' : 'Hạ kính bên lái (giữ Y: cả hai kính)') : 'Nâng kính', 1600);
    };
    ctx.cabinWindow = { toggle, get open() { return win[0]?.open || 0; }, set(a, b = a) { if (win.length) { win[0].target = a; win[1].target = b; } } };
    ctx.keymap.on('window', () => { held = true; holdT = 0; both = false; }, () => {
      if (held && !both) { if (win.length && win[1].target > 0.01 && win[0].open > 0.5) { win[1].target = 0; } toggle(false); }
      held = false;
    });
  },
  onVehicleChange(car, ctx) {
    const id = car.specId || 'vios';
    if (!cars.has(id)) { let w = []; try { w = extractSide(car, (ctx.garage?.entries.get(id)?.eye || VEHICLES[id]?.eyeModel || { z: 0.3 }).z); } catch (e) { console.warn('[kính cửa]', id, e); } cars.set(id, w); }
    win = cars.get(id);
  },
  update(dt, ctx) {
    glassInside.value = ctx.camera.position.distanceTo(ctx.car.carGroup.position) < 1.35 ? 0.10 : 1;
    if (held && !both && (holdT += dt) > 0.4) { both = true; ctx.cabinWindow.toggle(true); }
    if (ctx.paused) return;
    let run = 0;
    for (const w of win) {
      const d = w.target - w.open;
      if (!d) continue;
      const s = Math.sign(d) * Math.min(Math.abs(d), dt / TRAVEL);
      w.open += s; run += Math.abs(d) > 1e-4 ? (s > 0 ? 1 : 1.25) : 0; // nâng kính nặng máy hơn
      if (Math.abs(w.target - w.open) < 1e-4) w.open = w.target;
      w.mesh.position.set(w.drop.x * w.open, w.drop.y * w.open, 0);
      w.belt.value.z = w.drop.y * w.open;
      w.mesh.visible = w.open < 0.995;
    }
    ctx.audio.windowOpen = win[0]?.open || 0; ctx.audio.windowOpen2 = win[1]?.open || 0;
    if (motor) {
      ctx.audio._set(motor.g.gain, run ? 0.045 * Math.min(1.6, run) : 0, 0.03);
      if (run) ctx.audio._set(motor.o.frequency, 150 - 18 * run, 0.05);
    }
  },
});
