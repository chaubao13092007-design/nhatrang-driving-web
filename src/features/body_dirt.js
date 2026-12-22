// Bùn đất và giọt mưa bám trên vỏ xe (mọi xe). Chạy lề đất / đường ướt thì gầm, sườn sau bánh và đuôi xe bẩn dần;
// trời mưa thì sơn, kính đọng giọt, sườn xe có vệt nước chảy; tạnh thì khô dần. Rửa xe: nút trong bảng chọn xe (Tab).
import { registerFeature } from '../core/features.js';

const EXTERIOR = /^Vios_(Body|Exterior|LightGlass|Lights|Wheel|Glass)|^GT_(Body|Glass|Lights|Wheel|Caliper)|^KinhCua/;
const cars = new Map(); // car -> { U, dirt, wet }

const HEAD = /* glsl */`
varying vec3 vDbP; varying vec3 vDbN;
uniform vec4 uDb;     // x: bẩn 0..1, y: ướt 0..1, z: thời gian, w: bùn (0 = bụi khô, 1 = bùn sẫm)
uniform vec4 uDbCar;  // z trục trước, z trục sau, z đuôi, z mũi
uniform mat3 normalMatrix;
float dbH(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
float dbN(vec3 p) {
  vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(dbH(i), dbH(i + vec3(1,0,0)), f.x), mix(dbH(i + vec3(0,1,0)), dbH(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(dbH(i + vec3(0,0,1)), dbH(i + vec3(1,0,1)), f.x), mix(dbH(i + vec3(0,1,1)), dbH(i + vec3(1,1,1)), f.x), f.y), f.z);
}
// một lớp giọt: trả về độ dốc mặt giọt (xy) và độ phủ (z)
vec3 dbDrops(vec2 q, float keep, float seed) {
  vec2 c = floor(q), f = fract(q) - 0.5;
  float r1 = dbH(vec3(c, seed)), r2 = dbH(vec3(c, seed + 7.0)), r3 = dbH(vec3(c, seed + 13.0));
  float r = mix(0.14, 0.40, r3 * r3) * step(r1, keep);
  vec2 d = f - (vec2(r2, fract(r2 * 17.3)) - 0.5) * (1.0 - 2.0 * r) * 0.9;
  float k = length(d) / max(r, 1e-3);
  float m = r > 0.0 ? 1.0 - smoothstep(0.82, 1.0, k) : 0.0;
  return vec3(d / max(r, 1e-3) * m, m);
}
float dbDirt = 0.0, dbDrop = 0.0;
`;

const BODY = /* glsl */`
if (uDb.x + uDb.y > 0.004) {
  vec3 p = vDbP, an = abs(vDbN);
  float eye = length(vViewPosition);
  if (uDb.x > 0.004) {
    float n = dbN(p * 9.0) * 0.6 + dbN(p * 31.0) * 0.4;
    float low = smoothstep(0.80, 0.10, p.y + (n - 0.5) * 0.42);
    float bz = -p.z;                                                            // mô hình quay mũi về +z, trục xe tính mũi về -z
    vec2 back = vec2(bz) - uDbCar.xy;                                          // khoảng cách ra sau mỗi trục bánh
    vec2 fan = smoothstep(vec2(1.25), vec2(0.25), back) * smoothstep(vec2(0.02), vec2(0.38), back) * smoothstep(1.0, 0.25, p.y + (n - 0.5) * 0.5);
    float tail = smoothstep(uDbCar.z - 0.55, uDbCar.z - 0.05, bz) * smoothstep(1.35, 0.35, p.y + (n - 0.5) * 0.5);
    float nose = smoothstep(uDbCar.w + 0.4, uDbCar.w, bz) * smoothstep(0.8, 0.2, p.y) * 0.5;
    float amt = low * 0.75 + max(fan.x, fan.y) * 0.8 + tail * 0.75 + nose + 0.07;
    amt = clamp(amt * uDb.x * (0.55 + 0.9 * n), 0.0, 1.0);
    // vết bắn li ti ở rìa vùng bẩn
    float fine = 1.0 - smoothstep(5.0, 10.0, eye);
    if (fine > 0.0 && amt > 0.02) {
      vec2 q = an.y > max(an.x, an.z) ? p.xz : (an.x > an.z ? p.zy : p.xy);
      amt = max(amt * 0.85, dbDrops(q * vec2(95.0, 80.0), amt * 0.9, 3.0).z * min(1.0, amt * 2.2 + 0.15) * fine);
    }
    #ifdef DB_WHEEL
      amt *= 0.45 + 0.35 * n; // lốp lăn trên đường tự sạch bớt
    #endif
    dbDirt = amt * amt * (3.0 - 2.0 * amt);
    vec3 soil = mix(vec3(0.30, 0.235, 0.165), vec3(0.085, 0.055, 0.034), uDb.w) * (0.75 + 0.5 * n);
    diffuseColor.rgb = mix(diffuseColor.rgb, soil, dbDirt * 0.92);
    #ifdef DB_CLEAR
      diffuseColor.a = mix(diffuseColor.a, 0.9, dbDirt * 0.7);
    #endif
    roughnessFactor = mix(roughnessFactor, mix(0.95, 0.55, uDb.y * uDb.w), dbDirt);
    metalnessFactor *= 1.0 - dbDirt;
  }
  float near = 1.0 - smoothstep(4.5, 9.0, eye);
  if (uDb.y > 0.01) {
    if (near > 0.0) {
      vec3 ax, ay; vec2 q;
      if (an.y > max(an.x, an.z)) { q = p.xz; ax = vec3(1, 0, 0); ay = vec3(0, 0, 1); }
      else if (an.x > an.z) { q = p.zy; ax = vec3(0, 0, 1); ay = vec3(0, 1, 0); }
      else { q = p.xy; ax = vec3(1, 0, 0); ay = vec3(0, 1, 0); }
      float up = smoothstep(0.25, 0.75, vDbN.y), wet = uDb.y;
      if (vDbN.y < -0.35) wet = 0.0;                                          // gầm, mặt úp xuống không hứng mưa
      vec3 d = dbDrops(q * 118.0, wet * 0.62, 1.0) + dbDrops(q * 210.0 + 3.7, wet * 0.5, 5.0) * 0.7;
      if (up < 0.95) {                                                       // sườn xe: giọt lăn xuống thành vệt
        vec2 s = vec2(q.x * 46.0, q.y * 9.0);
        float col = floor(s.x), sp = 0.25 + dbH(vec3(col, 2.0, 9.0)) * 0.9;
        s.y += uDb.z * sp + dbH(vec3(col, 5.0, 1.0)) * 10.0;
        vec3 t = dbDrops(s, wet * 0.30, 11.0);
        d = mix(d + vec3(t.xy * vec2(1.0, 0.25), t.z), d, up);
      }
      vec3 g = normalMatrix * (ax * d.x + ay * d.y) * (0.85 * near * near * (1.0 - dbDirt * 0.7));
      normal = normalize(normal + g);
      #ifdef USE_CLEARCOAT
        clearcoatNormal = normalize(clearcoatNormal + g);
      #endif
      dbDrop = min(d.z, 1.0) * near * (1.0 - dbDirt);
      roughnessFactor = mix(roughnessFactor, 0.04, dbDrop);
      #ifdef DB_CLEAR
        diffuseColor.a = mix(diffuseColor.a, min(1.0, diffuseColor.a + 0.22), dbDrop);
      #endif
    }
    roughnessFactor = mix(roughnessFactor, min(roughnessFactor, 0.22), uDb.y * 0.6 * (1.0 - dbDirt)); // màng nước
  }
}
`;

function patch(mat, U, wheel) {
  if (!mat?.isMeshStandardMaterial || mat.userData.bodyDirt || /Mirror/.test(mat.name)) return;
  mat.userData.bodyDirt = true;
  const clear = mat.transparent && mat.opacity < 0.6;
  const prev = mat.onBeforeCompile, key = mat.customProgramCacheKey?.bind(mat);
  mat.onBeforeCompile = (sh, r) => {
    prev?.call(mat, sh, r);
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vDbP; varying vec3 vDbN;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n  vDbP = position; vDbN = normal;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\n${clear ? '#define DB_CLEAR\n' : ''}${wheel ? '#define DB_WHEEL\n' : ''}${HEAD}`)
      .replace('#include <emissivemap_fragment>', `${BODY}\n#include <emissivemap_fragment>\n  totalEmissiveRadiance *= 1.0 - dbDirt * 0.6;`)
      .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
#ifdef USE_CLEARCOAT
  material.clearcoat *= 1.0 - dbDirt;
#endif`);
  };
  mat.customProgramCacheKey = () => `${key ? key() : ''}|ban${clear ? 'k' : ''}${wheel ? 'b' : ''}`;
  mat.needsUpdate = true;
}

function setup(ctx, car) {
  let s = cars.get(car);
  if (!s) {
    const z = car.wheels.map((w) => w.steerNode?.position.z ?? 0), zf = Math.min(...z), zr = Math.max(...z);
    s = { U: { uDb: { value: new ctx.THREE.Vector4(0.08, 0, 0, 0) }, uDbCar: { value: new ctx.THREE.Vector4(zf, zr, zr + 0.95, zf - 0.85) } }, dirt: 0.08, mud: 0 };
    cars.set(car, s);
  }
  const visit = (o) => { if (o.isMesh && EXTERIOR.test(o.name)) for (const m of Array.isArray(o.material) ? o.material : [o.material]) patch(m, s.U, /Wheel|Tyre/.test(o.name + m.name)); };
  car.carGroup.traverse(visit);
  for (const w of car.wheels) w.steerNode?.traverse(visit);
  return s;
}

export const bodyDirt = registerFeature({
  id: 'body-dirt',
  order: 140,
  init(ctx) {
    setup(ctx, ctx.car);
    ctx.bodyDirt = {
      get state() { return cars.get(ctx.car); },
      set(dirt, mud = 0) { const s = cars.get(ctx.car); if (s) { s.dirt = dirt; s.mud = mud; } },
      wash() { this.set(0, 0); ctx.hud?.showToast?.('Đã rửa xe sạch bóng'); },
    };
  },
  onVehicleChange(car, ctx) { setup(ctx, car); },
  update(dt, ctx) {
    const s = cars.get(ctx.car);
    if (!s) return;
    const u = s.U.uDb.value, W = ctx.weather, rain = W?.rainIntensity || 0, wet = W?.wetness || 0;
    if (!ctx.paused) {
      const v = Math.abs(ctx.car.speedMS || 0), name = ctx.car.surfaceName;
      const off = name === 'dirt' || name === 'sand';
      s.dirt += v * dt * (off ? 1 / 900 : wet > 0.4 ? 1 / 14000 : 1 / 160000);     // số mét để bẩn hẳn
      if (rain > 0.25) s.dirt -= dt * rain / 900;                                    // mưa rửa bớt
      s.dirt = Math.min(1, Math.max(0, s.dirt));
      if (v > 2) s.mud += ((off || wet > 0.4 ? Math.min(1, wet * 1.4) : 0) - s.mud) * Math.min(1, dt * v / 250);
      u.y += rain > 0.02 ? (Math.min(1, 0.35 + rain) - u.y) * Math.min(1, dt * 0.25) : -Math.min(u.y, dt / (45 / (1 + v * 0.12)));
      u.z = (u.z + dt * (0.35 + rain)) % 4096;
    }
    u.x = s.dirt; u.w = s.mud;
    if (ctx.gfx?.name === 'Thap') u.y = 0; // mức Thấp: bỏ giọt nước cho nhẹ
  },
});
