// Mặt đường cho vật lý: mấp mô nhỏ, vũng nước từng bánh. Mọi thứ ở đây CHỈ cộng thêm lên mô hình xe, không sửa VIOS_CONFIG.
// physics.js gọi car.road.height() / car.road.wheel(); car.road = null thì xe chạy y hệt trên đường phẳng khô.
//
// Nguyên tắc: cú dằn rời rạc chỉ có ở chỗ NHÌN THẤY (mảng vá nhựa, nắp cống). Phần còn lại chỉ là độ nhám 1–2 mm của
// nhựa đường tốt (cỡ ISO 8608 hạng A–B), đủ để xe "sống" chứ không thành ổ gà tàng hình.

const fract = (x) => x - Math.floor(x);
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

// Bản sao JS của rdHash/rdNoise trong shader mặt đường (city_nt.js) → vũng nước vật lý trùng vũng nước nhìn thấy.
function rdHash(x, y) {
  let a = fract(x * 0.1031), b = fract(y * 0.1031), c = a;
  const d = a * (b + 33.33) + b * (c + 33.33) + c * (a + 33.33);
  a += d; b += d; c += d;
  return fract((a + b) * c);
}
export function rdNoise(x, y) {
  const ix = Math.floor(x), iy = Math.floor(y);
  const fx = x - ix, fy = y - iy;
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  const a = rdHash(ix, iy), b = rdHash(ix + 1, iy), c = rdHash(ix, iy + 1), d = rdHash(ix + 1, iy + 1);
  return (a + (b - a) * u) * (1 - v) + (c + (d - c) * u) * v;
}

// Mặt nạ vũng nước 0–1, cùng công thức _rdPuddle trong shader.
export function puddleMask(x, z) {
  const p = rdNoise(x * 0.052 + 1.4, z * 0.052 - 0.8) * 0.62 + rdNoise(x * 0.16 + 3.1, z * 0.16 - 1.7) * 0.28 + rdNoise(x * 0.44, z * 0.44) * 0.10;
  return smooth(0.47, 0.66, p);
}
// Mảng vá nhựa sẫm màu, cùng công thức _tarPatch trong shader.
export function tarPatch(x, z) {
  const a = smooth(0.67, 0.74, rdNoise(x * 0.085 + 4.2, z * 0.085 + 4.2));
  return a <= 0 ? 0 : a * smooth(0.52, 0.70, rdNoise(x * 0.23 - 2.1, z * 0.23 - 2.1));
}

const COVER_CELL = 8; // m, ô băm tìm nắp cống

export class RoadSurface {
  constructor({ inCity = () => true } = {}) {
    this.enabled = true;
    this.inCity = inCity; // (x) => đang ở lưới đường Nha Trang (nơi có shader vá nhựa + vũng nước)
    this.waterMm = 0; // nước đọng ở chỗ vũng sâu nhất, mm (0 khi trời tạnh)
    this.sand = false;
    this.loose = null; // lề đất / sỏi (Mountain.groundKind); null = không ở vùng núi
    this.covers = new Map();
    this.joints = null; // khe co giãn cầu (setJoints)
  }

  // Thời tiết: wetness 0,55 (trời mây) chưa có vũng; mưa rào ~5 mm, giông ~6 mm.
  setWeather(wetness) { this.waterMm = 6 * clamp((wetness - 0.6) / 0.4, 0, 1); }

  setCovers(list) {
    this.covers.clear();
    for (const c of list || []) {
      const k = `${Math.floor(c.x / COVER_CELL)},${Math.floor(c.z / COVER_CELL)}`;
      if (!this.covers.has(k)) this.covers.set(k, []);
      this.covers.get(k).push({ x: c.x, z: c.z, cos: Math.cos(c.yaw), sin: Math.sin(c.yaw) });
    }
  }

  // Khe co giãn: mỗi khe là một đoạn thẳng ngang đường { x, z (giữa đoạn), ux, uz (dọc cầu), a, b (hai mép theo phương ngang) }
  setJoints(list) { this.joints = list?.length ? list : null; }

  _joint(x, z, y) {
    const J = this.joints;
    for (let i = 0; i < J.length; i++) {
      const j = J[i], dx = x - j.x, dz = z - j.z, u = dx * j.ux + dz * j.uz;
      if (u > 0.2 || u < -0.2) continue;
      const l = dz * j.ux - dx * j.uz;
      if (l < j.a || l > j.b || y > 0.5 || y < -0.5) continue;
      const au = Math.abs(u);
      return 0.012 * smooth(0.2, 0.13, au) - 0.008 * smooth(0.06, 0.02, au); // hai gờ thép nhô ~12 mm, rãnh cao su giữa
    }
    return 0;
  }

  _cover(x, z) {
    const cx = Math.floor(x / COVER_CELL), cz = Math.floor(z / COVER_CELL);
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
      const list = this.covers.get(`${cx + i},${cz + j}`);
      if (!list) continue;
      for (const c of list) {
        const dx = x - c.x, dz = z - c.z;
        if (dx * dx + dz * dz > 0.36) continue;
        const u = Math.abs(dx * c.cos - dz * c.sin), v = Math.abs(dx * c.sin + dz * c.cos);
        return smooth(0.27, 0.20, u) * smooth(0.40, 0.33, v);
      }
    }
    return 0;
  }

  // Cao/thấp hơn lưới va chạm bao nhiêu mét tại (x, z). y = độ cao mặt lưới, để biết đang ở lòng đường hay vỉa hè.
  height(x, z, y) {
    if (!this.enabled) return 0;
    if (this.sand) return (rdNoise(x * 0.55, z * 0.55) - 0.5) * 0.050 + (rdNoise(x * 1.7 + 9, z * 1.7) - 0.5) * 0.018;
    let h = (rdNoise(x * 0.16 + 31, z * 0.16) - 0.5) * 0.0100
      + (rdNoise(x * 0.62, z * 0.62 + 17) - 0.5) * 0.0056
      + (rdNoise(x * 2.2 + 5, z * 2.2) - 0.5) * 0.0020;
    if (y < 0.07 && this.inCity(x)) {
      h += tarPatch(x, z) * 0.005;
      if (this.covers.size) h -= this._cover(x, z) * 0.009;
    }
    if (this.joints) h += this._joint(x, z, y);
    if (this.loose) {
      const k = this.loose.groundKind(x, z);
      if (k === 1 || k === 2) {
        // đá dăm / đất nện: ổ lõm ~0,9 m + đá lổn nhổn, tổng ±25–45 mm; chuyển êm trong 25 cm đầu tính từ mép nhựa
        const g = (rdNoise(x * 1.1 + 7, z * 1.1) - 0.5) * 0.062 + (rdNoise(x * 3.1, z * 3.1 + 5) - 0.5) * 0.026;
        h += (g - h) * this.loose.looseBlend;
      }
    }
    return h;
  }

  // Vũng nước dưới từng bánh: w.waterGrip (nhân độ bám), w.waterDrag (N, cản nước), w.aqua (0–1 mức nổi lốp).
  // Tốc độ nổi hoàn toàn ≈ 6,35·√(áp suất lốp kPa) ≈ 96 km/h với 230 kPa (công thức NASA); bắt đầu từ ~60 km/h.
  wheel(w, x, z, y, v, width = 0.185) {
    w.waterGrip = 1; w.waterDrag = 0; w.aqua = 0;
    w.loose = this.loose ? this.loose.groundKind(x, z) : 0; // riêng từng bánh, cho tiếng và rung (kể cả khi tắt mặt đường vật lý)
    if (!this.enabled || this.waterMm < 0.3 || y > 0.07 || !this.inCity(x)) return;
    const mm = puddleMask(x, z) * this.waterMm;
    if (mm < 0.2) return;
    const deep = clamp(mm / 4, 0, 1);
    w.aqua = smooth(17, 28, v) * deep;
    w.waterGrip = (1 - 0.10 * deep) * (1 - 0.80 * w.aqua);
    // đẩy khối nước trước lốp: ½·ρ·bề rộng·độ sâu·v²; đã nổi thì lướt trên mặt nước nên cản giảm
    w.waterDrag = 0.5 * 1000 * width * (mm / 1000) * v * v * (1 - 0.4 * w.aqua);
  }
}

// Nhiệt phanh. Đĩa trước tản gió 258 mm ~5,2 kg, tang trống sau ~4 kg (ước tính cho Vios).
const HEAT_CAP = [5.2 * 480, 4.0 * 480]; // J/K [trước, sau]
export const AMBIENT_C = 30;

export function stepBrakeHeat(w, dt, v, cap = HEAT_CAP) {
  if (w.discT === undefined) w.discT = AMBIENT_C;
  const power = (w.brakeT || 0) * Math.abs(w.omega || 0); // W; bánh bó cứng thì đĩa không sinh nhiệt
  const over = w.discT - AMBIENT_C;
  const cool = (w.front ? 9 : 6) * (1 + v * 0.16) * over * 0.28 + 1.9e-9 * (Math.pow(w.discT + 273, 4) - 8.43e9); // đối lưu + bức xạ
  w.discT += ((power - cool) * dt) / cap[w.front ? 0 : 1];
  if (w.discT < AMBIENT_C) w.discT = AMBIENT_C;
}
// Má phanh thường: giữ nguyên lực tới ~330 °C, rồi giảm dần, còn ~55 % ở 650 °C.
export function brakeFade(tempC) { return tempC === undefined || tempC < 330 ? 1 : 1 - 0.45 * smooth(330, 650, tempC); }
