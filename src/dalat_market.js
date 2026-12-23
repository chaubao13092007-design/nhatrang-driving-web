// KHU CHỢ ĐÊM ĐÀ LẠT dựng 1:1: vòng xoay chợ, Nguyễn Thị Minh Khai, Khu Hòa Bình, Phan Bội Châu, Lê Thị Hồng Gấm, bờ hồ Xuân Hương.
// Dữ liệu assets/data/dalat_cho.bin do tools/dalat/build_dalat.py tạo (hình nhà, tim đường © OpenStreetMap, nền xa Copernicus DEM).
// Nạp khi đi tới (src/features/dalat.js). Công trình chính: dalat_hero.js; sạp, đèn, người: dalat_stalls.js.
import * as THREE from 'three';
import { assetUrl } from './core/asset_versions.js';
import { genHouseArraysDetailed, HouseFronts, houseSeed } from './house_facades.js';
import { dungCongTrinh, Mau, h01 } from './dalat_hero.js';
import { dungCho } from './dalat_stalls.js';

export const DALAT_OFFSET = { x: -9500, y: 40, z: 0 };
const OFF = DALAT_OFFSET;
export const TEN_DUONG = { ntmk_nam: 'Nguyễn Thị Minh Khai', ntmk_tay: 'Nguyễn Thị Minh Khai', ntmk_dong: 'Nguyễn Thị Minh Khai', noi: 'Nguyễn Thị Minh Khai', ledaihanh: 'Lê Đại Hành', phanboichau: 'Phan Bội Châu', honggam: 'Lê Thị Hồng Gấm', khb_tay: 'Khu Hòa Bình', khb_ngang: 'Khu Hòa Bình', chithanh: 'Nguyễn Chí Thanh', baThangHai: 'Đường 3 Tháng 2', nvtroi: 'Nguyễn Văn Trỗi', pbc_dong: 'Phan Bội Châu', tranquoctoan: 'Trần Quốc Toản', nam: 'Hồ Tùng Mậu' };

async function doc() {
  const r = await fetch(assetUrl('./assets/data/dalat_cho.bin')); if (!r.ok) throw new Error('Không tải được dữ liệu Đà Lạt (' + r.status + ')');
  const b = await r.arrayBuffer(), n = new DataView(b).getUint32(4, true), D = JSON.parse(new TextDecoder().decode(new Uint8Array(b, 8, n))), o = 8 + n, T = { p: Int16Array, c: Uint8Array, i: Uint32Array };
  D.mang = {}; for (const [k, [off, size]] of Object.entries(D.arr)) D.mang[k] = new (k.length > 1 ? T[k.at(-1)] : Int16Array)(b, o + off, size); return D;
}

// Mặt hồ Xuân Hương: gợn nhẹ, soi trời theo góc nhìn; đêm soi vệt đèn phố kéo dài
function matHo() {
  const m = new THREE.ShaderMaterial({
    uniforms: { uT: { value: 0 }, uDem: { value: 0 }, uTroi: { value: new THREE.Color(0.5, 0.58, 0.64) } },
    vertexShader: 'varying vec3 vW; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: `varying vec3 vW; uniform float uT, uDem; uniform vec3 uTroi;
      float h1(float n) { return fract(sin(n * 91.345) * 43758.5453); }
      void main() {
        vec3 e = cameraPosition - vW; float d = length(e); vec3 V = e / d; vec2 p = vW.xz + vec2(9500.0, 0.0);
        vec2 g = vec2(cos(p.x * 1.7 + p.y * 0.6 + uT * 1.3) + 0.7 * cos(p.x * 3.9 - p.y * 2.3 - uT * 2.1), cos(p.y * 1.9 - p.x * 0.8 + uT * 1.1) + 0.7 * cos(p.y * 4.3 + p.x * 1.7 + uT * 1.9)) * 0.035 / (1.0 + d * 0.02);
        vec3 N = normalize(vec3(g.x, 1.0, g.y)), R = reflect(-V, N); R.y = abs(R.y);
        float F = 0.02 + 0.98 * pow(1.0 - clamp(dot(V, N), 0.0, 1.0), 5.0);
        vec3 c = mix(mix(vec3(0.020, 0.050, 0.050), vec3(0.0015, 0.0030, 0.0035), uDem), mix(uTroi, uTroi * vec3(0.45, 0.62, 0.86), sqrt(R.y)), F * 0.9);
        float az = atan(R.z, R.x);
        for (float k = 0.0; k < 2.0; k++) { float a = az * (48.0 + 31.0 * k) + k * 7.3, i = floor(a), h = h1(i + k * 57.0); c += uDem * F * step(0.45, h) * pow(max(0.0, 1.0 - abs(fract(a) - 0.5) * 3.2), 2.0) * exp(-R.y * (9.0 + 16.0 * h1(i + 3.0))) * mix(vec3(1.0, 0.55, 0.22), vec3(0.75, 0.85, 1.0), step(0.86, h)) * 0.42; }
        gl_FragColor = vec4(c, 1.0);
      }`,
  }); m.name = 'DL_MatHo'; return m;
}

export async function buildDaLat({ RAPIER, world, parent, shared, renderer }) {
  const D = await doc(), t0 = performance.now(), group = new THREE.Group(); group.name = 'Khu_ChoDaLat'; group.position.set(OFF.x, OFF.y, OFF.z); parent.add(group);
  const { mats, kit, shopTex, makeBuildingMaterial, buildLamps, srgbToLin8 } = shared, H = D.mang.h, hd = D.h;
  const hAt = (x, z) => { const u = Math.max(0, Math.min(hd.nx - 1.001, (x - hd.x0) / hd.s)), v = Math.max(0, Math.min(hd.nz - 1.001, (z - hd.z0) / hd.s)), i = Math.floor(u), j = Math.floor(v), f = u - i, g = v - j, k = j * hd.nx + i; return ((H[k] * (1 - f) + H[k + 1] * f) * (1 - g) + (H[k + hd.nx] * (1 - f) + H[k + hd.nx + 1] * f) * g) / 100; };

  // ---- va chạm (toạ độ khu → thế giới)
  const them = (d, x = 0, y = 0, z = 0) => world.createCollider(d.setTranslation(x + OFF.x, y + OFF.y, z + OFF.z).setFriction(0.95).setRestitution(0.02)), Q = new THREE.Quaternion(), E = new THREE.Euler();
  const va = {
    hop(x, y, z, w, h, d, yaw = 0, pitch = 0) { Q.setFromEuler(E.set(pitch, yaw, 0, 'YXZ')); return them(RAPIER.ColliderDesc.cuboid(w / 2, h / 2, d / 2).setRotation({ x: Q.x, y: Q.y, z: Q.z, w: Q.w }), x, y, z); },
    tuong(p, y0, y1) { const v = [], t = []; for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length], k = v.length / 3; v.push(a[0], y0, a[1], b[0], y0, b[1], b[0], y1, b[1], a[0], y1, a[1]); t.push(k, k + 1, k + 2, k, k + 2, k + 3); } return them(RAPIER.ColliderDesc.trimesh(new Float32Array(v), new Uint32Array(t))); },
    tru(x, z, r, y0, y1) { return them(RAPIER.ColliderDesc.cylinder((y1 - y0) / 2, r), x, (y0 + y1) / 2, z); },
    doc([s0, y0], [s1, y1], A, d, n, w) { const P = (s, y, o) => [A.x + d.x * s + n[0] * o, y, A.y + d.y * s + n[1] * o]; return them(RAPIER.ColliderDesc.trimesh(new Float32Array([...P(s0, y0, -w), ...P(s0, y0, w), ...P(s1, y1, w), ...P(s1, y1, -w)]), new Uint32Array([0, 1, 2, 0, 2, 3]))); },
  };

  // ---- mặt đường, vỉa hè, sườn đất
  const luoi = (n, mat, k) => {
    const s = D.mang[n + '_p'], p = new Float32Array(s.length); for (let i = 0; i < s.length; i++) p[i] = s[i] / k;
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('color', new THREE.BufferAttribute(new Uint8Array(D.mang[n + '_c']), 4, true)); g.setIndex(new THREE.BufferAttribute(new Uint32Array(D.mang[n + '_i']), 1));
    g.computeVertexNormals(); g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(p.length / 3 * 2), 2)); g.computeBoundingSphere(); const m = new THREE.Mesh(g, mat); m.name = 'DL_' + n; m.receiveShadow = true; group.add(m); return m;
  };
  const duong = luoi('duong', mats.NT_Road, 100), dat = luoi('dat', mats.NT_Ground, 100); dat.castShadow = true;
  const mXa = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 }); mXa.name = 'DL_NenXa'; luoi('xa', mXa, 20);
  for (const m of [duong, dat]) them(RAPIER.ColliderDesc.trimesh(m.geometry.attributes.position.array, m.geometry.index.array));

  // ---- nhà ống
  const trang = new THREE.DataTexture(new Uint8Array([255, 0, 0, 255]), 1, 1); trang.needsUpdate = true;
  const mNha = makeBuildingMaterial(shopTex, trang, [-1e6, 1e6, -1e6, 1e6], true), uN = mNha.userData.facadeUniforms; uN.uNight = mats.NT_Building.userData.facadeUniforms.uNight; mNha.name = 'DL_NhaPho';
  const pal = D.pal.map((h) => { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }), lap = (l) => l.map(([ox, oz, ux, uz, w, d, h, c, y]) => [ox, oz, ux, uz, uz, -ux, w, d, h, pal[c], 0, y]);
  const gan = lap(D.nha), xa = lap(D.xa), nha = (list, name) => { const a = genHouseArraysDetailed(list, 0, srgbToLin8), g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(a.pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(a.col, 4, true)); g.setAttribute('aWall', new THREE.BufferAttribute(a.wall, 4)); g.setAttribute('aBase', new THREE.BufferAttribute(a.base, 1)); g.setIndex(new THREE.BufferAttribute(a.idx, 1)); g.computeVertexNormals(); g.computeBoundingSphere(); const m = new THREE.Mesh(g, mNha); m.name = name; m.receiveShadow = true; m.castShadow = name === 'DL_NhaPho'; group.add(m); };
  nha(gan, 'DL_NhaPho'); nha(xa, 'DL_NhaXa');
  const fronts = new HouseFronts({ parent: group, perTile: new Map([['a', gan]]), yBase: 0, toLin8: srgbToLin8, isCommercial: () => true });
  for (const g of gan) { const a = g[6] / 2, b = g[7] / 2; va.hop(g[0] + g[2] * a + g[4] * b, g[11] + 4, g[1] + g[3] * a + g[5] * b, g[6], 10, g[7], Math.atan2(-g[3], g[2])); }
  const den = [], bong = [];
  // mái bạt, mái tôn trước dãy nhà phố chợ + đèn cửa hàng
  { const B = new Mau(); gan.forEach((g, i) => { const [ox, oz, ux, uz, nx, nz, W] = g, y = g[11], s = houseSeed(ox, oz), P = (a, h, o) => [ox + ux * a - nx * o, y + h, oz + uz * a - nz * o];
      if (i < D.hang && h01(i * 3.9) < 0.66) { const o = 1.7 + 1.3 * h01(i), h = 3.95 + 0.3 * h01(i + 2), hex = [0x1d4d8c, 0x7d7f7c, 0x6a3a26, 0x24604a, 0x8a8478, 0x33415a][Math.floor(h01(i * 5.1) * 6)]; B.quad([P(0.03, h - 0.55, o), P(W - 0.03, h - 0.55, o), P(W - 0.03, h, 0), P(0.03, h, 0)], hex); B.quad([P(0.03, h - 0.8, o), P(W - 0.03, h - 0.8, o), P(W - 0.03, h - 0.55, o), P(0.03, h - 0.55, o)], hex); }
      if (i % 2 === 0 && i >= D.hang && !D.tim.ntmk_nam.some((q) => Math.hypot(q[0] - ox, q[1] - oz) < 16)) { /* phố chợ đã có đèn sạp */ const r1 = (s * 7) % 1, a = P(W / 2, 2.7, 1.3), cs = r1 < 0.72; if (cs && (s * 29) % 1 < 0.75) den.push({ x: a[0], y: a[1], z: a[2], r: 9.5, c: h01(i) < 0.6 ? [19, 13, 7] : [13, 14.5, 16], dir: [-nx * 0.5, -0.866, -nz * 0.5], cos: -0.1, fog: 0.3 }); } });
    const m = new THREE.Mesh(B.build(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, side: THREE.DoubleSide })); m.name = 'DL_MaiHien'; m.castShadow = m.receiveShadow = true; group.add(m); }

  // ---- hồ, đèn đường, rào cuối đường
  const mNuoc = matHo(), nuoc = new THREE.Mesh(new THREE.PlaneGeometry(1500, 1500).rotateX(-Math.PI / 2), mNuoc); nuoc.userData.ignoreGTAO = true; nuoc.name = 'DL_HoXuanHuong'; nuoc.position.set(600, -5.4, 420); group.add(nuoc); va.tuong(D.ho, -8, -2.6);
  for (let i = 0; i < 8; i++) { const a = i * 0.785 + 0.5, x = Math.cos(a) * 34.6, z = Math.sin(a) * 34.6; if (a > 2.7 && a < 3.4) continue; D.den.push([x, hAt(x, z) + 0.15, z, Math.atan2(x, z)]); } // đèn cao quanh quảng trường, tay vươn vào trong
  buildLamps(kit, group, D.den.map(([x, y, z, yaw]) => [x, z, yaw, y])); for (const [x, y, z, yaw] of D.den) den.push({ x: x - Math.sin(yaw) * 2.04, y: y + 8.4, z: z - Math.cos(yaw) * 2.04, r: 25, c: [118, 82, 42], dir: [0, -1, 0], cos: 0.36, fog: 1 });
  { const B = new Mau(); for (const [n, e] of [['baThangHai', 1], ['nvtroi', 1], ['pbc_dong', 1], ['chithanh', 1], ['nam', 1]]) { let q = D.tim[n]; q = q.filter(([x, z]) => x > D.box[0] + 5 && x < D.box[2] - 5 && z > D.box[1] + 5 && z < D.box[3] - 5); const a = q[q.length - 1], b = q[q.length - 3], yaw = Math.atan2(a[0] - b[0], a[1] - b[1]), w = D.hw[n][0]; for (let k = -w + 0.9; k < w; k += 1.85) { const x = a[0] + Math.cos(yaw) * k, z = a[1] - Math.sin(yaw) * k; for (let j = 0; j < 4; j++) B.box(0.44, 0.34, 0.06, j % 2 ? 0xe9e6df : 0xc3241c, x + Math.cos(yaw) * (j - 1.5) * 0.44, a[2] + 0.85, z - Math.sin(yaw) * (j - 1.5) * 0.44, yaw); for (const s of [-0.75, 0.75]) { B.box(0.06, 1.0, 0.5, 0x8d9094, x + Math.cos(yaw) * s, a[2] + 0.5, z - Math.sin(yaw) * s, yaw); } } va.hop(a[0], a[2] + 1.5, a[1], w * 2 + 6, 4, 0.5, yaw); }
    const m = new THREE.Mesh(B.build(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 })); m.name = 'DL_RaoChan'; group.add(m); }
  { const [x0, z0, x1, z1] = D.box, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2; for (const [x, z, w, d] of [[x0 + 1, cz, 1, z1 - z0], [x1 - 1, cz, 1, z1 - z0], [cx, z0 + 1, x1 - x0, 1], [cx, z1 - 1, x1 - x0, 1]]) va.hop(x, 8, z, w, 50, d); }

  const hero = dungCongTrinh({ D, parent: group, hAt, va }); den.push(...hero.den); bong.push(...hero.bong);
  const cho = dungCho({ D, parent: group, hAt, va, hero, den, bong });
  for (const c of D.cay) { va.hop(c[0], c[1] + 2, c[2], 0.5 * c[3], 4, 0.5 * c[3]); }
  world.updateSceneQueries?.();

  // ---- thông: danh sách sẵn trong khu + rải trên đồi quanh hồ
  const f = D.f, F = D.mang.f, fAt = (x, z) => { const u = (x - f.x0) / f.s, v = (z - f.x0) / f.s, i = Math.floor(u), j = Math.floor(v); if (i < 0 || j < 0 || i > f.n - 2 || j > f.n - 2) return null; const a = u - i, b = v - j, k = j * f.n + i; return ((F[k] * (1 - a) + F[k + 1] * a) * (1 - b) + (F[k + f.n] * (1 - a) + F[k + f.n + 1] * a) * b) / 20; };
  const oCay = new Map(), khoa = (x, z) => Math.floor((x + OFF.x) / 48) + ',' + Math.floor((z + OFF.z) / 48); for (const [x, y, z, s] of D.cay) { const k = khoa(x, z); if (!oCay.has(k)) oCay.set(k, []); oCay.get(k).push({ x: x + OFF.x, y: y + OFF.y, z: z + OFF.z, k: 3, s: s * 0.8, yaw: x * 7 % 6, tint: 0.35 + 0.3 * h01(x) }); }
  const provider = (i, j, size, rnd) => {
    const out = (oCay.get(i + ',' + j) || []).slice(), x0 = i * size - OFF.x, z0 = j * size - OFF.z; if (x0 + size > D.box[0] && x0 < D.box[2] && z0 + size > D.box[1] && z0 < D.box[3]) return out;
    const dam = h01(Math.floor(i / 3) * 17 + Math.floor(j / 3) * 5) < 0.45 ? 16 : 4; for (let n = 0; n < dam; n++) { const x = x0 + rnd() * size, z = z0 + rnd() * size, y = fAt(x, z); if (y === null || y < -4.6) continue; if (xa.some((g) => Math.abs(g[0] - x) + Math.abs(g[1] - z) < 13)) continue; out.push({ x: x + OFF.x, y: y - 0.6 + OFF.y, z: z + OFF.z, k: 3, s: 0.65 + 0.5 * rnd(), yaw: rnd() * 6.28, tint: rnd() }); } return out;
  };

  let night = false; const L0 = new THREE.Vector3(), X0 = new THREE.Vector3();
  const R = {
    group, D, hAt, provider, den, buildMs: 0, off: OFF, cho,
    denTheGioi: () => den.map((l) => ({ ...l, x: l.x + OFF.x, y: l.y + OFF.y, z: l.z + OFF.z })),
    contains: (x, z) => Math.abs(x - OFF.x) < 1500 && Math.abs(z - OFF.z) < 1500,
    tenDuong(x, z) { let m = 40, r = null; x -= OFF.x; z -= OFF.z; if (Math.hypot(x, z) < 34) return 'Vòng xoay chợ Đà Lạt'; for (const [n, q] of Object.entries(D.tim)) for (let i = 0; i < q.length; i += 3) { const d = Math.hypot(q[i][0] - x, q[i][1] - z); if (d < m) { m = d; r = n; } } return r ? TEN_DUONG[r] : null; },
    diem(n, s, o) { const q = D.tim[n], i = Math.max(1, Math.min(q.length - 2, Math.round(s / 2))), a = q[i], b = q[i + 1], c = q[i - 1], tx = b[0] - c[0], tz = b[1] - c[1], l = Math.hypot(tx, tz), k = Math.sign(o) || 1; return { x: a[0] - tz / l * o + OFF.x, y: a[2] + OFF.y + 0.62, z: a[1] + tx / l * o + OFF.z, yaw: Math.atan2(-tx * k, -tz * k) * 180 / Math.PI }; }, // o > 0: làn phải theo chiều tuyến; o < 0: chiều ngược lại
    setNight(on) { night = !!on; mNuoc.uniforms.uDem.value = night ? 1 : 0; for (const m of hero.mats) m.emissiveIntensity = on ? m.userData.dem : m.userData.ngay || 0; cho.setNight(night); },
    setQuality(name) { const r = { Thap: 60, Vua: 110, Cao: 160, SieuThuc: 210 }[name] || 110; fronts.setRadius(r); uN.uFrontR.value = r; cho.setMax({ Thap: 70, Vua: 150, Cao: 240, SieuThuc: 300 }[name] || 150); fronts.temporal = name !== 'Thap'; },
    prepareAt() { fronts.last = null; fronts.update(L0, 99); },
    update(dt, time, camera, car, rain, xong) {
      camera.getWorldPosition(L0); L0.x -= OFF.x; L0.y -= OFF.y; L0.z -= OFF.z; X0.copy(car.carGroup.position); X0.x -= OFF.x; X0.z -= OFF.z;
      fronts.update(L0, xong ? 99 : 1); mNuoc.uniforms.uT.value = time % 1000; if (parent.fog) mNuoc.uniforms.uTroi.value.copy(parent.fog.color); cho.update(dt, time, L0, X0, car.speedMS || 0, rain);
    },
    minimap() { // bản đồ nhỏ vẽ từ tim đường + khối nhà
      const n = 1024, h = 330, cv = document.createElement('canvas'), P = (v) => (v + h) / (2 * h) * n, k = n / (2 * h), c = cv.getContext('2d'); cv.width = cv.height = n; c.fillStyle = '#16202b'; c.fillRect(0, 0, n, n);
      const poly = (p) => { c.beginPath(); p.forEach((q, i) => c[i ? 'lineTo' : 'moveTo'](P(q[0]), P(q[1]))); c.closePath(); c.fill(); }; c.fillStyle = '#17405a'; poly(D.ho); c.fillStyle = '#2c3947'; for (const g of gan) poly([[g[0], g[1]], [g[0] + g[2] * g[6], g[1] + g[3] * g[6]], [g[0] + g[2] * g[6] + g[4] * g[7], g[1] + g[3] * g[6] + g[5] * g[7]], [g[0] + g[4] * g[7], g[1] + g[5] * g[7]]]); c.fillStyle = '#3a4a5c'; for (const q of Object.values(D.khoi)) poly(q.p);
      c.lineCap = c.lineJoin = 'round'; for (const [e, col] of [[2, '#0b1220'], [0, '#cbd5e1']]) { c.strokeStyle = c.fillStyle = col; for (const [m, q] of Object.entries(D.tim)) { c.lineWidth = (D.hw[m][0] * 2 + e) * k; c.beginPath(); q.forEach((v, i) => c[i ? 'lineTo' : 'moveTo'](P(v[0]), P(v[1]))); c.stroke(); } c.beginPath(); c.arc(P(0), P(0), (33 + e / 2) * k, 0, 7); c.fill(); } c.fillStyle = '#2f5a2a'; c.beginPath(); c.arc(P(0), P(0), 18 * k, 0, 7); c.fill();
      return [cv, { x0: OFF.x - h, x1: OFF.x + h, z0: OFF.z - h, z1: OFF.z + h }];
    },
  };
  R.buildMs = Math.round(performance.now() - t0); return R;
}
