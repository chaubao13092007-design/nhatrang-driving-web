// MẶT PHỐ TRẦN PHÚ: làm kỹ các nhà ở mặt đường lớn.
//  - xoayRaPho: nhà ống phát sinh quay lưng ra đường lớn thì xoay mặt tiền ra đường
//  - lapTuong: nhà thật OSM (khối hộp trơn) sát đường được lắp mặt tiền: dãy cao thành khách sạn (bộ dựng của facades_nt.js),
//    dãy thấp thành nhà ống có chi tiết riêng từng căn (house_facades.js)
//  - chiaNha / chiTietNha: gộp các ô mặt tiền liền nhau thành từng toà nhà, thêm chi tiết 3D gần xe
//  - dungDe: khối đế khách sạn lớn: sảnh kính, trụ ốp đá, mái đón xe, cột cờ, bồn cây
import * as THREE from 'three';

export const bam = (a, b = 0) => { // số ngẫu nhiên cố định theo toạ độ
  let h = Math.imul(Math.round(a * 10), 374761393) ^ Math.imul(Math.round(b * 10) + 7, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
const fr = (x) => x - Math.floor(x);

// ---------------------------------------------------------------- tìm điểm gần nhất trên đường
export function timDuong(cacDoan) {
  const S = []; for (const p of cacDoan) for (let i = 1; i < p.length; i++) S.push([p[i - 1][0], p[i - 1][1], p[i][0], p[i][1]]);
  return (x, z) => {
    let b = 1e18, bx = 0, bz = 0;
    for (const [ax, az, cx, cz] of S) {
      const ux = cx - ax, uz = cz - az, t = Math.max(0, Math.min(1, ((x - ax) * ux + (z - az) * uz) / (ux * ux + uz * uz || 1))), px = ax + ux * t, pz = az + uz * t, d = (px - x) ** 2 + (pz - z) ** 2;
      if (d < b) { b = d; bx = px; bz = pz; }
    }
    return { d: Math.sqrt(b), x: bx, z: bz };
  };
}

// Nhà ống: [ox, oz, ux, uz, nx, nz, w, d, h, màu]; n hướng vào trong. Lưng gần đường lớn mà mặt tiền thì không → xoay 180°.
export function xoayRaPho(perTile, gan, R = 34) {
  let dem = 0;
  for (const list of perTile.values()) for (const g of list) {
    const [ox, oz, ux, uz, nx, nz, w, d] = g, fx = ox + ux * w / 2, fz = oz + uz * w / 2, q = gan(fx + nx * d, fz + nz * d);
    if (q.d > R || q.d > gan(fx, fz).d - 0.5 * d) continue;
    const vx = q.x - fx - nx * d, vz = q.z - fz - nz * d;
    if (vx * nx + vz * nz < 0.6 * q.d) continue;
    g[0] = ox + ux * w + nx * d; g[1] = oz + uz * w + nz * d; g[2] = -ux; g[3] = -uz; g[4] = -nx; g[5] = -nz; dem++;
  }
  return dem;
}

// Tường các nhà OSM: cạnh chân tường của lưới NT_Bld, đi từ trái sang phải khi đứng ngoài nhìn vào
function* chanTuong(geo) {
  const p = geo.attributes.position, ix = geo.index, n = ix ? ix.count : p.count, V = (k) => { const i = ix ? ix.getX(k) : k; return [p.getX(i), p.getY(i), p.getZ(i)]; };
  for (let k = 0; k < n; k += 3) {
    const T = [V(k), V(k + 1), V(k + 2)], y0 = Math.min(T[0][1], T[1][1], T[2][1]), y1 = Math.max(T[0][1], T[1][1], T[2][1]);
    if (y1 - y0 < 3 || y0 > 1.5) continue;
    const s = [0, 1, 2].filter((i) => T[i][1] < y0 + 0.05); if (s.length !== 2) continue;
    const c = [0, 1, 2].find((i) => T[i][1] >= y0 + 0.05), a = T[(c + 1) % 3], b = T[(c + 2) % 3];
    yield { ax: a[0], az: a[2], bx: b[0], bz: b[2], y0, h: y1 - y0 };
  }
}
const MAU_NHA = [[226, 214, 190], [214, 200, 160], [198, 208, 204], [222, 196, 172], [236, 232, 222], [186, 198, 208], [206, 188, 150], [212, 214, 200]];
/* tiles: [{ geo }], bays: mặt tiền dựng sẵn; tranh(x, z): true = để nguyên (công trình riêng, công sở); chan(x, z): có nhà khác đứng trước
   → { nha: [căn nhà ống ốp vào tường], bays: [ô mặt tiền khách sạn] } */
export function lapTuong({ geos, bays, gan, tranh, chan, R = 46 }) {
  const nha = [], them = [];
  for (const geo of geos) for (const t of chanTuong(geo)) {
    const L = Math.hypot(t.bx - t.ax, t.bz - t.az); if (L < 3 || t.h < 4.5 || t.h > 28.5) continue;
    const ux = (t.bx - t.ax) / L, uz = (t.bz - t.az) / L, mx = (t.ax + t.bx) / 2, mz = (t.az + t.bz) / 2, ox = -uz, oz = ux; // o: hướng ra ngoài
    const q = gan(mx, mz); if (q.d > R || ((q.x - mx) * ox + (q.z - mz) * oz) < 0.62 * q.d) continue;
    if (tranh(mx - ox, mz - oz)) continue;
    // phần tường đã có mặt tiền
    const kin = []; let h0 = 0, mau = 0;
    for (const b of bays) {
      const dx = b[0] - t.ax, dz = b[1] - t.az, a = dx * ux + dz * uz; if (a < -3 || a > L + 3 || Math.abs(dx * ox + dz * oz) > 1.3 || Math.sin(b[2]) * ox + Math.cos(b[2]) * oz < 0.9) continue;
      const w = 2.52 * Math.max(0.78, Math.min(1.28, b[3] / 5)); kin.push([a - w, a + w]); h0 = b[4]; mau = b[7];
    }
    kin.sort((a, b) => a[0] - b[0]); const ho = []; let e = 0;
    for (const [a, b] of kin) { if (a - e > 0.4) ho.push([e, a]); e = Math.max(e, b); } if (L - e > 0.4) ho.push([e, L]);
    for (const [a0, a1] of ho) {
      const R0 = a1 - a0; if (R0 < 2.5) continue;
      const caoTang = kin.length || (t.h > 13.2 && L > 9.5), n = Math.max(1, Math.round(R0 / 5)), w = R0 / n;
      if (caoTang && w >= 3.9 && w <= 6.45) {
        for (let i = 0; i < n; i++) { const a = a0 + (i + 0.5) * w, x = t.ax + ux * a, z = t.az + uz * a; if (!chan(x + ox * 2.5, z + oz * 2.5)) them.push([x, z, Math.atan2(ox, oz), w, h0 || t.h, t.h > 13 ? 2 : 1, 0, mau]); }
        continue;
      }
      const m = Math.max(1, Math.round(R0 / 5.2)), v = R0 / m;
      for (let i = 0; i < m; i++) {
        const a = a0 + i * v, x = t.ax + ux * a + ox * 0.14, z = t.az + uz * a + oz * 0.14, r = bam(x, z);
        if (chan(x + ux * v / 2 + ox * 2.5, z + uz * v / 2 + oz * 2.5)) continue;
        const k = Math.max(1, Math.ceil((t.h - 4.2) / 3.3)) + (r < 0.3 ? 1 : 0);
        nha.push([x, z, ux, uz, -ox, -oz, v, 5, 4 + 3.3 * k, MAU_NHA[Math.floor(fr(r * 17) * MAU_NHA.length)]]);
      }
    }
  }
  return { nha, bays: them };
}

// ---------------------------------------------------------------- gộp ô thành toà nhà
const TUONG = [0xf1ede3, 0xe9dcb6, 0xdfe4e2, 0xd9b99a, 0xc6d3cf, 0xf0e6da, 0xb9c6d2, 0xe6cf9a, 0xcfcac0, 0xe2c4b4, 0xf4f2ee, 0xaeb8b4];
const DA = [0xb9aa90, 0x8f8c86, 0x5a544e, 0xd3cec3, 0x9a7a5c, 0x6f6a66, 0xc2b49c]; // đá ốp chân nhà
const SAT = [0x23272c, 0x2b211b, 0xc9ccce, 0x4c5054];
export function chiaNha(bays) {
  const nha = []; let i = 0; const ra = bays.map((b) => b.slice());
  const noi = (a, b) => { const w = (b) => 2.52 * Math.max(0.78, Math.min(1.28, b[3] / 5)), ux = Math.cos(a[2]), uz = -Math.sin(a[2]), dx = b[0] - a[0], dz = b[1] - a[1], s = dx * ux + dz * uz; return Math.abs(a[2] - b[2]) < 0.05 && Math.abs(a[4] - b[4]) < 0.6 && Math.abs(dx * uz - dz * ux) < 0.5 && Math.abs(s - w(a) - w(b)) < 0.7; };
  // xếp theo hàng: bắt đầu từ ô không có hàng xóm bên trái rồi đi sang phải
  const con = new Set(ra), G = new Map(), key = (x, z) => Math.floor(x / 8) * 100003 + Math.floor(z / 8);
  for (const b of ra) { const k = key(b[0], b[1]); (G.get(k) || G.set(k, []).get(k)).push(b); }
  const gan = (b) => { const o = [], x = Math.floor(b[0] / 8), z = Math.floor(b[1] / 8); for (let a = -1; a <= 1; a++) for (let c = -1; c <= 1; c++) o.push(...(G.get((x + a) * 100003 + z + c) || [])); return o; };
  const phai = (b) => gan(b).find((c) => c !== b && con.has(c) && noi(b, c)), trai = (b) => gan(b).some((c) => c !== b && con.has(c) && noi(c, b));
  const hang = []; for (const b of ra) if (!trai(b)) { const h = [b]; let c = b; while ((c = phai(c)) && !h.includes(c)) h.push(c); hang.push(h); }
  for (const h of hang) {
    h.forEach((b) => con.delete(b)); i = 0; let truoc = -1, muc = [];
    while (i < h.length) {
      const r = bam(h[i][0], h[i][1]), con2 = h.length - i, cao = h[i][4] > 12.5;
      let n = Math.min(con2, cao ? 2 + Math.floor(r * 2.99) : 1 + Math.floor(r * 1.99)); if (con2 - n === 1 && cao) n = con2 > 4 ? n - 1 || 1 : con2;
      const ks = cao && n >= 2 && fr(r * 7) < 0.78, id = nha.length, m = h.slice(i, i + n);
      let mau = Math.floor(fr(r * 23) * TUONG.length); if (mau === truoc) mau = (mau + 5) % TUONG.length; truoc = mau;
      const N = { id, ks, r, mau: TUONG[mau], da: DA[Math.floor(fr(r * 41) * DA.length)], sat: SAT[Math.floor(fr(r * 59) * SAT.length)], bat: fr(r * 83), m };
      m.forEach((b, k) => {
        const giua = ks && (n < 3 ? k === 0 : k === Math.floor(n / 2));
        b[5] = ks ? 2 : fr(r * 31 + k * 0.4) < 0.5 ? 1 : 0; b[8] = id;
        let s = Math.floor(bam(b[0] * 3.1, b[1] * 1.7) * 16); if (giua) s = 0; // không để hai biển giống nhau đứng gần nhau
        for (let t = 0; t < 16 && (muc.includes(s) || ((s === 12 || s === 13 || s === 15) && t < 12 && ks)); t++) s = (s + 5) % 16;
        muc.push(s); if (muc.length > 5) muc.shift(); b[6] = s;
      });
      nha.push(N); i += n;
    }
  }
  return { bays: ra, nha };
}

// Chi tiết 3D của một toà (dùng Buf của house_facades.js): N từ chiaNha, y = cao độ vỉa hè
export function chiTietNha(N, y0) {
  const b0 = N.m[0], bn = N.m[N.m.length - 1], yaw = b0[2], ux = Math.cos(yaw), uz = -Math.sin(yaw), nx = -Math.sin(yaw), nz = -Math.cos(yaw);
  const rong = (b) => 2.52 * Math.max(0.78, Math.min(1.28, b[3] / 5)), w0 = rong(b0), W = (bn[0] - b0[0]) * ux + (bn[1] - b0[1]) * uz + w0 + rong(bn);
  const h = b0[4], nF = Math.max(1, Math.round((h - 4.1) / 3.3)), F = h > 5.4 ? Math.min(b0[5] === 2 ? 7 : 6, nF) : 0, sy = F ? Math.max(0.84, Math.min(1.18, (h - 4.1) / (F * 3.3))) : 1, H = 4.1 + F * 3.3 * sy;
  const k = { ox: b0[0] - ux * w0, oz: b0[1] - uz * w0, ux, uz, nx, nz, y: y0 };
  const cua = N.m.map((b) => ({ a: (b[0] - k.ox) * ux + (b[1] - k.oz) * uz, w: rong(b) }));
  return { x: k.ox + ux * W / 2, z: k.oz + uz * W / 2, W, H, F, sy, k, build(solid, thin, lin8) {
    const { r, ks, bat } = N, c3 = (x) => [lin8((x >> 16) & 255), lin8((x >> 8) & 255), lin8(x & 255)], son = c3(N.mau).map((v) => Math.round(v * 0.86)), da = c3(N.da), sat = c3(N.sat), dam = son.map((v) => Math.round(v * 0.6)), xam = [120, 122, 122], kem = [184, 180, 168];
    const R = (i) => fr(r * (37 + i * 14.3) + i * 0.171); solid.frame(k); thin.frame(k);
    // gờ mái, tường chắn mái, chân tường ốp đá
    const ph = 0.7 + 0.5 * R(1); solid.box(0, W, H, H + ph, -0.18, ks ? 0.86 : 0.3, son, 255, true); solid.box(-0.04, W + 0.04, H + ph, H + ph + 0.1, -0.24, ks ? 1.0 : 0.42, R(2) < 0.5 ? kem : dam, 255, true); solid.box(-0.03, W + 0.03, H - 0.16, H, 0, ks ? 1.04 : 0.5, R(2) < 0.5 ? kem : dam);
    // sân thượng: tum, bồn inox, giàn nước nóng, mái tôn, cục nóng
    const tum = -3.2 - 1.5 * R(3); if (F >= 2) {
      const a0 = 0.4 + (W - 4.4) * R(4); solid.box(a0, a0 + 3.6, H, H + 2.8, tum - 4, tum, son, 255, true); solid.box(a0 - 0.2, a0 + 3.8, H + 2.8, H + 2.95, tum - 4.2, tum + 0.35, kem, 255, true);
      solid.box(a0 + 0.5, a0 + 1.4, H + 0.05, H + 2.1, tum, tum + 0.03, [40, 52, 58]); for (let i = 0; i < (ks ? 3 : 1); i++) solid.tru(a0 + 0.8 + i * 1.15, H + 2.95 + 0.35, tum - 1.6, 0.5, 1.35, [168, 172, 174], 60);
    }
    if (R(5) < 0.55 && W > 7) for (let i = 0; i < Math.min(5, W / 2.6); i++) { const a = 0.8 + i * 2.2; if (a + 1.9 > W) break; thin.quad([[a, H + ph + 0.15, -1.2], [a + 1.9, H + ph + 0.15, -1.2], [a + 1.9, H + ph + 1.05, -2.4], [a, H + ph + 1.05, -2.4]], [[0, 0], [1.9, 0], [1.9, 1.5], [0, 1.5]], [14, 22, 44], 60); solid.tru(a + 0.95, H + ph + 1.2, -2.55, 0.24, 1.8, [150, 152, 152], 60, true); }
    else if (R(6) < 0.5) { const t = [[26, 58, 100], [96, 30, 22], [120, 122, 124], [22, 66, 46]][Math.floor(R(7) * 3.99)]; thin.quad([[0.1, H + 2.7, 0.2], [W - 0.1, H + 2.7, 0.2], [W - 0.1, H + 3.2, -3.6], [0.1, H + 3.2, -3.6]], [[0, 0], [W, 0], [W, 3.8], [0, 3.8]], t, 80); for (let a = 0.15; a < W; a += Math.max(2.4, (W - 0.36) / Math.max(1, Math.round(W / 3.6)))) solid.box(a, a + 0.07, H + ph, H + 2.72, 0.05, 0.12, sat, 255, true); }
    // ống thoát nước giữa hai nhà, dây cáp, hộp điện
    solid.box(-0.05, 0.05, 4.2, H, 0.1, ks ? 0.99 : 0.2, dam); solid.box(0.1, 0.19, 0.2, H, ks ? 0.92 : 0.45, ks ? 1.01 : 0.54, R(8) < 0.6 ? xam : [58, 78, 104]);
    for (let f = 0; f < F; f++) {
      const y = 4.1 + f * 3.3 * sy, hF = 3.3 * sy;
      cua.forEach((q, i) => {
        const s = fr(r * 101 + f * 0.377 + i * 0.619), a0 = q.a - q.w, a1 = q.a + q.w;
        if (ks) {
          if (bat < 0.3) for (const a of [a0 + 0.1, a1 - 0.28]) solid.box(a, a + 0.18, y, y + hF, 0.9, 1.28, R(9) < 0.5 ? [112, 72, 42] : dam); // lam đứng
          else if (bat < 0.55) { solid.box(a0 + 0.25, a1 - 0.25, y + 0.14, y + 0.5, 0.92, 1.24, son, 255, true); thin.quad([[a0 + 0.3, y + 0.4, 1.2], [a1 - 0.3, y + 0.4, 1.2], [a1 - 0.3, y + 0.98 + 0.2 * s, 1.16], [a0 + 0.3, y + 0.98 + 0.2 * s, 1.16]], [[0, 0], [q.w * 2, 0], [q.w * 2, 0.7], [0, 0.7]], [15, 34, 9], 20); solid.box(a0 + 0.32, a1 - 0.32, y + 0.46, y + 0.86 + 0.2 * s, 0.94, 1.14, [12, 28, 8], 20, true); if (s < 0.6) thin.quad([[a0 + 0.4, y - 0.5 * s, 1.27], [a1 - 0.4, y - 0.5 * s, 1.27], [a1 - 0.4, y + 0.55, 1.27], [a0 + 0.4, y + 0.55, 1.27]], [[0, 0.6], [q.w * 2, 0.6], [q.w * 2, 0], [0, 0]], [13, 30, 8], 20); } // bồn cây rủ
          else if (bat < 0.75) for (let e = 0; e < 4; e++) solid.box(a0 + 0.2, a1 - 0.2, y + hF - 0.36 - e * 0.13, y + hF - 0.32 - e * 0.13, 0.86, 1.12, sat); // lam ngang che nắng
          if (s < 0.5) solid.box(a1 - 1.2, a1 - 0.36, y + 0.22, y + 0.8, 0.42, 0.74, kem, 40, true);
          if (s > 0.7) { solid.box(a0 + 0.7, a0 + 1.15, y + 0.2, y + 0.62, 0.35, 0.75, [92, 62, 40], 255, true); solid.box(a0 + 0.7, a0 + 1.15, y + 0.62, y + 1.0, 0.33, 0.4, [92, 62, 40], 255, true); solid.box(a0 + 1.4, a0 + 1.8, y + 0.2, y + 0.65, 0.35, 0.72, [150, 146, 138], 255, true); } // bàn ghế ban công
        } else {
          if (s < 0.34) { const e = a0 + 0.6 + 1.6 * s; solid.box(e, e + 1.1, y + 0.2, y + 0.46, 0.45, 0.72, [118, 60, 40], 255, true); solid.box(e - 0.06, e + 1.16, y + 0.46, y + 0.86 + s, 0.38, 0.78, [24, 52, 16], 20, true); }
          else if (s < 0.6) { solid.box(a0 + 0.3, a1 - 0.3, y + 2.86 * sy, y + 2.94 * sy, 0.1, 0.95, dam, 255); }
          if (s > 0.85) { const D = 0.62, M = [[150, 40, 40], [40, 70, 130], [200, 198, 190], [60, 110, 90], [190, 150, 60], [34, 36, 42]]; solid.box(a0 + 0.2, a1 - 0.2, y + 2.2, y + 2.215, D, D + 0.015, sat); for (let e = 0, a = a0 + 0.5; a < a1 - 0.9; e++) { const w = 0.34 + 0.2 * fr(s * 13 + e * 0.37), l = 0.5 + 0.4 * fr(s * 29 + e * 0.53); thin.quad([[a, y + 2.2 - l, D + 0.02], [a + w, y + 2.2 - l, D + 0.02], [a + w, y + 2.2, D + 0.02], [a, y + 2.2, D + 0.02]], [[0, 0], [w, 0], [w, l], [0, l]], M[Math.floor(fr(s * 47 + e * 0.29) * 5.99)]); a += w + 0.12; } }
        }
      });
    }
    // tầng trệt: bậc thềm, hộp đèn vẫy, camera, cục nóng trên mái hiên, dây điện chùm
    cua.forEach((q, i) => {
      const s = fr(r * 57 + i * 0.41), a0 = q.a - q.w, a1 = q.a + q.w; solid.box(a0 + 0.35, a1 - 0.35, -0.02, 0.13, 0.36, 0.95, da); solid.box(a0 + 0.35, a1 - 0.35, -0.02, 0.05, 0.95, 1.25, da);
      if (s < 0.45) { solid.box(a1 - 0.2, a1 - 0.08, 2.95, 3.85, 0.5, 1.3, [[150, 30, 26], [18, 80, 120], [200, 196, 184], [20, 92, 60], [190, 120, 20]][Math.floor(s * 11)], 50, true); }
      if (s > 0.55) solid.box(a0 + 0.3, a0 + 1.12, 4.12, 4.68, 0.35, 0.67, kem, 40, true);
    });
    solid.box(0, W, 4.0, 4.14, 0, ks ? 1.12 : 0.86, ks ? kem : dam);
  } };
}

// ---------------------------------------------------------------- biển dọc và chữ trên mái của khách sạn
const TEN = ['SAO BIỂN', 'HẢI ÂU', 'BIỂN XANH', 'NẮNG VÀNG', 'SÓNG BIỂN', 'HOÀNG YẾN', 'PHỐ BIỂN', 'SAN HÔ', 'THANH BÌNH', 'BÌNH MINH', 'NGỌC TRAI', 'HƯƠNG BIỂN', 'GIÓ BIỂN', 'ÁNH DƯƠNG', 'CÁNH BUỒM', 'BẠCH DƯƠNG'];
const NEN = ['#7d1f1c', '#0d3f63', '#123f35', '#2a2320', '#8a5a14', '#33265a', '#0f4f5a', '#5a1838'];
export function bienKhachSan(parent, nha, ct, layer) {
  const cv = document.createElement('canvas'); cv.width = 1024; cv.height = 1536; const g = cv.getContext('2d'); g.textAlign = 'center'; g.textBaseline = 'middle';
  TEN.forEach((t, i) => {
    const x = (i % 8) * 128, y = Math.floor(i / 8) * 512; g.fillStyle = NEN[i % 8]; g.fillRect(x, y, 128, 512); g.strokeStyle = '#e8d9a8'; g.lineWidth = 5; g.strokeRect(x + 7, y + 7, 114, 498);
    g.fillStyle = '#fff4d2'; g.font = '700 21px Arial'; g.fillText('KHÁCH SẠN', x + 64, y + 34); const s = t.replace(' ', '·'), cao = Math.min(58, 404 / s.length); g.font = `800 ${Math.round(cao * 0.88)}px Arial`; [...s].forEach((c, k) => { if (c !== '·') g.fillText(c, x + 64, y + 72 + cao * (k + 0.5)); }); g.fillStyle = '#ffcf4a'; g.font = '26px Arial'; g.fillText('★★★', x + 64, y + 486);
    const X = (i % 2) * 512, Y = 1024 + Math.floor(i / 2) * 64; g.fillStyle = '#15181c'; g.fillRect(X, Y, 512, 64); g.fillStyle = ['#fff1c8', '#ffd65a', '#ffffff', '#9fe3ff'][i % 4]; g.font = '800 44px Arial'; g.fillText(t + ' HOTEL', X + 256, Y + 35, 490);
  });
  const map = new THREE.CanvasTexture(cv); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8;
  const P = [], U = [], I = [], NN = [], quad = (p, n, u0, v0, u1, v1) => { const b = P.length / 3; p.forEach((q) => { P.push(...q); NN.push(...n); }); U.push(u0, v0, u1, v0, u1, v1, u0, v1); I.push(b, b + 1, b + 2, b, b + 2, b + 3); };
  const T = nha.filter((n) => n.ks); T.forEach((n, j) => {
    const c = ct[n.id], { k, W, H, F } = c; if (F < 3) return; const i = (j * 5 + Math.floor(n.r * 3)) % 16, pt = (a, y, z) => [k.ox + k.ux * a - k.nx * z, k.y + y, k.oz + k.uz * a - k.nz * z];
    const u0 = (i % 8) / 8, v1 = 1 - Math.floor(i / 8) / 3, u1 = u0 + 1 / 8, v0 = v1 - 1 / 3, cao = Math.min(6.4, H - 6.2), a = 0.32, y1 = H - 0.9, y2 = y1 - cao, z0 = 1.12, z1 = z0 + cao / 4;
    quad([pt(a - 0.09, y2, z0), pt(a - 0.09, y2, z1), pt(a - 0.09, y1, z1), pt(a - 0.09, y1, z0)], [-k.ux, 0, -k.uz], u0, v0, u1, v1); quad([pt(a + 0.09, y2, z1), pt(a + 0.09, y2, z0), pt(a + 0.09, y1, z0), pt(a + 0.09, y1, z1)], [k.ux, 0, k.uz], u0, v0, u1, v1);
    quad([pt(a - 0.09, y2, z1), pt(a + 0.09, y2, z1), pt(a + 0.09, y1, z1), pt(a - 0.09, y1, z1)], [-k.nx, 0, -k.nz], u0 + 0.004, v0 + 0.004, u0 + 0.008, v0 + 0.008);
    const w = Math.min(W - 1, 8.8), X = (i % 2) * 0.5, V = 1 - (1024 + Math.floor(i / 2) * 64) / 1536, hh = w / 8; if (n.bat > 0.4) quad([pt(W / 2 - w / 2, H + 1.5, 0.3), pt(W / 2 + w / 2, H + 1.5, 0.3), pt(W / 2 + w / 2, H + 1.5 + hh, 0.3), pt(W / 2 - w / 2, H + 1.5 + hh, 0.3)], [-k.nx, 0, -k.nz], X + 0.002, V - 64 / 1536 + 0.002, X + 0.498, V - 0.002);
  });
  if (!I.length) return null;
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(NN, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); geo.setIndex(I); geo.computeBoundingSphere();
  const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map, roughness: 0.42, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: 0, side: THREE.DoubleSide })); m.name = m.material.name = 'NT_BienKhachSan'; m.layers.set(layer); m.receiveShadow = true; parent.add(m); return m;
}

// ---------------------------------------------------------------- khối đế khách sạn lớn
/* k: { box(mat, w, h, d, x, y, z, bóng), them(mat, geo, x, y, z), bui: [], toW(x, z) }, v: { da, vien, kinh, sanh, sang, kl, co } */
export function dungDe(k, v, { w, d, h, y0 = 0.15, chinh = [1, 0], mai = true, tang = 3.9 }) {
  const { box } = k, H1 = 5.2;
  for (const [ex, ez] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const la = ex === chinh[0] && ez === chinh[1]; if (ex === -chinh[0] && ez === -chinh[1]) continue; // mặt lưng không ai thấy
    const L = Math.abs(ex) > 0.5 ? d : w, D = (Math.abs(ex) > 0.5 ? w : d) / 2, n = Math.max(3, Math.round(L / 5.4)), b = L / n;
    // (a dọc mặt, ra ngoài e): đổi sang toạ độ của toà nhà
    const B = (mat, sa, sy, se, a, y, e, bong = false) => Math.abs(ex) > 0.5 ? box(mat, se, sy, sa, ex * (D + e), y0 + y, -ex * a, bong) : box(mat, sa, sy, se, ez * a, y0 + y, ez * (D + e), bong);
    B(v.da, L + 0.9, 0.45, 0.5, 0, 0.22, 0.2); // bệ đá
    for (let i = 0; i <= n; i++) B(v.da, 0.85, h, 0.6, -L / 2 + i * b, h / 2, 0.24, true); // trụ ốp đá suốt chiều cao
    B(v.sanh, L - 0.4, H1 - 0.6, 0.12, 0, H1 / 2 + 0.1, 0.05); // sảnh kính
    for (let i = 0; i < n; i++) { const a = -L / 2 + (i + 0.5) * b; for (const t of [-0.27, 0, 0.27]) B(v.kl, 0.07, H1 - 0.6, 0.1, a + t * b, H1 / 2 + 0.1, 0.14); B(v.kl, b - 0.85, 0.08, 0.12, a, 3.1, 0.15); B(v.kl, b - 0.85, 0.16, 0.14, a, 0.52, 0.15); }
    B(v.vien, L + 1.6, 0.42, 1.7, 0, H1 + 0.1, 0.75, true); B(v.sang, L + 1.2, 0.05, 0.12, 0, H1 - 0.14, 1.35); // mái hắt chạy dài + dải đèn
    const nT = Math.max(1, Math.floor((h - H1 - 1.6) / tang)), hT = (h - H1 - 1.4) / nT;
    for (let f = 0; f < nT; f++) {
      const y = H1 + 0.5 + f * hT; B(v.kinh, L - 0.6, hT - 0.9, 0.1, 0, y + hT / 2, 0.05); B(v.vien, L + 0.5, 0.32, 0.72, 0, y + hT - 0.1, 0.24, true);
      for (let i = 0; i < n; i++) for (let e = 1; e < 4; e++) B(v.vien, 0.12, hT - 0.4, 0.34, -L / 2 + (i + e / 4) * b, y + hT / 2 - 0.05, 0.22); // lam đứng
    }
    B(v.vien, L + 1.4, 0.55, 1.1, 0, h - 0.1, 0.35, true); B(v.da, L + 0.9, 0.5, 0.7, 0, h - 0.65, 0.2);
    if (mai && h > 9) { B(v.kinhLan, L, 1.05, 0.05, 0, h + 0.7, 0.55); B(v.kl, L, 0.07, 0.09, 0, h + 1.24, 0.55); for (let i = 0; i < n * 2; i++) { const a = -L / 2 + (i + 0.5) * b / 2, e = -0.7; const [x, z] = Math.abs(ex) > 0.5 ? [ex * (D + e), -ex * a] : [ez * a, ez * (D + e)]; k.bui.push([x, y0 + h + 0.1, z, 0.75, 1.25]); } } // vườn trên khối đế
    if (la) { // cửa chính: mái đón xe, cột, cửa xoay, thềm, cột cờ, chậu cây
      const S = Math.min(17, L * 0.36), sau = 4.6; B(v.vien, S, 0.65, sau, 0, H1 - 0.05, sau / 2 + 0.4, true); B(v.sang, S - 1.2, 0.04, sau - 1.3, 0, H1 - 0.4, sau / 2 + 0.4); B(v.vang, S + 0.1, 0.12, sau + 0.1, 0, H1 + 0.3, sau / 2 + 0.4);
      for (const a of [-S / 2 + 0.8, -S / 6, S / 6, S / 2 - 0.8]) { B(v.da, 0.7, H1 - 0.4, 0.7, a, H1 / 2 - 0.2, sau - 0.1, true); B(v.vang, 0.78, 0.14, 0.78, a, 0.62, sau - 0.1); }
      B(v.da, S - 0.6, 0.16, sau + 0.9, 0, 0.08, sau / 2 + 0.4); B(v.tham, 2.6, 0.02, sau + 0.6, 0, 0.175, sau / 2 + 0.4); B(v.sanh, 3.6, 3.3, 1.1, 0, 1.85, 0.6); for (const a of [-1.8, -0.6, 0.6, 1.8]) B(v.vang, 0.09, 3.3, 1.16, a, 1.85, 0.6); B(v.vang, 3.8, 0.35, 1.3, 0, 3.6, 0.62);
      for (const s of [-1, 1]) for (let i = 0; i < 3; i++) { const a = s * (S / 2 + 1.6 + i * 1.5); if (Math.abs(a) > L / 2 - 1) continue; B(v.kl, 0.1, 9.5, 0.1, a, 4.75, 3.6); B(v.co[(i + (s > 0 ? 3 : 0)) % v.co.length], 1.25, 0.85, 0.03, a + 0.68, 8.9, 3.6); }
      for (let i = 0; i < n; i++) { const a = -L / 2 + (i + 0.5) * b; if (Math.abs(a) < S / 2 + 0.6) continue; B(v.da, b - 1.6, 0.55, 0.9, a, 0.28, 1.5, true); for (let e = -2; e <= 2; e++) { const t = a + e * (b - 2.4) / 4; const [x, z] = Math.abs(ex) > 0.5 ? [ex * (D + 1.5), -ex * t] : [ez * t, ez * (D + 1.5)]; k.bui.push([x, y0 + 0.5, z, 0.55, 0.8]); } }
    }
  }
}
