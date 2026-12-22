// @ts-nocheck — gọi thẳng vào physics.js (JS thuần), không cần kiểu
// [PHASE 3] Kiểm tra vật lý không cần trình duyệt:
//  1. Vios lái y hệt trước Phase 3 (so từng bit với baseline_vios_before_phase3.json) — cả khi Mặt đường vật lý TẮT lẫn BẬT
//     (đường phẳng không có vật đăng ký, không vũng nước thì không được khác gì).
//  2. Vũng nước một bên, nắp cống, cát từng bánh, sỏi, nhiệt phanh đổ đèo hoạt động đúng hướng; TẮT thì không có.
//  3. Siêu xe chạy được (0–100, 100–0, không NaN); tạo/gỡ xe 10 lần không sót vật thể Rapier.
import { assert, assertAlmostEquals, assertEquals, assertThrows } from "@std/assert";
import * as THREE from "three";
import * as H from "./harness.js";
import {
  clearRoadFeatures, heightAt, registerRoadFeature, setPuddleOverride, puddleMask,
} from "../../src/surface_physics.js";
import { SUPERCAR_GT_SPEC, listGarageVehicles, makeVehicle } from "../../src/vehicles_db.js";
import { VIOS_SPEC, validateVehicleSpec } from "../../src/core/vehicle_spec.js";

const CTL = (o: Record<string, number> = {}) => ({ throttle: 0, brake: 0, clutch: 0, steerAngle: 0, horn: false, ignitionHeld: false, ...o });
// deno-lint-ignore no-explicit-any
const strip = (o: any): any => JSON.parse(JSON.stringify(o, (k, v) => (k === "ms" ? undefined : v)));

const baseline = strip(JSON.parse(await Deno.readTextFile(new URL("./baseline_vios_before_phase3.json", import.meta.url))));

Deno.test("Vios khớp từng bit với trước Phase 3 — Mặt đường vật lý TẮT", async () => {
  assertEquals(strip(await H.runAll({ surfacePhysics: false })), baseline);
});

Deno.test("Vios khớp từng bit với trước Phase 3 — Mặt đường vật lý BẬT trên đường phẳng trống", async () => {
  assertEquals(strip(await H.runAll({ surfacePhysics: true })), baseline);
});

Deno.test("Không có vật đăng ký thì mặt đường phẳng tuyệt đối; vật phải có mesh nhìn thấy (source)", () => {
  clearRoadFeatures();
  for (let i = 0; i < 200; i++) assertEquals(heightAt(i * 3.7 - 300, i * 1.3 - 100), 0);
  assertThrows(() => registerRoadFeature({ type: "grate", x: 0, z: 0, w: 0.5, l: 0.7 }));
  assertThrows(() => registerRoadFeature({ type: "strip", x: 0, z: 0, w: 4, l: 0.1, height: 0.2, source: "x" })); // > 6 cm
  const id = registerRoadFeature({ type: "grate", x: 10, z: 10, w: 0.46, l: 0.72, height: -0.01, source: "test" });
  assertAlmostEquals(heightAt(10, 10), -0.01, 1e-9);
  assertEquals(heightAt(10.4, 10), 0);
  assert(id > 0);
  clearRoadFeatures();
});

Deno.test("puddleMask cho giá trị 0..1 và có cả chỗ khô lẫn chỗ vũng", () => {
  let dry = 0, wet = 0;
  for (let i = 0; i < 4000; i++) {
    const m = puddleMask((i % 63) * 2.9 - 90, Math.floor(i / 63) * 3.1 - 100);
    assert(m >= 0 && m <= 1);
    if (m === 0) dry++; else if (m > 0.5) wet++;
  }
  assert(dry > 1000 && wet > 50, `dry ${dry} wet ${wet}`);
});

// chạy thẳng 80 km/h số 4, vô lăng giữ thẳng, 4 s; trả về độ lệch ngang (+ = sang phải) và mô-men vô lăng trung bình
async function straightRun(opts: { surface: boolean; env?: Record<string, unknown>; kmh?: number; gear?: number; secs?: number }) {
  await H.initRapier();
  const world = H.makeWorld();
  const car = H.makeCar(world, { surfacePhysics: opts.surface });
  for (let i = 0; i < 60; i++) { car.step(H.DT, CTL(), null); world.step(); }
  H.setRolling(car, (opts.kmh ?? 80) / 3.6, opts.gear ?? 4);
  const x0 = car.body.translation().x;
  let col = 0, n = 0, maxComp = [0, 0, 0, 0], hydroR = 0, hydroL = 0;
  for (let i = 0; i < 120 * (opts.secs ?? 4); i++) {
    car.step(H.DT, CTL({ throttle: 0.35 }), opts.env ?? null);
    world.step();
    col += car.steerTorqueCol; n++;
    car.wheels.forEach((w: { comp: number; staticComp: number }, k: number) => { maxComp[k] = Math.max(maxComp[k], Math.abs(w.comp - w.staticComp)); });
    if (i < 120) { hydroL = Math.max(hydroL, car.wheels[0].hydro || 0); hydroR = Math.max(hydroR, car.wheels[1].hydro || 0); } // giây đầu, trước khi xe lệch hẳn
  }
  return { dx: car.body.translation().x - x0, col: col / n, maxComp, hydroL, hydroR, car };
}

Deno.test("Vũng nước bên phải ở 80 km/h: bánh phải trượt nước, xe + vô lăng bị kéo sang phải; TẮT thì không", async () => {
  setPuddleOverride((x: number) => (x > 0 ? 1 : 0)); // xe đi về −Z: bên phải là +x
  try {
    const env = { wetness: 1, surface: "asphalt" };
    const on = await straightRun({ surface: true, env });
    const off = await straightRun({ surface: false, env });
    assert(on.hydroR > 0.05 && on.hydroL === 0, `hydro L ${on.hydroL} R ${on.hydroR}`);
    assert(on.dx > 0.3, `lệch phải ${on.dx}`);
    assert(Math.abs(off.dx) < 0.05, `TẮT vẫn lệch ${off.dx}`);
    assert(on.col < off.col - 0.05, `vô lăng không bị kéo phải: on ${on.col} off ${off.col}`); // + = kéo trái
  } finally { setPuddleOverride(null); }
});

Deno.test("Nắp cống dưới bánh phải: phuộc trước phải nhún, bên trái không; TẮT thì không", async () => {
  clearRoadFeatures();
  const xr = 1.475 / 2; // vệt bánh phải
  for (let z = -10; z > -60; z -= 12) registerRoadFeature({ type: "grate", x: xr, z, w: 0.46, l: 0.72, height: -0.01, source: "test" });
  try {
    const on = await straightRun({ surface: true, kmh: 40, gear: 3 });
    const off = await straightRun({ surface: false, kmh: 40, gear: 3 });
    assert(on.maxComp[1] > off.maxComp[1] + 0.001, `FR on ${on.maxComp[1]} off ${off.maxComp[1]}`);
    assert(Math.abs(on.maxComp[0] - off.maxComp[0]) < 0.0015, `FL đổi ${on.maxComp[0]} vs ${off.maxComp[0]}`);
  } finally { clearRoadFeatures(); }
});

Deno.test("Cát chỉ dưới 2 bánh phải: bánh phải mất bám/cản lăn lớn, xe kéo lệch phải", async () => {
  const env = { wetness: 0, surface: "asphalt", sandAt: (x: number) => x > 0.2 };
  const on = await straightRun({ surface: true, env, kmh: 50, gear: 3 });
  assertEquals(on.car.wheels[1].sKind, "sand");
  assertEquals(on.car.wheels[0].sKind, "asphalt");
  assert(on.dx > 0.2, `lệch ${on.dx}`);
});

Deno.test("Sỏi: mặt đường mấp mô ±cm và cản lăn lớn hơn", async () => {
  clearRoadFeatures();
  registerRoadFeature({ type: "gravel", x: 0, z: -100, w: 20, l: 220, amp: 0.035, grip: 0.72, roll: 2.2, source: "test" });
  try {
    const on = await straightRun({ surface: true, kmh: 40, gear: 3, secs: 5 });
    const off = await straightRun({ surface: false, kmh: 40, gear: 3, secs: 5 });
    assert(on.maxComp[0] > off.maxComp[0] + 0.005, `phuộc ${on.maxComp[0]} vs ${off.maxComp[0]}`);
    assertEquals(on.car.wheels[2].sKind, "gravel");
  } finally { clearRoadFeatures(); }
});

Deno.test("Đổ dốc 10% rà phanh 60 km/h: số N nóng phanh hơn hẳn số 3 (phanh động cơ)", async () => {
  await H.initRapier();
  const temps: number[] = [];
  for (const gear of [0, 3]) {
    const world = H.makeWorld(0.10, 20000);
    const car = H.makeCar(world, { surfacePhysics: true });
    for (let i = 0; i < 60; i++) { car.step(H.DT, CTL({ brake: 1, clutch: 1 }), null); world.step(); }
    H.setRolling(car, 60 / 3.6, gear);
    let brk = 0.1;
    for (let i = 0; i < 120 * 240; i++) {
      brk = Math.max(0, Math.min(1, brk + (car.speedMS * 3.6 - 60) * 0.002));
      car.step(H.DT, CTL({ brake: brk, clutch: gear ? 0 : 1 }), null); world.step();
    }
    temps.push(car.wheels[0].brakeTemp);
  }
  assert(temps[0] > 250 && temps[0] > temps[1] + 120, `N ${temps[0]} số 3 ${temps[1]}`);
});

Deno.test("Phanh quá nóng thì yếu đi (brake fade), nguội thì như cũ", async () => {
  await H.initRapier();
  const car = H.makeCar(H.makeWorld(), { surfacePhysics: true });
  const w = car.wheels[0];
  w.brakeTemp = 200; assertEquals(car.surface.brakeFade(w), 1);
  w.brakeTemp = 600; const f6 = car.surface.brakeFade(w);
  w.brakeTemp = 800; const f8 = car.surface.brakeFade(w);
  assert(f6 < 1 && f6 > f8 && Math.abs(f8 - 0.6) < 1e-9, `${f6} ${f8}`);
});

Deno.test("Siêu xe: spec hợp lệ, cầu sau, 0–100 < 4,2 s, 100–0 < 36 m, không NaN", async () => {
  assertEquals(validateVehicleSpec(SUPERCAR_GT_SPEC), []);
  assert(!listGarageVehicles().some((s) => s.id === "supercar_gt"), "chưa có model thì Garage phải ẩn");
  await H.initRapier();
  const world = H.makeWorld();
  const car = H.makeCar(world, { specId: "supercar_gt" });
  assert(car.wheels[2].driven && !car.wheels[0].driven);
  for (let i = 0; i < 120; i++) { car.step(H.DT, CTL({ brake: 1 }), null); world.step(); }
  let t100 = -1;
  for (let i = 0; i < 120 * 8 && t100 < 0; i++) {
    car.step(H.DT, CTL({ throttle: 1 }), null); world.step();
    if (car.speedMS * 3.6 >= 100) t100 = i * H.DT;
  }
  assert(t100 > 2.8 && t100 < 4.2, `0-100 ${t100}`);
  H.setRolling(car, 100 / 3.6, car.gear);
  const p0 = car.body.translation();
  let n = 0;
  while (Math.abs(car.speedMS) > 0.05 && n < 120 * 6) { car.step(H.DT, CTL({ brake: 1 }), null); world.step(); n++; }
  const p1 = car.body.translation();
  const d = Math.hypot(p1.x - p0.x, p1.z - p0.z);
  assert(d > 25 && d < 36, `100-0 ${d}`);
  assert(Number.isFinite(p1.x + p1.y + p1.z));
});

Deno.test("Tạo/gỡ xe 10 lần (Vios ↔ siêu xe) không sót thân/va chạm Rapier", async () => {
  await H.initRapier();
  const world = H.makeWorld();
  const scene = new THREE.Scene();
  const nb0 = world.bodies.len(), nc0 = world.colliders.len();
  for (let i = 0; i < 10; i++) {
    const car = makeVehicle((await import("../../vendor/rapier.es.js")).default, world, scene, i % 2 ? "supercar_gt" : VIOS_SPEC.id);
    car.step(H.DT, CTL(), null); world.step();
    car.dispose();
    world.step();
  }
  assertEquals(world.bodies.len(), nb0);
  assertEquals(world.colliders.len(), nc0);
  assertEquals(scene.children.length, 0);
});

Deno.test("ViosVehicle (tên cũ) = SimVehicle với đúng VIOS_CONFIG và cùng kiểu dẫn động với VIOS_SPEC", async () => {
  await H.initRapier();
  const car = H.makeCar(H.makeWorld());
  assert(car.C === VIOS_SPEC.physics, "Vios phải dùng chính đối tượng VIOS_CONFIG");
  assertEquals(car.spec.drivetrain, VIOS_SPEC.drivetrain);
  assertEquals(car.spec.id, VIOS_SPEC.id);
  assert(car.wheels[0].driven && car.wheels[1].driven && !car.wheels[2].driven && !car.wheels[3].driven);
});

// ---------------- [sửa sau bản kiểm tra độc lập 2026-12-21] ----------------
import { asphaltGripMult, asphaltRollMult, asphaltWetFactor, SURFACE_DEFAULTS } from "../../src/surface_physics.js";
import { SUPERCAR_GT_COLLISION } from "../../src/vehicles_db.js";
import { VIOS_COLLISION } from "../../src/physics.js";

Deno.test("Hệ số nhựa theo mưa của surface_physics khớp từng bit với physics.js", async () => {
  await H.initRapier();
  const world = H.makeWorld();
  const car = H.makeCar(world, { surfacePhysics: false });
  for (const wet of [0, 0.2, 0.35, 0.5, 0.71, 0.9, 1]) {
    car.step(H.DT, CTL({ brake: 1 }), { wetness: wet, surface: "asphalt" }); world.step();
    const wf = asphaltWetFactor(wet);
    assertEquals(car.surfaceGripMult, asphaltGripMult(wf));
    assertEquals(car.surfaceRollMult, asphaltRollMult(wf));
  }
});

Deno.test("Tâm xe trên cát lúc mưa: bánh còn trên nhựa lấy độ bám nhựa ƯỚT, không phải khô", async () => {
  const env = { wetness: 1, surface: "sand", sandAt: (x: number) => x > 0.2 };
  const on = await straightRun({ surface: true, env, kmh: 50, gear: 3, secs: 1 });
  assertEquals(on.car.wheels[1].sKind, "sand");
  assertEquals(on.car.wheels[0].sKind, "wet");
  assertAlmostEquals(on.car.wheels[0].sGrip, 0.72, 1e-12);
  const dry = await straightRun({ surface: true, env: { ...env, wetness: 0 }, kmh: 50, gear: 3, secs: 1 });
  assertEquals(dry.car.wheels[0].sKind, "asphalt");
  assertEquals(dry.car.wheels[0].sGrip, 1);
});

Deno.test("Ngưỡng mờ phanh theo má phanh zin: 350 °C bắt đầu, đổ dốc 10% số N 60 km/h ~3,5 phút là phanh yếu", async () => {
  assertEquals(SURFACE_DEFAULTS.brakeFadeStartC, 350);
  await H.initRapier();
  const world = H.makeWorld(0.10, 20000);
  const car = H.makeCar(world, { surfacePhysics: true });
  const w = car.wheels[0];
  w.brakeTemp = 340; assertEquals(car.surface.brakeFade(w), 1);
  w.brakeTemp = 30;
  for (let i = 0; i < 60; i++) { car.step(H.DT, CTL({ brake: 1, clutch: 1 }), null); world.step(); }
  H.setRolling(car, 60 / 3.6, 0);
  let brk = 0.1, tFade = -1;
  for (let i = 0; i < 120 * 60 * 3.6 && tFade < 0; i++) {
    brk = Math.max(0, Math.min(1, brk + (car.speedMS * 3.6 - 60) * 0.002));
    car.step(H.DT, CTL({ brake: brk, clutch: 1 }), null); world.step();
    if (car.surface.brakeFade(car.wheels[0]) < 1) tFade = i * H.DT;
  }
  // tốc độ nóng không đổi so với trước: ~3,4 phút mới chạm 350 °C (xuống ~340 m), không phải vài chục giây
  assert(tFade > 150 && tFade < 216, `phanh bắt đầu yếu sau ${tFade} s`);
});

Deno.test("Siêu xe có vỏ va chạm riêng (không mượn hình Vios) và lùi không quá 30 km/h", async () => {
  await H.initRapier();
  const world = H.makeWorld();
  const car = H.makeCar(world, { specId: "supercar_gt" });
  assert(car.hull === SUPERCAR_GT_COLLISION && car.hull !== VIOS_COLLISION);
  const len = car.hull.rearZ - car.hull.frontZ;
  assert(len > 4.5 && len < 4.65, `dài ${len}`);
  assert(car.hull.top - car.hull.bottom < 1.0, "siêu xe thấp hơn Vios");
  for (let i = 0; i < 120; i++) { car.step(H.DT, CTL({ brake: 1 }), null); world.step(); }
  car.selector = "R";
  let vmax = 0;
  for (let i = 0; i < 120 * 8; i++) {
    car.step(H.DT, CTL({ throttle: 0.4 }), null); world.step();
    vmax = Math.max(vmax, Math.abs(car.speedMS) * 3.6);
  }
  assert(vmax > 15 && vmax <= 30.5, `lùi tối đa ${vmax} km/h`);
  const vios = H.makeCar(world, {});
  assert(vios.hull === VIOS_COLLISION);
});

// ---------------- [sửa sau bản kiểm tra độc lập vòng 2] ----------------
Deno.test("Siêu xe phanh nhẹ hay phanh hết cỡ đều dừng hẳn (không bò ~4 km/h), máy không bị ghì dưới cầm chừng", async () => {
  await H.initRapier();
  for (const brk of [0.08, 0.15, 1]) {
    const world = H.makeWorld();
    const car = H.makeCar(world, { specId: "supercar_gt" });
    for (let i = 0; i < 120; i++) { car.step(H.DT, CTL({ brake: 1 }), null); world.step(); }
    for (let i = 0; i < 120 * 3; i++) { car.step(H.DT, CTL({ throttle: 0.3 }), null); world.step(); }
    assert(car.speedMS * 3.6 > 30);
    for (let i = 0; i < 120 * 12; i++) { car.step(H.DT, CTL({ brake: brk }), null); world.step(); }
    assert(Math.abs(car.speedMS) < 0.03, `phanh ${brk}: còn ${car.speedMS * 3.6} km/h`);
    assert(car.engineOn && car.rpm > car.C.idleRPM - 60, `phanh ${brk}: máy ${car.rpm} v/p`);
  }
});

Deno.test("Gỡ xe xoá cả bóng tiếp xúc dưới gầm (gắn thẳng vào scene)", async () => {
  await H.initRapier();
  const world = H.makeWorld();
  const scene = new THREE.Scene();
  const car = makeVehicle((await import("../../vendor/rapier.es.js")).default, world, scene, "supercar_gt");
  // headless không nạp model nên tự gắn một bóng giống attachGLB()
  const mat = new THREE.MeshBasicMaterial({ map: new THREE.Texture() });
  car.contactShadow = new THREE.Mesh(new THREE.PlaneGeometry(2, 5), mat);
  scene.add(car.contactShadow);
  let disposed = 0;
  mat.addEventListener("dispose", () => disposed++);
  car.dispose();
  assertEquals(scene.children.length, 0);
  assertEquals(disposed, 1);
  assertEquals(car.contactShadow, null);
});

Deno.test("Siêu xe gần số xe thật hơn: tối đa > 288 km/h, phanh 100–0 < 33 m", async () => {
  await H.initRapier();
  let world = H.makeWorld(0, 20000);
  let car = H.makeCar(world, { specId: "supercar_gt" });
  for (let i = 0; i < 120; i++) { car.step(H.DT, CTL({ brake: 1 }), null); world.step(); }
  let vmax = 0;
  for (let i = 0; i < 120 * 70; i++) { car.step(H.DT, CTL({ throttle: 1 }), null); world.step(); vmax = Math.max(vmax, car.speedMS * 3.6); }
  assert(vmax > 288 && vmax < 300, `tối đa ${vmax}`);
  assert(car.rpm < car.C.revCutRPM, "tối đa do lực cản gió, không phải chạm vạch đỏ");
  world = H.makeWorld();
  car = H.makeCar(world, { specId: "supercar_gt" });
  for (let i = 0; i < 120; i++) { car.step(H.DT, CTL({ brake: 1 }), null); world.step(); }
  H.setRolling(car, 100 / 3.6, car.gear);
  const p0 = car.body.translation();
  let n = 0;
  while (Math.abs(car.speedMS) > 0.05 && n < 120 * 6) { car.step(H.DT, CTL({ brake: 1 }), null); world.step(); n++; }
  const p1 = car.body.translation();
  const d = Math.hypot(p1.x - p0.x, p1.z - p0.z);
  assert(d > 27 && d < 33, `100-0 ${d}`);
});
