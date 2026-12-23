// NGƯỜI ĐI BỘ quanh xe người chơi: đi dọc vỉa hè (assets/data/nt_walkways.bin), dạo quảng trường và bãi cát, đứng nói
// chuyện theo nhóm, chờ rồi qua đường trên vạch, né xe người chơi. Không có cảnh tông người: xe tới sát thì nhảy tránh.
// Công bố ctx.crowd.crossers = [{x, z, vx, vz}] (người đang ở dưới lòng đường) để xe AI nhường.
// Giao thông (nếu có) trả lời ctx.map.trafficNT.canCross(x, z, dx, dz): (x, z) chỗ đứng chờ, (dx, dz) hướng sang (đơn vị).
import { registerFeature } from '../core/features.js';
import { assetUrl } from '../core/asset_versions.js';
import { PeopleRenderer } from '../people_nt.js';
import { NGUOI, bienDich, napNguoi } from '../nguoi_that.js';
import { LAYER_MAIN_ONLY } from '../city_nt.js';

const MAX_BY_PRESET = { Thap: 60, Vua: 130, Cao: 220, SieuThuc: 300 };
const CAP = 300;
const R_SPAWN = 200, R_DROP = 230, CELL = 32;
const M_PER_PERSON = 9;                       // m lối đi (đã nhân mật độ) cho 1 người
const H_WALK = 0.15;
const WALK = 0, WAIT = 1, STAND = 2;          // trạng thái
const smooth = (t) => { t = t < 0 ? 0 : t > 1 ? 1 : t; return t * t * (3 - 2 * t); };
const rand = Math.random;

// ------------------------------------------------------------------ đồ thị lối đi
function parseWalkways(buf) {
  const v = new DataView(buf);
  if (v.getUint32(0, false) !== 0x4e54574b) throw new Error('nt_walkways.bin sai định dạng');
  const nc = v.getUint32(8, true), nl = v.getUint32(12, true);
  const x = [], z = [], y = [], zone = [], ea = [], eb = [], ek = [];
  let o = 16;
  for (let c = 0; c < nc; c++) {
    const n = v.getUint16(o, true), kind = v.getUint8(o + 2);
    o += 4;
    for (let i = 0; i < n; i++) {
      const id = x.length;
      x.push(v.getInt16(o, true) / 4); z.push(v.getInt16(o + 2, true) / 4);
      o += 4;
      if (kind === 2) { y.push(v.getInt16(o, true) / 100); o += 2; } else y.push(H_WALK);
      zone.push(kind);
      if (i) { ea.push(id - 1); eb.push(id); ek.push(0); }
    }
  }
  for (let i = 0; i < nl; i++, o += 9) { ea.push(v.getUint32(o, true)); eb.push(v.getUint32(o + 4, true)); ek.push(v.getUint8(o + 8)); }
  const nn = x.length, ne = ea.length;
  const head = new Int32Array(nn + 1);
  for (let e = 0; e < ne; e++) { head[ea[e]]++; head[eb[e]]++; }
  for (let i = 1; i <= nn; i++) head[i] += head[i - 1];
  const adj = new Int32Array(ne * 2);
  const curb = new Uint8Array(nn);
  for (let e = 0; e < ne; e++) {
    adj[--head[ea[e]]] = e; adj[--head[eb[e]]] = e;
    if (ek[e] === 1) curb[ea[e]] = curb[eb[e]] = 1;
  }
  return { x: Float32Array.from(x), y: Float32Array.from(y), z: Float32Array.from(z), zone, ea: Int32Array.from(ea), eb: Int32Array.from(eb), ek: Uint8Array.from(ek), head, adj, curb, ne };
}

async function zoneSampler() { // cùng ảnh, cùng khung với city_nt.js: kênh đỏ = khu thương mại
  try {
    const bmp = await createImageBitmap(await (await fetch(assetUrl('./assets/textures/NT_ZoneMask.png'))).blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
    const cv = document.createElement('canvas');
    cv.width = bmp.width; cv.height = bmp.height;
    const c2 = cv.getContext('2d', { willReadFrequently: true });
    c2.drawImage(bmp, 0, 0);
    const d = c2.getImageData(0, 0, cv.width, cv.height).data, w = cv.width, h = cv.height;
    return (x, z) => d[(Math.min(h - 1, Math.max(0, ((z + 3478.1) / 6305.4 * h) | 0)) * w + Math.min(w - 1, Math.max(0, ((x + 4021.1) / 5984.5 * w) | 0))) * 4] > 71;
  } catch { return () => false; }
}

function indexEdges(G, city, commercial) {
  const weight = new Float32Array(G.ne), len = new Float32Array(G.ne), grid = new Map();
  for (let e = 0; e < G.ne; e++) {
    const a = G.ea[e], b = G.eb[e];
    len[e] = Math.hypot(G.x[b] - G.x[a], G.z[b] - G.z[a]);
    if (G.ek[e] !== 0 || len[e] < 0.3) continue; // không sinh người giữa lòng đường
    const mx = (G.x[a] + G.x[b]) / 2, mz = (G.z[a] + G.z[b]) / 2;
    let d;
    if (G.zone[a] === 1) d = 0.75;                                    // quảng trường
    else if (G.zone[a] === 2) d = 0.5;                                // bãi cát
    else if (city?.roadInfo?.(mx, mz)?.name === 'Trần Phú') d = 1.0;
    else d = commercial(mx, mz) ? 0.45 : 0.13;                        // phố buôn bán / khu dân cư
    weight[e] = d * len[e];
    const key = Math.floor(mx / CELL) * 4096 + Math.floor(mz / CELL);
    let cell = grid.get(key);
    if (!cell) grid.set(key, cell = []);
    cell.push(e);
  }
  return { weight, len, grid };
}

// ------------------------------------------------------------------ đám đông
class Crowd {
  constructor(G, idx, view) {
    this.G = G; this.idx = idx; this.view = view;
    this.people = Array.from({ length: CAP }, (_, i) => ({
      on: false, id: i, x: 0, y: 0, z: 0, yaw: 0, speed: 0, phase: 0, style: 0, seed: 0, scale: 1, talk: false,
      look: PeopleRenderer.look(0, 0), a: 0, b: 0, e: 0, t: 0, len: 1, v0: 1.2, lat: 0, latWant: 0, lx: 0, lz: 0, dx: 0, dz: 0,
      state: WALK, timer: 0, next: -1, yawWant: 0, leader: null, side: 0, hop: 0, vx: 0, vz: 0, onRoad: false, pause: 0, acc: 0,
    }));
    this.count = 0; this.max = MAX_BY_PRESET.Vua; this.target = 0;
    this.near = new Int32Array(12000); this.cum = new Float32Array(12000); this.nNear = 0; this.sumW = 0;
    this.cx = 1e9; this.cz = 1e9;
    this.hashHead = new Int32Array(1024); this.hashNext = new Int32Array(CAP);
    this.frame = 0;
    this.crossers = []; this.crossPool = Array.from({ length: CAP }, () => ({ x: 0, z: 0, vx: 0, vz: 0 }));
    this.car = { x: 0, z: 0, fx: 0, fz: -1, vx: 0, vz: 0, v: 0, has: false };
    this.cam = { x: 0, z: 0, fx: 0, fz: -1 };
  }

  gather(cx, cz) {
    this.cx = cx; this.cz = cz;
    const { grid, weight } = this.idx, G = this.G;
    let n = 0, sum = 0;
    const i1 = Math.floor((cx + R_SPAWN) / CELL), j1 = Math.floor((cz + R_SPAWN) / CELL);
    for (let i = Math.floor((cx - R_SPAWN) / CELL); i <= i1; i++) {
      for (let j = Math.floor((cz - R_SPAWN) / CELL); j <= j1; j++) {
        const cell = grid.get(i * 4096 + j);
        if (!cell) continue;
        for (let k = 0; k < cell.length && n < this.near.length; k++) {
          const e = cell[k], a = G.ea[e];
          if ((G.x[a] - cx) ** 2 + (G.z[a] - cz) ** 2 > R_SPAWN * R_SPAWN) continue;
          sum += weight[e];
          this.near[n] = e; this.cum[n] = sum; n++;
        }
      }
    }
    this.nNear = n; this.sumW = sum;
  }

  pickEdge() {
    const r = rand() * this.sumW;
    let lo = 0, hi = this.nNear - 1;
    while (lo < hi) { const m = (lo + hi) >> 1; if (this.cum[m] < r) lo = m + 1; else hi = m; }
    return this.near[lo];
  }

  free() {
    for (let i = 0; i < CAP; i++) if (!this.people[i].on) return this.people[i];
    return null;
  }

  dress(p, style, seed) {
    p.style = style; p.seed = seed;
    PeopleRenderer.look(style, seed, p.look);
    p.scale = p.look.height / 1.65;
  }

  setEdge(p, e, from) {
    const G = this.G;
    p.e = e; p.a = from; p.b = G.ea[e] === from ? G.eb[e] : G.ea[e];
    p.len = Math.max(0.05, this.idx.len[e]);
    p.t = 0; p.next = -1;
  }

  // sinh 1 người (hoặc 1 nhóm 2–3); `anywhere`: mới vào vùng/dịch chuyển nên được hiện cả trước mặt
  spawn(env, anywhere) {
    if (!this.nNear || this.sumW <= 0) return false;
    const G = this.G, e = this.pickEdge(), u = rand();
    const a = G.ea[e], b = G.eb[e];
    const x = G.x[a] + (G.x[b] - G.x[a]) * u, z = G.z[a] + (G.z[b] - G.z[a]) * u;
    const dx = x - this.cam.x, dz = z - this.cam.z, d = Math.hypot(dx, dz);
    if (!anywhere && d < 60 && dx * this.cam.fx + dz * this.cam.fz > d * 0.35) return false;
    if (this.car.has && (x - this.car.x) ** 2 + (z - this.car.z) ** 2 < (anywhere ? 100 : 400)) return false;
    const p = this.free();
    if (!p) return false;
    const zone = G.zone[a];
    const r = rand();
    const style = zone === 2 ? (r < 0.75 ? 0 : r < 0.9 ? 1 : 3)
      : zone === 1 ? (r < 0.45 ? 0 : r < 0.65 ? 1 : r < 0.8 ? 2 : 3)
        : (r < 0.15 ? 0 : r < 0.55 ? 1 : r < 0.75 ? 2 : 3);
    this.dress(p, style, (rand() * 1e9) | 0);
    const rev = rand() < 0.5;
    this.setEdge(p, e, rev ? b : a);
    p.t = (rev ? 1 - u : u) * p.len;
    const runner = env.jog && zone !== 0 && style === 0 && rand() < 0.22;
    p.v0 = runner ? 2.6 + rand() * 0.6 : (p.look.female ? 0.95 : 1.05) + rand() * 0.4;
    p.speed = p.v0;
    p.state = WALK; p.timer = 0; p.leader = null; p.talk = false;
    p.pause = 15 + rand() * 90;
    p.latWant = runner ? 0 : (rand() - 0.5) * (zone ? 0.9 : 0.4);
    p.lat = p.latWant;
    p.dx = p.dz = p.lx = p.lz = 0; p.hop = 0; p.acc = 0; p.onRoad = false;
    p.phase = rand();
    p.x = x; p.z = z; p.y = G.y[a] + (G.y[b] - G.y[a]) * u;
    const sign = rev ? -1 : 1;
    p.yaw = Math.atan2((G.x[b] - G.x[a]) * sign, (G.z[b] - G.z[a]) * sign);
    p.yawWant = p.yaw;
    p.on = true; this.count++;

    const g = rand();
    if (runner || g > 0.3) return true;
    const stand = g < (zone ? 0.14 : 0.08), size = rand() < 0.75 ? 2 : 3;
    if (stand) {
      // đứng thành vòng nhỏ quay mặt vào nhau
      const a0 = rand() * 6.283;
      p.state = STAND; p.timer = 25 + rand() * 60; p.speed = 0; p.talk = true;
      p.x = x + Math.sin(a0) * 0.45; p.z = z + Math.cos(a0) * 0.45; p.yaw = a0 + Math.PI;
      p.dx = p.x - x; p.dz = p.z - z;
    }
    for (let k = 1; k < size && this.count < this.max; k++) {
      const q = this.free();
      if (!q) break;
      this.dress(q, rand() < 0.7 ? style : (rand() * 4) | 0, (rand() * 1e9) | 0);
      Object.assign(q, { on: true, a: p.a, b: p.b, e: p.e, t: p.t, len: p.len, v0: p.v0, speed: p.speed, phase: rand(), y: p.y,
        state: p.state, timer: p.timer, next: -1, latWant: 0, lat: 0, lx: 0, lz: 0, dx: 0, dz: 0, hop: 0, acc: 0, onRoad: false, pause: 1e9, talk: false, yawWant: p.yaw });
      if (stand) {
        const ang = p.yaw + Math.PI + k * 6.283 / size;
        q.leader = null;
        q.x = x + Math.sin(ang) * 0.45; q.z = z + Math.cos(ang) * 0.45; q.yaw = ang + Math.PI;
        q.dx = q.x - x; q.dz = q.z - z;
        q.talk = k === 2;
      } else {
        q.leader = p; q.side = k === 1 ? 0.55 : -0.55;
        q.x = p.x + Math.cos(p.yaw) * q.side; q.z = p.z - Math.sin(p.yaw) * q.side; q.yaw = p.yaw;
      }
      this.count++;
    }
    return true;
  }

  drop(p) {
    p.on = false; this.count--;
    for (let i = 0; i < CAP; i++) if (this.people[i].leader === p) this.detach(this.people[i]);
  }

  // người trong nhóm tách ra đi riêng từ cạnh của trưởng nhóm
  detach(p) {
    const l = p.leader;
    if (!l) return;
    this.setEdge(p, l.e, l.a);
    p.t = l.t; p.leader = null; p.pause = 20 + rand() * 60;
    p.dx = p.x - (this.G.x[p.a] + (this.G.x[p.b] - this.G.x[p.a]) * (p.t / p.len));
    p.dz = p.z - (this.G.z[p.a] + (this.G.z[p.b] - this.G.z[p.a]) * (p.t / p.len));
    p.lx = p.lz = 0;
  }

  // chọn cạnh tiếp theo ở nút p.b
  choose(p) {
    const G = this.G, n = p.b;
    let hx = G.x[p.b] - G.x[p.a], hz = G.z[p.b] - G.z[p.a];
    const L = Math.hypot(hx, hz) || 1; hx /= L; hz /= L;
    let total = 0, best = -1;
    for (let k = G.head[n]; k < G.head[n + 1]; k++) {
      const e = G.adj[k], m = G.ea[e] === n ? G.eb[e] : G.ea[e];
      if (e === p.e) continue;
      const vx = G.x[m] - G.x[n], vz = G.z[m] - G.z[n], l = Math.hypot(vx, vz) || 1;
      const dot = (vx * hx + vz * hz) / l;
      let w = 0.06 + Math.max(0, dot + 0.25) ** 3;
      if (G.ek[e] === 1) w *= p.v0 > 2 ? 0.05 : 2.5;
      else if (G.curb[m]) w *= 2.5;
      total += w;
      if (rand() * total < w) best = e;
    }
    return best < 0 ? p.e : best; // cụt đường thì quay lại
  }

  // xe người chơi có kịp tới đoạn qua đường trong lúc người đang đi ngang không
  carBlocks(x0, z0, x1, z1, secs) {
    const c = this.car;
    if (!c.has) return false;
    const mx = (x0 + x1) / 2, mz = (z0 + z1) / 2, half = Math.hypot(x1 - x0, z1 - z0) / 2;
    const rx = mx - c.x, rz = mz - c.z, d = Math.hypot(rx, rz);
    if (c.v < 0.8) return d < half + 2.5;
    const along = (rx * c.vx + rz * c.vz) / c.v, lat = Math.abs(rx * c.vz - rz * c.vx) / c.v;
    return along > -3 && lat < half + 3 && along < c.v * (secs + 1.5) + 6;
  }

  stepOne(p, dt, env) {
    const G = this.G, c = this.car;
    const ox = p.x, oz = p.z;
    if (p.leader) { this.follow(p, dt); }
    else {
      let want = p.state === WALK ? p.v0 : 0;
      if (p.state === STAND) {
        p.timer -= dt;
        if (p.timer <= 0) { p.state = WALK; p.talk = false; p.pause = 30 + rand() * 80; }
      } else if (p.state === WAIT) {
        p.timer -= dt;
        const e = p.next, m = G.ea[e] === p.b ? G.eb[e] : G.ea[e];
        const x0 = G.x[p.b], z0 = G.z[p.b], l = this.idx.len[e] || 1;
        const dx = (G.x[m] - x0) / l, dz = (G.z[m] - z0) / l;
        p.yawWant = Math.atan2(dx, dz);
        p.pause -= dt;
        if (p.timer <= 0) {
          p.timer = 0.4;
          const ok = env.traffic ? env.traffic.canCross(x0, z0, dx, dz) !== false : true;
          if (ok && !this.carBlocks(x0, z0, G.x[m], G.z[m], l / 1.3)) {
            p.state = WALK; this.setEdge(p, e, p.b); want = p.v0;
          } else if (p.pause < -40) { p.state = WALK; p.pause = 40; this.setEdge(p, p.e, p.b); } // chờ lâu quá thì quay lại
        }
      } else {
        p.pause -= dt;
        if (p.pause <= 0 && G.ek[p.e] === 0 && p.v0 < 2) { p.state = STAND; p.timer = 4 + rand() * 14; p.talk = false; }
        if (G.ek[p.e] === 1) want = Math.max(p.v0, 1.25);
      }
      p.speed += Math.max(-4 * dt, Math.min(2.5 * dt, want - p.speed));
      if (p.state === WALK) {
        p.t += p.speed * dt;
        for (let guard = 0; p.t >= p.len && guard < 4; guard++) {
          const over = p.t - p.len;
          const e = this.choose(p);
          if (G.ek[e] === 1 && G.ek[p.e] !== 1) { // tới mép đường: đứng chờ
            p.t = p.len; p.next = e; p.state = WAIT; p.timer = 0.6 + rand() * 1.8; p.pause = 0;
            break;
          }
          this.setEdge(p, e, p.b); p.t = over;
        }
      }
      const a = p.a, b = p.b, u = Math.min(1, p.t / p.len), ex = G.x[b] - G.x[a], ez = G.z[b] - G.z[a];
      if (p.state === WALK && p.len > 0.3) p.yawWant = Math.atan2(ex, ez);
      // lệch ngang riêng từng người (đi bên phải), đổi từ từ để góc phố không giật
      const kind = G.ek[p.e], il = 1 / (Math.hypot(ex, ez) || 1);
      const lat = kind ? p.latWant * 0.5 : p.lat;
      const wx = -ez * il * lat, wz = ex * il * lat, k = Math.min(1, dt * 1.2);
      if (p.state === WALK) { p.lx += (wx - p.lx) * k; p.lz += (wz - p.lz) * k; }
      p.x = G.x[a] + ex * u + p.lx + p.dx;
      p.z = G.z[a] + ez * u + p.lz + p.dz;
      // cao độ: cạnh qua đường bước xuống lòng đường (0 m) rồi bước lên
      if (kind) {
        const edge = Math.min(p.t, p.len - p.t);
        p.y = H_WALK * (1 - smooth((edge - 0.15) / 0.4));
      } else p.y = G.y[a] + (G.y[b] - G.y[a]) * u;
      p.onRoad = kind !== 0 && p.y < 0.08;
    }

    // ---- né xe người chơi ----
    let fleeing = false;
    if (c.has) {
      const rx = p.x - c.x, rz = p.z - c.z, d2 = rx * rx + rz * rz;
      if (d2 < 900) {
        if (c.v > 1.5) {
          const along = (rx * c.vx + rz * c.vz) / c.v, lat = (rx * -c.vz + rz * c.vx) / c.v;
          if (along > 0 && Math.abs(lat) < 1.6 && (along - 2.3) / c.v < 2.5) {
            fleeing = true;
            if (p.state === STAND) { p.state = WALK; p.talk = false; }
            if (p.leader) this.detach(p);
            if (this.G.ek[p.e] === 1 && p.t < p.len * 0.45 && p.state === WALK) { // vừa bước xuống: lùi lại lên vỉa hè
              const t = p.t; this.setEdge(p, p.e, p.b); p.t = p.len - t;
            }
            const side = lat >= 0 ? 1 : -1, step = 3.2 * dt;
            if (p.dx * p.dx + p.dz * p.dz < 9) {
              p.dx += -c.vz / c.v * side * step; p.dz += c.vx / c.v * side * step;
              p.x += -c.vz / c.v * side * step; p.z += c.vx / c.v * side * step;
            }
          }
        }
        // chốt chặn cuối: điểm lọt vào khung xe (nới 0,35 m) thì nhảy hẳn ra bên hông
        const lz = rx * c.fx + rz * c.fz, lx = rx * -c.fz + rz * c.fx;
        if (Math.abs(lz) < 2.6 && Math.abs(lx) < 1.25) {
          const push = (lx >= 0 ? 1.27 : -1.27) - lx;
          p.dx += -c.fz * push; p.dz += c.fx * push;
          p.x += -c.fz * push; p.z += c.fx * push;
          if (p.leader) this.detach(p);
          if (p.hop <= 0 && c.v > 1.5) p.hop = 0.4;
          fleeing = true;
        }
      }
    }
    if (!fleeing && p.state !== STAND && !p.leader && (p.dx || p.dz)) { // hết nguy: đi dần về lối
      const l = Math.hypot(p.dx, p.dz), k = Math.max(0, l - 0.5 * dt) / l;
      p.dx *= k; p.dz *= k;
    }
    if (p.hop > 0) { p.hop -= dt; p.y += Math.max(0, Math.sin(Math.PI * Math.max(0, p.hop) / 0.4)) * 0.28; }

    p.vx = dt > 0 ? (p.x - ox) / dt : 0; p.vz = dt > 0 ? (p.z - oz) / dt : 0;
    if (fleeing) p.speed = 3;
    const moved = fleeing ? 3 : p.speed;
    if (moved > 0.05) p.phase = (p.phase + moved * dt / PeopleRenderer.cycleLength(moved, p.scale, p.look)) % 1;
    if (p.state !== STAND) {
      let d = p.yawWant - p.yaw;
      d -= Math.round(d / (Math.PI * 2)) * Math.PI * 2;
      p.yaw += d * Math.min(1, dt * 7);
    }
  }

  // người đi cùng: bám bên hông trưởng nhóm
  follow(p, dt) {
    const l = p.leader;
    const tx = l.x + Math.cos(l.yaw) * p.side, tz = l.z - Math.sin(l.yaw) * p.side;
    const k = Math.min(1, dt * 3);
    p.x += (tx - p.x) * k; p.z += (tz - p.z) * k;
    p.y = l.y; p.yawWant = l.yaw; p.state = l.state === STAND ? STAND : l.state; p.speed = l.speed; p.onRoad = l.onRoad;
    if (l.state === STAND) p.yaw += (Math.atan2(l.x - p.x, l.z - p.z) - p.yaw) * k; // dừng lại thì quay vào nói chuyện
  }

  // tránh nhau nhẹ: người ngay phía trước thì dạt sang một bên
  avoid() {
    const H = this.hashHead, N = this.hashNext, P = this.people;
    H.fill(-1);
    for (let i = 0; i < CAP; i++) {
      const p = P[i];
      if (!p.on) continue;
      const h = ((Math.floor(p.x / 2) * 73856093) ^ (Math.floor(p.z / 2) * 19349663)) & 1023;
      N[i] = H[h]; H[h] = i;
    }
    for (let i = 0; i < CAP; i++) {
      const p = P[i];
      if (!p.on || p.state !== WALK || p.leader || (p.x - this.cam.x) ** 2 + (p.z - this.cam.z) ** 2 > 3600) continue;
      const fx = Math.sin(p.yaw), fz = Math.cos(p.yaw), gx = Math.floor(p.x / 2), gz = Math.floor(p.z / 2);
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
        for (let j = H[(((gx + a) * 73856093) ^ ((gz + b) * 19349663)) & 1023]; j >= 0; j = N[j]) {
          const q = P[j];
          if (q === p || q.leader === p) continue;
          const rx = q.x - p.x, rz = q.z - p.z, ahead = rx * fx + rz * fz, side = rx * fz - rz * fx;
          if (ahead > 0 && ahead < 1.6 && Math.abs(side) < 0.55) p.lat = Math.max(-0.45, Math.min(0.45, p.lat + (side > 0 ? 0.03 : -0.03)));
        }
      }
      p.lat += (p.latWant - p.lat) * 0.004;
    }
  }

  update(dt, env) {
    const P = this.people;
    const jumped = (env.px - this.cx) ** 2 + (env.pz - this.cz) ** 2;
    let refill = false;
    if (jumped > 25 * 25) { refill = jumped > 80 * 80; this.gather(env.px, env.pz); }
    this.target = Math.min(this.max, Math.round(this.sumW / M_PER_PERSON * env.factor));
    this.frame++;
    if (dt > 0) {
      if (this.frame % 3 === 0) this.avoid();
      for (let i = 0; i < CAP; i++) {
        const p = P[i];
        if (!p.on) continue;
        const d2 = (p.x - env.px) ** 2 + (p.z - env.pz) ** 2;
        if (d2 > R_DROP * R_DROP) { this.drop(p); continue; }
        // đông quá (đổi giờ, mưa, hạ mức đồ hoạ): bớt dần người ở xa hoặc sau lưng
        if (this.count > this.target + 4 && rand() < dt * 0.6 && (d2 > 8100 || (p.x - this.cam.x) * this.cam.fx + (p.z - this.cam.z) * this.cam.fz < -10)) { this.drop(p); continue; }
        // ở xa thì cập nhật thưa hơn
        const every = d2 < 3600 ? 1 : d2 < 14400 ? 3 : 6;
        p.acc += dt;
        if ((this.frame + i) % every) continue;
        this.stepOne(p, Math.min(0.2, p.acc), env);
        p.acc = 0;
      }
    }
    const tries = refill || !this.count ? this.target * 3 : 6;
    for (let k = 0; k < tries && this.count < this.target; k++) this.spawn(env, refill || !this.count);

    const view = this.view;
    let nc = 0;
    view.begin(env.camPos);
    for (let i = 0; i < CAP; i++) {
      const p = P[i];
      if (!p.on) continue;
      view.add(p);
      if (p.onRoad) {
        const o = this.crossPool[nc];
        o.x = p.x; o.z = p.z; o.vx = p.vx; o.vz = p.vz;
        this.crossers[nc++] = o;
      }
    }
    this.crossers.length = nc;
    view.end(env.time);
  }
}

// ------------------------------------------------------------------ tính năng
let demTruoc = null, crowd = null, view = null, preset = 'Vua', last = null, ms = 0;
const env = { px: 0, pz: 0, camPos: null, time: 0, factor: 1, jog: false, traffic: null };

registerFeature({
  id: 'pedestrians',
  order: 80,
  async init(ctx) {
    const res = await fetch(assetUrl('./assets/data/nt_walkways.bin'));
    if (!res.ok) throw new Error(`không nạp được nt_walkways.bin (${res.status})`);
    const G = parseWalkways(await res.arrayBuffer());
    const idx = indexEdges(G, ctx.map.city, await zoneSampler());
    NGUOI.renderer = ctx.renderer || ctx.map.renderer; NGUOI.camera = ctx.camera; NGUOI.ctx = ctx; NGUOI.bat = preset !== 'Thap';
    view = new PeopleRenderer({ parent: ctx.map.ntGroup || ctx.scene, layer: LAYER_MAIN_ONLY, max: CAP });
    crowd = new Crowd(G, idx, view);
    crowd.max = MAX_BY_PRESET[preset] || 130;
    ctx.crowd = {
      crossers: crowd.crossers,
      stats: () => ({ count: crowd.count, target: crowd.target, near: view.near.n, far: view.far.n, ms: +ms.toFixed(3), crossers: crowd.crossers.length }),
      debug: crowd,
    };
  },
  onPresetChange(name) {
    preset = name; NGUOI.bat = name !== 'Thap'; if (NGUOI.bat && view) napNguoi(); if (NGUOI.ready) setTimeout(bienDich, 400); // ánh sáng đổi kiểu thì phải dịch lại
    if (crowd) crowd.max = MAX_BY_PRESET[name] || 130;
  },
  update(dt, ctx) {
    const t0 = performance.now();
    const car = ctx.car.carGroup.position;
    view.group.visible = car.x > ctx.cityWestLimit;
    if (!view.group.visible) return;
    const walker = ctx.player?.active;
    const focus = walker ? ctx.camera.position : car;
    const e = ctx.car.carGroup.matrixWorld.elements, L = Math.hypot(e[8], e[10]) || 1;
    const c = crowd.car;
    // vận tốc xe lấy từ độ dời thật giữa 2 khung (đúng cả khi lùi); dịch chuyển tức thời thì bỏ qua
    const moved = last && dt > 0.001 && Math.hypot(car.x - last.x, car.z - last.z) < 6;
    if (!ctx.paused) {
      c.vx = moved ? (car.x - last.x) / dt : 0; c.vz = moved ? (car.z - last.z) / dt : 0;
      c.v = Math.hypot(c.vx, c.vz);
      if (!last) last = { x: 0, z: 0 };
      last.x = car.x; last.z = car.z;
    }
    c.x = car.x; c.z = car.z; c.fx = -e[8] / L; c.fz = -e[10] / L; c.has = true; // mũi xe là -Z
    const m = ctx.camera.matrixWorld.elements, cl = Math.hypot(m[8], m[10]) || 1;
    crowd.cam.x = ctx.camera.position.x; crowd.cam.z = ctx.camera.position.z; crowd.cam.fx = -m[8] / cl; crowd.cam.fz = -m[10] / cl;
    env.px = focus.x; env.pz = focus.z; env.camPos = ctx.camera.position; env.time = ctx.time;
    if (demTruoc !== !!ctx.map._isNight) { if (demTruoc !== null && NGUOI.ready) setTimeout(bienDich, 400); demTruoc = !!ctx.map._isNight; }
    const night = !!ctx.map._isNight, rain = ctx.weather?.rainIntensity || 0, mode = ctx.map._timeMode;
    env.factor = (night ? 0.3 : 1) * Math.max(0.12, 1 - 1.3 * rain);
    env.jog = (mode === 'dawn' || mode === 'sunset') && rain < 0.2;
    const traffic = ctx.map.trafficNT;
    env.traffic = traffic?.canCross ? traffic : null;
    crowd.update(ctx.paused ? 0 : Math.min(0.1, dt), env);
    ms += (performance.now() - t0 - ms) * 0.05;
  },
  dispose() { view?.dispose(); },
});
