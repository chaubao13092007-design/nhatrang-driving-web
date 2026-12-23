// Phóng xe ra khỏi mép đường núi: xe phải nằm trên sườn đồi, không được rơi xuyên địa hình.
//   node test/mountain_offroad.mjs honba|khanhle
import fs from 'node:fs';
import { register } from 'node:module';
register('./vehicle_hooks.mjs', import.meta.url);
const el = () => new Proxy(function () {}, { get: (t, k) => (k === Symbol.toPrimitive ? () => 0 : k === 'data' ? new Uint8ClampedArray(4) : el()), apply: () => el(), set: () => true });
globalThis.document = { createElement: el, getElementById: () => null, createElementNS: el }; globalThis.window = globalThis; globalThis.self = globalThis;
const RAPIER = (await import('@dimforge/rapier3d-compat')).default, THREE = await import('three'); await RAPIER.init();
const { ViosVehicle, VIOS_CONFIG } = await import('../src/physics.js'), { MountainField } = await import('../src/mountain_field.js'), { Mountain } = await import('../src/mountain.js');
const id = process.argv[2] || 'honba', A = new URL(`../assets/data/mt_${id}`, import.meta.url);
const meta = JSON.parse(fs.readFileSync(A.pathname + '.json')), bin = fs.readFileSync(A.pathname + '.bin');
const field = new MountainField(meta, bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength));
const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 }), DT = 1 / 120; world.timestep = DT;
const M = new Mountain({ id, field, parent: new THREE.Group(), RAPIER, world, offset: { x: id === 'honba' ? -12400 : -12000, z: id === 'honba' ? -13500 : 12000 }, asphaltMat: null });
const car = new ViosVehicle(RAPIER, world, new THREE.Scene(), VIOS_CONFIG), L = field.S.len, V = 25;
let fell = 0, n = 0;
for (let s = 400; s < L - 200; s += L / 24) for (const side of [-1, 1]) {
  const a = M.at(s, side * field.halfW); M.streamPhysics(a, 99);
  // đặt trên mép đường rồi hất chéo ra ngoài 90 km/h, bay qua hộ lan
  const yaw = a.yaw - side * 60, r = yaw * Math.PI / 180;
  car.teleport(a.x, a.y + 1.6, a.z, yaw); car.parkingBrake = false; car.gear = 0; car.body.setLinvel({ x: -Math.sin(r) * V, y: 3, z: -Math.cos(r) * V }, true);
  let worst = 0, at = 0;
  for (let i = 0; i < 1200; i++) {
    car.step(DT, { throttle: 0, brake: 0, clutch: 1, steerAngle: 0, horn: false, ignitionHeld: false }, { wetness: 0, surface: 'dirt' }); world.step();
    const p = car.body.translation(); if (i % 2 === 0) M.streamPhysics(p, 1);
    const under = field.height(p.x - M.off.x, p.z - M.off.z) - p.y; if (under > worst) { worst = under; at = i / 120; }
    if (worst > 6) break;
  }
  n++; if (worst > 1.5) { fell++; console.log(`s ${Math.round(s)} phía ${side}: chìm ${worst.toFixed(1)} m sau ${at.toFixed(1)} s`); }
}
console.log(`${meta.name}: ${n} lần phóng khỏi đường, ${fell} lần xuyên đất`); process.exit(fell ? 1 : 0);
