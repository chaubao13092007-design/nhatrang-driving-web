// [PHASE 8] Giới hạn tốc độ (assets/data/nt_speed_limits.json) + tra cứu (src/vn_signage.js)
import { assert, assertEquals } from "@std/assert";
import { buildSpeedIndex, probeGroundY, querySpeedLimit, SIGN } from "../../src/vn_signage.js";
// @ts-ignore: JS thuần
import RAPIER from "../../vendor/rapier.es.js";

const ROOT = new URL("../../", import.meta.url);
const data = JSON.parse(await Deno.readTextFile(new URL("assets/data/nt_speed_limits.json", ROOT)));
const city = JSON.parse(await Deno.readTextFile(new URL("assets/data/nt_city.json", ROOT)));
const index = buildSpeedIndex(data);

// Thông tư 38/2024/TT-BGTVT, Điều 6 khoản 1, Bảng 1 (khu vực đông dân cư)
const TT38 = { doi: 60, haiChieu: 50 };

function mid(flat: number[], i: number) {
  return { x: (flat[i] + flat[i + 2]) / 2, z: (flat[i + 1] + flat[i + 3]) / 2, dx: flat[i + 2] - flat[i], dz: flat[i + 3] - flat[i + 1] };
}

Deno.test("dữ liệu: mặc định chỉ là 50 hoặc 60 km/h đúng theo loại đường", () => {
  assert(data.ways.length > 3000, "thiếu đoạn đường");
  for (const [limit, src, flags] of data.ways) {
    assert(Number.isInteger(limit) && limit >= 5 && limit <= 120, `tốc độ lạ ${limit}`);
    if (src === 1) {
      const doiHoac1Chieu2Lan = (flags & 2) !== 0 || (flags & 1) !== 0;
      if (flags & 2) assertEquals(limit, TT38.doi, "đường đôi phải 60 km/h");
      if ((flags & 3) === 0) assertEquals(limit, TT38.haiChieu, "đường hai chiều phải 50 km/h");
      if (!doiHoac1Chieu2Lan) assertEquals(limit, TT38.haiChieu);
      assert(limit === TT38.doi || limit === TT38.haiChieu);
    }
  }
  assertEquals(data.law.dual_or_oneway_2plus_lanes_kmh, 60);
  assertEquals(data.law.two_way_or_oneway_1_lane_kmh, 50);
  assert(data.stats.osm_maxspeed_ways >= 80, "mất thẻ maxspeed của OSM");
});

Deno.test("điểm xuất phát Trần Phú (đi lên phía bắc): 60 km/h theo biển thật (OSM)", () => {
  const s = city.spawn;
  // yaw xuất phát hướng về phía bắc = -Z
  const r = querySpeedLimit(index, s.x, s.z, 0, -1);
  assert(r, "không tìm thấy đường ở điểm xuất phát");
  assertEquals(r.limit, 60);
  assertEquals(r.source, "osm");
  assertEquals(r.name, "Trần Phú");
  // chiều ngược lại (làn bên kia đường đôi) cũng 60
  const back = querySpeedLimit(index, s.x, s.z, 0, 1);
  assertEquals(back?.limit, 60);
});

Deno.test("tra cứu: đứng giữa đoạn đường, đi đúng hướng → đúng tốc độ đoạn đó (≥ 97 %)", () => {
  let ok = 0, n = 0;
  data.ways.forEach((w: any[], wi: number) => {
    if (wi % 7 !== 0) return; // mẫu ~490 đoạn
    const f = w[5];
    const i = 2 * Math.floor((f.length / 2 - 1) / 2);
    const m = mid(f, i);
    const L = Math.hypot(m.dx, m.dz);
    if (L < 4) return;
    const r = querySpeedLimit(index, m.x, m.z, m.dx / L, m.dz / L);
    n++;
    if (r && r.limit === w[0]) ok++;
  });
  assert(n > 300);
  assert(ok / n >= 0.97, `chỉ đúng ${ok}/${n}`);
});

Deno.test("tra cứu: ngoài vùng Nha Trang (bản đồ Đà Lạt / Hà Nội dời sang x ≈ -12 km) → không có số", () => {
  assertEquals(querySpeedLimit(index, -12000, 0, 0, -1), null);
  assertEquals(querySpeedLimit(index, -12838, -124, 1, 0), null);
});

Deno.test("biển P.127: đúng trị số OSM, đứng ngoài lòng đường, mặt quay về phía xe tới", () => {
  assert(data.signs.length >= 40 && data.signs.length <= 200, `số biển bất thường: ${data.signs.length}`);
  const osmLimits = new Set(data.ways.filter((w: any[]) => w[1] === 0).map((w: any[]) => w[0]));
  for (const [x, z, yaw, kmh, code] of data.signs) {
    assertEquals(code, "P.127");
    assert(osmLimits.has(kmh), `biển ${kmh} không có đoạn OSM nào`);
    // đoạn OSM gần nhất có cùng trị số: biển phải ở ngoài lòng đường và mặt biển ngược hướng chạy
    let best: { d: number; half: number; dot: number } | null = null;
    for (const w of data.ways) {
      if (w[1] !== 0 || w[0] !== kmh) continue;
      const f = w[5];
      for (let i = 0; i + 3 < f.length; i += 2) {
        const ax = f[i], az = f[i + 1], dx = f[i + 2] - ax, dz = f[i + 3] - az;
        const L2 = dx * dx + dz * dz;
        if (L2 < 1e-6) continue;
        const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / L2));
        const d = Math.hypot(ax + dx * t - x, az + dz * t - z);
        if (!best || d < best.d) {
          const L = Math.sqrt(L2);
          const dot = (Math.sin(yaw) * dx + Math.cos(yaw) * dz) / L;
          best = { d, half: w[3] / 2, dot };
        }
      }
    }
    assert(best, "biển không gần đoạn nào");
    assert(best.d > best.half + 0.3 && best.d < best.half + 6, `biển ${x},${z} cách tim đường ${best.d.toFixed(1)} m`);
    // hai chiều: mặt biển ngược 1 trong 2 chiều → |dot| ≈ 1
    assert(Math.abs(best.dot) > 0.8, `biển ${x},${z} quay lệch (dot ${best.dot.toFixed(2)})`);
  }
});

Deno.test("tính năng được cắm đúng 1 dòng trong src/features/index.js", async () => {
  const idx = await Deno.readTextFile(new URL("src/features/index.js", ROOT));
  const lines = idx.split("\n").filter((l) => l.startsWith("import "));
  assert(lines.some((l) => l.includes("./vn_speed_limits.js")));
  assert(!idx.includes("?v="), "không gõ tay ?v=");
});

Deno.test("chân biển theo mặt đất thật: dốc, mặt cầu; chưa có va chạm thì null (giữ cao độ mặc định, dò lại sau)", async () => {
  await RAPIER.init();
  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  // dốc 10% dọc trục x quanh gốc (mặt trên đi qua y = 0,15 tại x = 0)
  const ang = Math.atan(0.10);
  const s = Math.sin(-ang / 2), c = Math.cos(-ang / 2);
  world.createCollider(RAPIER.ColliderDesc.cuboid(50, 0.5, 10).setTranslation(0.5 * Math.sin(ang), 0.15 - 0.5 * Math.cos(ang), 0)
    .setRotation({ x: 0, y: 0, z: -s, w: c }));
  // mặt cầu cao 7,5 m ở z = 100
  world.createCollider(RAPIER.ColliderDesc.cuboid(20, 0.4, 6).setTranslation(0, 7.1, 100));
  // một xe (vật động) đứng trên dốc: không được tính là mặt đất
  const rb = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(-20, 4, 0));
  world.createCollider(RAPIER.ColliderDesc.cuboid(1, 0.7, 2), rb);
  world.step();
  const y20 = probeGroundY(world, RAPIER, 20, 0);
  assert(y20 !== null && Math.abs(y20 - (0.15 + 2.0)) < 0.05, `x=20 dốc lên: ${y20}`);
  const ym20 = probeGroundY(world, RAPIER, -20, 0);
  assert(ym20 !== null && Math.abs(ym20 - (0.15 - 2.0)) < 0.05, `x=-20 dốc xuống, bỏ qua xe: ${ym20}`);
  const yb = probeGroundY(world, RAPIER, 0, 100);
  assert(yb !== null && Math.abs(yb - 7.5) < 0.01, `mặt cầu: ${yb}`);
  assertEquals(probeGroundY(world, RAPIER, 0, 400), null);
  assertEquals(probeGroundY(null, RAPIER, 0, 0), null);
  assertEquals(SIGN.ground, 0.15);
});
