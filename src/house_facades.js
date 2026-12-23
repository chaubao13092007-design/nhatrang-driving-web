import * as THREE from 'three';

// NHÀ ỐNG VIỆT NAM: mỗi căn trong ~93 nghìn căn phát sinh có mặt tiền riêng, đúng ranh nhà.
//  - Tường: lưới hộp mang thuộc tính aWall (u dọc tường, bề ngang, chiều cao, mã) → shader vẽ cửa, cửa sổ, vữa, vết ố theo
//    TỪNG căn; tường hông là vữa/xi măng trơn như ngoài đời chứ không đầy cửa sổ.
//  - Gần xe (HouseFronts): dựng thêm chi tiết 3D: ban công, lan can, ô văng, lam, mái hiên, cục nóng, tường chắn mái, tum.
// Kiểu nhà suy ra từ `seed` = k/256 (số nguyên k) nên JS và shader luôn chọn giống nhau.
// Cao độ: trệt 4,0 m, mỗi lầu 3,3 m (đúng công thức của tools/city/build_city.py).

const GROUND_H = 4.0, FLOOR_H = 3.3;
const fract = (x) => x - Math.floor(x);
export function houseSeed(ox, oz) {
  let h = Math.imul(Math.round(ox * 10), 374761393) ^ Math.imul(Math.round(oz * 10), 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) % 256 / 256;
}
// 0: ban công mọi lầu · 1: cửa sổ + ô văng · 2: kính nhôm hiện đại · 3: nhà cũ cửa chớp
const styleOf = (s) => (s < 0.36 ? 0 : s < 0.64 ? 1 : s < 0.84 ? 2 : 3);
function openings(style, W) {
  const n = style === 0 ? (W < 5.6 ? 1 : 2) : style === 1 ? (W < 4.6 ? 1 : W < 7 ? 2 : 3) : style === 2 ? 1 : W < 4.6 ? 2 : W < 7 ? 3 : 4;
  const cell = (W - 0.4) / n;
  const hw = style === 0 ? Math.min(cell * 0.5 - 0.25, 1.35) : style === 1 ? (n === 1 ? 1.05 : Math.min(0.75, cell * 0.5 - 0.3)) : style === 2 ? W * 0.5 - 0.35 : 0.45;
  return { n, cell, hw };
}

export const HOUSE_GLSL_PARS = /* glsl */ `
  varying vec4 vWall;
  uniform float uFrontR;
  float hzNoise(vec2 p) { return ntNoise(p); }
  // Phòng phía sau kính: hộp 3D giả lập (parallax interior), màu + đèn theo từng cửa
  vec3 hzRoom(vec2 wUv, vec2 size, vec3 wN, float seed, float lit, out vec3 glow) {
    vec3 tU = normalize(cross(vec3(0.0, 1.0, 0.0), wN));
    vec3 ray = normalize(vBldRPos);
    vec3 r = vec3(dot(ray, tU) / size.x, ray.y / size.y, max(0.08, dot(ray, -wN)) / 3.2);
    vec3 t = vec3((r.x > 0.0 ? 1.0 - wUv.x : wUv.x) / (abs(r.x) + 1e-4), (r.y > 0.0 ? 1.0 - wUv.y : wUv.y) / (abs(r.y) + 1e-4), 1.0 / r.z);
    float tm = min(t.z, min(t.x, t.y));
    vec3 p = vec3(wUv, 0.0) + r * tm;
    float ao = mix(1.0, 0.45, clamp(p.z, 0.0, 1.0));
    vec3 wall = mix(vec3(0.60, 0.56, 0.48), vec3(0.46, 0.54, 0.58), fract(seed * 9.0));
    vec3 c = tm == t.z ? wall * (0.75 + 0.35 * step(0.35, abs(p.x - 0.5))) : (tm == t.y ? (r.y > 0.0 ? vec3(0.72) : vec3(0.24, 0.17, 0.12)) : wall * 0.85);
    // rèm kéo hờ một bên
    float cur = step(fract(seed * 21.0), 0.62) * step(wUv.x, 0.18 + 0.25 * fract(seed * 5.0));
    c = mix(c, vec3(0.62, 0.58, 0.50) * (0.85 + 0.15 * sin(wUv.x * 90.0)), cur * 0.9);
    glow = mix(vec3(1.0, 0.76, 0.44), vec3(0.80, 0.90, 1.0), step(0.6, fract(seed * 13.0))) * c * ao * lit * 1.5;
    return c * ao * 0.16;
  }
  // Kính: phòng tối + phản chiếu trời theo góc nhìn (ảnh môi trường lo phần bóng loáng)
  vec3 hzGlass(vec3 room, vec3 wN, float tint) {
    float f = pow(1.0 - abs(dot(normalize(vBldRPos), wN)), 4.0);
    vec3 soi = reflect(normalize(vBldRPos), wN), sky = troiMau(normalize(vec3(soi.x, abs(soi.y) + 0.06, soi.z)), 0.0) * (0.7 + 0.5 * f); sky = min(sky, vec3(0.95)); // kính soi đúng màu trời phía đối diện
    return mix(room, sky, clamp(0.22 + 0.62 * f + tint, 0.0, 0.92));
  }

  void ntHouse(inout vec3 col, out vec3 emit, out float glass, out float rough) {
    emit = vec3(0.0); glass = 0.0; rough = 0.0;
    float code = floor(vWall.w * 256.0 + 0.5) / 256.0;
    float corner = step(8.0, code); // tường hông nhìn ra đường (nhà góc phố): làm mặt tiền thứ hai
    code -= 8.0 * corner;
    float face = floor(code * 0.5), s = code - face * 2.0;
    float dist = length(vBldRPos);
    float r1 = fract(s * 7.0), r2 = fract(s * 13.0), r3 = fract(s * 29.0), r4 = fract(s * 53.0);
    vec3 paint = col * 0.80;
    float y = vBldWPos.y - 0.15;
    if (vWall.y < 0.0) { // mái: sân thượng xi măng hoặc tôn
      float n = hzNoise(vBldWPos.xz * 0.9);
      if (r1 < 0.55) col = vec3(0.36, 0.35, 0.33) * (0.72 + 0.4 * n) * (0.9 + 0.1 * hzNoise(vBldWPos.xz * 6.0));
      else {
        vec3 ton = r2 < 0.3 ? vec3(0.13, 0.25, 0.40) : r2 < 0.55 ? vec3(0.40, 0.13, 0.09) : r2 < 0.7 ? vec3(0.12, 0.29, 0.22) : vec3(0.50, 0.51, 0.52);
        float w = 1.0 - smoothstep(40.0, 120.0, dist);
        col = mix(ton, vec3(0.30, 0.20, 0.13), smoothstep(0.55, 0.9, n) * 0.55) * (1.0 + 0.16 * w * sin(vBldWPos.x * 26.0));
      }
      return;
    }
    vec3 cr = cross(dFdx(vBldRPos), dFdy(vBldRPos));
    if (dot(cr, cr) < 1e-12) return;
    vec3 wN = normalize(cr);
    float u = vWall.x, W = vWall.y, H = vWall.z;
    float px = max(fwidth(u), fwidth(y)); // cỡ điểm ảnh trên tường (m): nét nhỏ hơn thì làm mờ thay vì nhấp nháy
    float seedU = s * 251.0;
    // vữa: loang màu, vết nước mưa chảy dọc, chân tường bẩn, mép trên rêu mốc
    float n1 = hzNoise(vec2(u + seedU, y) * 0.55) * 0.6 + hzNoise(vec2(u + seedU, y) * 2.3) * 0.4, n2 = hzNoise(vec2((u + seedU) * 5.0, y * 0.45));
    float streak = smoothstep(0.55, 1.0, n2) * mix(0.25, 1.0, smoothstep(6.0, 0.0, H - y)); // nước mưa chảy từ mép mái xuống
    float top = smoothstep(1.6, 0.0, H - y);
    float grime = 1.0 - 0.16 * streak - 0.10 * n1 - 0.26 * top * smoothstep(0.35, 0.8, n2) - 0.22 * smoothstep(0.9, 0.0, y);

    if (face > 0.5 && corner < 0.5) { // tường hông / tường sau: đa số để xi măng thô hoặc sơn chống thấm đã bạc
      vec3 cement = vec3(0.37, 0.35, 0.32) * (0.90 + 0.10 * n1 + 0.08 * hzNoise(vec2(u + seedU, y) * 9.0));
      float course = smoothstep(0.02 + px, 0.0, abs(fract(y / FLOOR) - 0.02) * FLOOR);
      vec3 c = r1 < 0.30 ? cement : (r1 < 0.50 ? mix(paint, vec3(0.34, 0.42, 0.46), 0.5) : paint * 0.92);
      c *= (1.0 - 0.10 * course) * grime;
      { // đời thường của tường hông: mảng trát vá, gạch lộ, sơn chống thấm đen, ống thoát nước, vệt gỉ
        float nx = hzNoise(vec2(u * 0.33 + seedU, y * 0.42)), nz = hzNoise(vec2(u * 1.9 - seedU, y * 1.7)), m = nx * 0.72 + nz * 0.28;
        float fade = 1.0 - smoothstep(0.012, 0.045, px);
        if (r2 < 0.16) { // vữa bong lộ gạch nung
          m = nx * 0.62 + nz * 0.24 + hzNoise(vec2(u * 7.0, y * 6.0) + seedU) * 0.14; float chan = 0.10 * smoothstep(3.0, 0.0, y);
          float k = smoothstep(0.765, 0.785, m + chan);
          vec2 b = vec2(u / 0.22, y / 0.075); b.x += 0.5 * mod(floor(b.y), 2.0); vec2 q = abs(fract(b) - 0.5);
          float mach = smoothstep(0.40, 0.47, max(q.x + 0.0, q.y - 0.02)) * fade;
          vec3 gach = mix(vec3(0.24, 0.125, 0.085), vec3(0.33, 0.19, 0.13), ntHash(floor(b) + seedU)) * (0.8 + 0.3 * nz);
          c = mix(c, mix(gach, vec3(0.34, 0.32, 0.29), mach), k); c *= 1.0 - 0.28 * smoothstep(0.70, 0.765, m + chan) * (1.0 - k);
        } else if (r2 < 0.75) { // miếng trát vá khác màu, mép bay thẳng tay
          vec2 o = floor(vec2(u / 2.7 + s * 9.0, y / 2.1)); float hh = ntHash(o + seedU); vec2 q = fract(vec2(u / 2.7 + s * 9.0, y / 2.1)); float w = 0.03 * nz;
          float k = step(hh, 0.24) * step(0.16 + w, q.x) * step(q.x, 0.52 + 0.4 * fract(hh * 7.0) + w) * step(0.2 + w, q.y) * step(q.y, 0.8 - w);
          c = mix(c, vec3(0.40, 0.385, 0.36) * (0.86 + 0.2 * nz), k * 0.75);
        }
        if (r3 < 0.38) c = mix(c, c * vec3(0.34, 0.35, 0.36), smoothstep(1.35, 1.1, H - y + 0.35 * nz) * 0.8); // chống thấm chân mái
        // ống nhựa thoát nước + đai, nằm sát mép
        float ax = r4 < 0.5 ? 0.45 : W - 0.45, dx = abs(u - ax);
        if (r1 > 0.35 && y < H - 0.4 && px < 0.09) { float t = smoothstep(0.055 + px, 0.055 - px, dx); float tru = sqrt(max(0.0, 1.0 - (dx / 0.055) * (dx / 0.055)));
          c *= 1.0 - 0.35 * smoothstep(0.16, 0.05, abs(u - ax - 0.06)); c = mix(c, (r3 < 0.6 ? vec3(0.56, 0.57, 0.56) : vec3(0.20, 0.30, 0.40)) * (0.55 + 0.5 * tru) * (1.0 - 0.3 * step(abs(fract(y / 1.65) - 0.5), 0.02)), t); }
        c = mix(c, c * vec3(0.62, 0.45, 0.32), 0.55 * smoothstep(0.80, 1.0, hzNoise(vec2((u + seedU) * 9.0, y * 0.25))) * smoothstep(0.35, 0.75, nx)); // gỉ sắt chảy
      }
      // vài ô cửa sổ nhỏ, chỉ ở tường sau hoặc 1/4 số tường hông
      float hasW = face > 1.5 && face < 2.5 ? 1.0 : step(r4, 0.25);
      if (hasW > 0.5 && y > GRD) {
        float fy = mod(y - GRD, FLOOR), bay = face > 1.5 && face < 2.5 ? W * 0.5 : 5.5;
        float lx = mod(u, bay) - bay * 0.5;
        if (abs(lx) < 0.62 && ((fy > 2.1 && fy < 2.2) || (fy > 0.92 && fy < 1.0))) c = vec3(0.50, 0.485, 0.45) * grime; // ô văng, bậu cửa
        else if (abs(lx) < 0.55 && fy < 0.92 && fy > 0.1) c *= 1.0 - 0.22 * smoothstep(0.45, 0.9, n2);
        if (abs(lx) < 0.5 && fy > 1.0 && fy < 2.1) {
          float fr = step(0.44, abs(lx)) + step(fy, 1.06) + step(2.04, fy) + step(abs(lx), 0.03);
          float song = 1.0 - smoothstep(0.010, 0.010 + px, abs(fract(lx / 0.12) - 0.5) * 0.12);
          c = fr > 0.5 ? vec3(0.45) : mix(hzGlass(vec3(0.03), wN, 0.1), vec3(0.16), song * 0.75); c *= 1.0 - 0.5 * smoothstep(0.2, 0.0, 2.1 - fy);
          glass = fr > 0.5 ? 0.0 : 1.0;
          emit = vec3(1.0, 0.76, 0.44) * step(0.80, fract(s * 11.0 + floor((y - GRD) / FLOOR) * 0.37)) * (1.0 - min(fr, 1.0)) * 0.5;
        }
      }
      col = c;
      return;
    }

    float style = corner > 0.5 ? (s < 0.84 ? 1.0 : 3.0) : s < 0.36 ? 0.0 : (s < 0.64 ? 1.0 : (s < 0.84 ? 2.0 : 3.0));
    vec3 trim = r2 < 0.5 ? vec3(0.68, 0.66, 0.61) : (r2 < 0.8 ? paint * 0.62 : vec3(0.30, 0.22, 0.17));
    vec3 frameC = style > 1.5 && style < 2.5 ? vec3(0.055, 0.058, 0.062) : (style > 2.5 ? vec3(0.10, 0.22, 0.15) : (r3 < 0.5 ? vec3(0.62) : vec3(0.16, 0.10, 0.065)));

    // ---------- TẦNG TRỆT ----------
    if (y < GRD) {
      vec3 zone = vec3(0.0);
      if (uHasZoneMask > 0.5) {
        vec2 zUv = clamp((vBldWPos.xz - uZoneBounds.xz) / (uZoneBounds.yw - uZoneBounds.xz), 0.0, 1.0);
        zone = textureLod(uZoneMask, zUv, 0.0).rgb;
      }
      float edge = min(u, W - u);
      float pillar = 0.22;
      // cửa hàng thật (vùng thương mại OSM)
      if (corner < 0.5 && uHasShopTex > 0.5 && zone.r > 0.28 && r1 < 0.72) {
        if (edge < 0.14) { col = trim * grime; return; }
        float q = floor(r3 * 3.999);
        vec2 sUv = vec2(mod(q, 2.0) * 0.5 + mix(0.004, 0.496, fract(floor(r4 * 3.999) * 0.25 + u / 10.8)), (1.0 - floor(q * 0.5)) * 0.5 + mix(0.006, 0.494, clamp(y / 4.0, 0.0, 1.0)));
        sUv.y = mix(sUv.y, 1.0 - sUv.y, uShopFlipY);
        vec3 sc = texture2D(uShopTex, sUv).rgb;
        col = sc * 0.92;
        float lum = dot(sc, vec3(0.2126, 0.7152, 0.0722));
        emit = sc * smoothstep(0.16, 0.62, lum) * mix(0.5, 0.95, smoothstep(2.55, 2.85, y)) * (q > 2.5 ? 0.2 : 1.0);
        glass = y < 2.5 && q < 2.5 ? 0.35 : 0.0;
        return;
      }
      vec3 base = paint;
      if (r4 < 0.4) { // ốp gạch men chân mặt tiền
        vec2 tl = vec2(u / 0.3, y / 0.6); tl.x += 0.5 * mod(floor(tl.y), 2.0);
        vec2 g = abs(fract(tl) - 0.5);
        float grout = smoothstep(0.0, 0.03 + px * 2.0, 0.5 - max(g.x, g.y));
        base = mix(r2 < 0.5 ? vec3(0.42, 0.30, 0.22) : vec3(0.50, 0.49, 0.46), trim, 0.25) * (0.92 + 0.16 * ntHash(floor(tl) + seedU)) * mix(0.7, 1.0, grout);
        rough = -0.45;
      }
      base *= grime;
      float dw = W * 0.5 - pillar - 0.12;
      float lx = u - W * 0.5;
      if (corner > 0.5) { // hông nhà góc: tường + vài cửa sổ có song, một cửa phụ
        float nc = max(1.0, floor(W / 3.4)), cw = (W - 0.4) / nc, ic = clamp(floor((u - 0.2) / cw), 0.0, nc - 1.0);
        lx = u - 0.2 - (ic + 0.5) * cw;
        bool door = ic == floor(r3 * nc);
        float hw = door ? 0.5 : 0.7, a = door ? 0.05 : 1.0, b = door ? 2.3 : 2.35;
        col = base;
        if (abs(lx) < hw && y > a && y < b) {
          float bars = 1.0 - smoothstep(0.012, 0.012 + px, abs(fract(lx / 0.14) - 0.5) * 0.14);
          float fr = max(step(hw - 0.06, abs(lx)), max(step(y, a + 0.05), step(b - 0.06, y)));
          col = door ? vec3(0.17, 0.10, 0.06) * (1.0 - 0.3 * step(abs(lx), 0.32)) : mix(hzGlass(vec3(0.03), wN, 0.05), vec3(0.42), max(fr, bars * 0.8));
          glass = door ? 0.0 : 0.6 * (1.0 - fr);
          col *= 1.0 - 0.45 * smoothstep(0.2, 0.0, b - y);
        }
        return;
      }
      float dh = 2.95;
      if (abs(lx) < dw && y < dh) {
        float fr = max(step(dw - 0.07, abs(lx)), step(dh - 0.07, y));
        if (r1 < 0.40) { // cửa cuốn
          vec3 c = r3 < 0.45 ? vec3(0.36, 0.38, 0.39) : (r3 < 0.7 ? vec3(0.13, 0.24, 0.33) : (r3 < 0.85 ? vec3(0.15, 0.27, 0.20) : vec3(0.50, 0.47, 0.40)));
          float w = 1.0 - smoothstep(0.02, 0.05, px);
          col = c * (1.0 + 0.22 * w * sin(y * 62.8)) * (0.86 + 0.2 * n1) * (1.0 - 0.25 * smoothstep(0.5, 0.0, y));
          rough = -0.25;
        } else if (r1 < 0.62) { // cửa sắt xếp, sau lưng là nhà tối
          float x = abs(fract(lx / 0.11) - 0.5) * 0.11;
          float bar = mix(smoothstep(0.016 + px, 0.016 - px, x), 0.32, smoothstep(0.02, 0.06, px));
          float cross1 = smoothstep(0.014 + px, 0.014 - px, abs(fract((y + abs(fract(lx / 0.22) - 0.5) * 0.44) / 0.44) - 0.5) * 0.44) * (1.0 - smoothstep(0.02, 0.05, px));
          vec3 glow;
          vec3 room = hzRoom(vec2((lx + dw) / (2.0 * dw), y / dh), vec2(2.0 * dw, dh), wN, s, step(0.45, r3), glow);
          vec3 c = r3 < 0.5 ? vec3(0.10, 0.16, 0.22) : vec3(0.22, 0.13, 0.09);
          float k = max(bar, cross1);
          col = mix(room, c, k); emit = glow * (1.0 - k) * 0.6;
        } else if (r1 < 0.88) { // cửa kính khung nhôm / mở toang làm chỗ để xe
          vec3 glow;
          vec3 room = hzRoom(vec2((lx + dw) / (2.0 * dw), y / dh), vec2(2.0 * dw, dh), wN, s, step(0.3, r3), glow);
          float pan = dw * 0.5;
          float mul = smoothstep(0.035 + px, 0.035 - px, abs(mod(lx + dw, pan) - 0.0)) + smoothstep(0.035 + px, 0.035 - px, abs(y - 2.25));
          mul = clamp(mul + fr, 0.0, 1.0);
          bool open = r3 < 0.4;
          col = open ? room * 1.3 : mix(hzGlass(room, wN, 0.0), frameC, mul);
          glass = open ? 0.0 : 1.0 - mul; emit = glow * (open ? 1.0 : 1.0 - mul) * 0.7;
        } else { // cửa gỗ 4 cánh
          float p = dw * 0.5, x = abs(mod(lx + dw, p) - p * 0.5);
          float pane = step(x, p * 0.5 - 0.10) * step(0.2, y) * step(y, 2.5) * step(0.06, abs(y - 1.15));
          col = vec3(0.20, 0.10, 0.05) * (0.8 + 0.3 * hzNoise(vec2(lx * 14.0, y * 1.2))) * (1.0 - 0.28 * pane);
          rough = -0.25;
        }
        col *= 1.0 - 0.55 * smoothstep(0.30, 0.0, dh - y); // bóng của lanh tô
        return;
      }
      // lam thông gió trên cửa
      if (abs(lx) < dw * 0.8 && y > 3.12 && y < 3.55) base *= mix(1.0, 0.35, smoothstep(0.03, 0.06, abs(fract(lx / 0.22) - 0.5) * 0.22) * (1.0 - smoothstep(0.03, 0.08, px)));
      col = base * (1.0 - 0.30 * smoothstep(0.35, 0.0, GRD - y) * step(style, 0.5));
      return;
    }

    // ---------- CÁC LẦU ----------
    float fl = floor((y - GRD) / FLOOR), fy = y - GRD - fl * FLOOR;
    float n = corner > 0.5 ? max(1.0, floor(W / 3.4)) : style < 0.5 ? (W < 5.6 ? 1.0 : 2.0) : style < 1.5 ? (W < 4.6 ? 1.0 : (W < 7.0 ? 2.0 : 3.0)) : style < 2.5 ? 1.0 : (W < 4.6 ? 2.0 : (W < 7.0 ? 3.0 : 4.0));
    float cell = (W - 0.4) / n;
    float hw = style < 0.5 ? min(cell * 0.5 - 0.25, 1.35) : style < 1.5 ? (n < 1.5 ? 1.05 : min(0.75, cell * 0.5 - 0.3)) : style < 2.5 ? W * 0.5 - 0.35 : 0.45;
    float y0 = style < 0.5 ? 0.04 : style < 1.5 ? 0.95 : style < 2.5 ? 0.30 : 0.80;
    float y1 = style < 0.5 ? 2.60 : style < 1.5 ? 2.35 : style < 2.5 ? 2.95 : 2.30;
    float iu = clamp(floor((u - 0.2) / cell), 0.0, n - 1.0);
    float lx = u - 0.2 - (iu + 0.5) * cell;
    float ws = fract(s * 37.0 + fl * 0.317 + iu * 0.531);
    vec3 c = paint * grime;
    // gờ sàn mỗi lầu và cột biên
    c = mix(c, trim * grime, step(fy, 0.16) * 0.9);
    if (r3 < 0.45) c = mix(c, trim * grime, step(min(u, W - u), 0.20) * 0.85);
    // vệt nước dưới bậu cửa
    float under = step(abs(lx), hw + 0.05) * smoothstep(0.9, 0.0, y0 - fy) * step(fy, y0);
    c *= 1.0 - 0.16 * under * smoothstep(0.35, 0.8, n2);
    if (abs(lx) < hw && fy > y0 && fy < y1) {
      vec2 wUv = vec2((lx + hw) / (2.0 * hw), (fy - y0) / (y1 - y0));
      float nP = style < 0.5 ? 4.0 : style < 1.5 ? (n < 1.5 ? 4.0 : 2.0) : style < 2.5 ? floor(max(2.0, 2.0 * hw / 1.05)) : 2.0;
      float pw = 2.0 * hw / nP;
      float mx = abs(mod(lx + hw + pw * 0.5, pw) - pw * 0.5);
      float t = style > 1.5 && style < 2.5 ? 0.030 : 0.045;
      float fr = smoothstep(t + px, t - px, mx) + smoothstep(t + px, t - px, min(fy - y0, y1 - fy)) + smoothstep(t + px, t - px, abs(fy - (style < 0.5 ? 2.08 : style < 2.5 && style > 1.5 ? 2.25 : -9.0)));
      if (style < 0.5) fr += step(fy, 0.75) * step(0.55, r4); // cửa pa nô: phần dưới đặc
      fr = clamp(fr, 0.0, 1.0);
      vec3 glow;
      float lit = step(0.66, ws);
      vec3 room = hzRoom(wUv, vec2(2.0 * hw, y1 - y0), wN, ws, lit, glow);
      c = mix(hzGlass(room, wN, style > 1.5 && style < 2.5 ? 0.12 : 0.0), frameC, fr);
      glass = 1.0 - fr; emit = glow * (1.0 - fr);
      // hốc cửa sâu ~12 cm: mép trên và mép bên khuất nắng
      c *= 1.0 - 0.5 * smoothstep(0.22, 0.0, y1 - fy);
    } else if (style > 2.5 && abs(abs(lx) - hw - 0.23) < 0.22 && fy > y0 && fy < y1 && dist > uFrontR) {
      c = frameC * (0.9 + 0.2 * sin(fy * 70.0) * (1.0 - smoothstep(0.02, 0.05, px)));
    }
    // ở xa (không có chi tiết 3D): vẽ lan can + bóng ban công bằng màu
    if (dist > uFrontR) {
      if (style < 0.5) { float b = step(fy, 0.95); c = mix(c, mix(c * 0.62, trim * 0.7, step(0.90, fy) + step(fy, 0.18)), b * 0.8); glass *= 1.0 - b * 0.6; }
      else if (style < 1.5) c *= 1.0 - 0.35 * step(abs(lx), hw + 0.15) * smoothstep(0.10, 0.0, abs(fy - y1 - 0.08));
    }
    if (style < 0.5) c *= 1.0 - 0.32 * smoothstep(1.1, 0.0, FLOOR - fy) * step(y, H - FLOOR); // khuất dưới ban công lầu trên
    col = c;
  }
`.replace(/GRD/g, GROUND_H.toFixed(1)).replace(/FLOOR/g, FLOOR_H.toFixed(1));

// Hông nhà nào trống từ sát tường tới 5 m (đầu dãy, góc phố)? bit 1 = hông phải (k=1), bit 2 = hông trái (k=3).
// Nhà cao hơn hàng xóm vẫn coi là bị che: phần nhô lên là tường xi măng trơn, đúng như ngoài đời.
function openSides(list) {
  const G = 8, grid = new Map(), out = new Uint8Array(list.length);
  list.forEach((g, q) => {
    const x = g[0] + g[2] * g[6] / 2 + g[4] * g[7] / 2, z = g[1] + g[3] * g[6] / 2 + g[5] * g[7] / 2;
    const k = Math.floor(x / G) * 100003 + Math.floor(z / G);
    if (!grid.has(k)) grid.set(k, []);
    grid.get(k).push(q);
  });
  const hit = (x, z, self) => {
    const i = Math.floor(x / G), j = Math.floor(z / G);
    for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) for (const q of grid.get((i + a) * 100003 + j + b) || []) {
      if (q === self) continue;
      const g = list[q], dx = x - g[0], dz = z - g[1], u = dx * g[2] + dz * g[3], n = dx * g[4] + dz * g[5];
      if (u > -0.1 && u < g[6] + 0.1 && n > -0.1 && n < g[7] + 0.1) return true;
    }
    return false;
  };
  list.forEach((g, q) => {
    for (const [bit, a0, dir] of [[1, g[6], 1], [2, 0, -1]]) {
      let free = true;
      for (const e of [0.6, 2.8, 5.0]) for (const t of [0.25, 0.7]) {
        const a = a0 + dir * e;
        if (free && hit(g[0] + g[2] * a + g[4] * g[7] * t, g[1] + g[3] * a + g[5] * g[7] * t, q)) free = false;
      }
      if (free) out[q] |= bit;
    }
  });
  return out;
}

// Lưới hộp nhà ống có aWall. Cùng định dạng với genHouseArrays cũ (pos, col, idx) + wall.
export function genHouseArraysDetailed(list, yBase, toLin8) {
  const n = list.length, V = 20;
  const pos = new Float32Array(n * V * 3), wall = new Float32Array(n * V * 4);
  const col = new Uint8Array(n * V * 4), idx = new Uint32Array(n * 30), base = new Float32Array(n * V); // base: cao độ nền từng nhà (phố dốc, g[11])
  const open = openSides(list);
  list.forEach((g, q) => { g[10] = open[q]; }); // HouseFronts dùng lại
  let v = 0, t = 0, hi = 0;
  for (const [ox, oz, ux, uz, nx, nz, w, d, h, c, , yo = 0] of list) {
    const y0 = yBase + yo; base.fill(yo, v, v + V);
    const P = [[ox, oz], [ox + ux * w, oz + uz * w], [ox + ux * w + nx * d, oz + uz * w + nz * d], [ox + nx * d, oz + nz * d]];
    const r = toLin8(c[0]), g = toLin8(c[1]), b = toLin8(c[2]);
    const seed = houseSeed(ox, oz), op = open[hi++];
    for (let k = 0; k < 4; k++) {
      const A = P[k], B = P[(k + 1) % 4], L = k % 2 ? d : w, code = k * 2 + seed + ((k === 1 && op & 1) || (k === 3 && op & 2) ? 8 : 0);
      const quad = [[A, 0, 0], [B, L, 0], [B, L, h], [A, 0, h]];
      for (let q = 0; q < 4; q++) {
        const [p, u, y] = quad[q], i = v + q;
        pos[i * 3] = p[0]; pos[i * 3 + 1] = y0 + y; pos[i * 3 + 2] = p[1];
        wall[i * 4] = u; wall[i * 4 + 1] = L; wall[i * 4 + 2] = h; wall[i * 4 + 3] = code;
        col[i * 4] = r; col[i * 4 + 1] = g; col[i * 4 + 2] = b; col[i * 4 + 3] = 255;
      }
      idx.set([v, v + 1, v + 2, v, v + 2, v + 3], t);
      v += 4; t += 6;
    }
    for (let q = 0; q < 4; q++) {
      const i = v + q;
      pos[i * 3] = P[q][0]; pos[i * 3 + 1] = y0 + h; pos[i * 3 + 2] = P[q][1];
      wall[i * 4 + 1] = -1; wall[i * 4 + 3] = seed;
      col[i * 4] = r; col[i * 4 + 1] = g; col[i * 4 + 2] = b; col[i * 4 + 3] = 255;
    }
    idx.set([v, v + 1, v + 2, v, v + 2, v + 3], t);
    v += 4; t += 6;
  }
  return { pos, col, idx, wall, base };
}

// ---------------------------------------------------------------- chi tiết 3D gần xe
const CELL = 100;
// mã bề mặt (alpha của màu đỉnh × 255): 255 đặc · 200 song sắt · 160 kính · 120 bạt sọc · 80 tôn sóng · 40 cục nóng
export class Buf {
  constructor() { this.p = []; this.c = []; this.u = []; this.i = []; }
  frame(h) { this.h = h; return this; }
  // điểm trong hệ mặt tiền: a dọc mặt tiền, y cao, z nhô ra đường
  _pt(a, y, z) { const h = this.h; this.p.push(h.ox + h.ux * a - h.nx * z, h.y + y, h.oz + h.uz * a - h.nz * z); }
  quad(q, uv, rgb, code = 255) {
    const n = this.p.length / 3;
    for (let k = 0; k < 4; k++) { this._pt(q[k][0], q[k][1], q[k][2]); this.c.push(rgb[0], rgb[1], rgb[2], code); this.u.push(uv[k][0], uv[k][1]); }
    this.i.push(n, n + 1, n + 2, n, n + 2, n + 3);
  }
  // hộp không có mặt lưng (áp vào tường)
  box(a0, a1, y0, y1, z0, z1, rgb, code = 255, back = false) {
    const w = a1 - a0, h = y1 - y0, d = z1 - z0;
    this.quad([[a0, y0, z1], [a1, y0, z1], [a1, y1, z1], [a0, y1, z1]], [[0, 0], [w, 0], [w, h], [0, h]], rgb, code);
    this.quad([[a0, y1, z1], [a1, y1, z1], [a1, y1, z0], [a0, y1, z0]], [[0, 0], [w, 0], [w, d], [0, d]], rgb);
    this.quad([[a0, y0, z0], [a1, y0, z0], [a1, y0, z1], [a0, y0, z1]], [[0, 0], [w, 0], [w, d], [0, d]], rgb);
    this.quad([[a0, y0, z0], [a0, y0, z1], [a0, y1, z1], [a0, y1, z0]], [[0, 0], [d, 0], [d, h], [0, h]], rgb);
    this.quad([[a1, y0, z1], [a1, y0, z0], [a1, y1, z0], [a1, y1, z1]], [[0, 0], [d, 0], [d, h], [0, h]], rgb);
    if (back) this.quad([[a1, y0, z0], [a0, y0, z0], [a0, y1, z0], [a1, y1, z0]], [[0, 0], [w, 0], [w, h], [0, h]], rgb);
  }
  // trụ tròn nằm ngang dọc mặt tiền (bồn inox, ống): tâm (a, y, z), bán kính r, dài l
  tru(a, y, z, r, l, rgb, code = 60) {
    const N = 10, P = (i) => [y + r * Math.cos(i * 6.28318 / N), z + r * Math.sin(i * 6.28318 / N)];
    for (let i = 0; i < N; i++) {
      const [y0, z0] = P(i), [y1, z1] = P(i + 1); this.quad([[a - l / 2, y1, z1], [a + l / 2, y1, z1], [a + l / 2, y0, z0], [a - l / 2, y0, z0]], [[0, 0], [l, 0], [l, r], [0, r]], rgb, code);
      this.quad([[a - l / 2, y, z], [a - l / 2, y1, z1], [a - l / 2, y0, z0], [a - l / 2, y, z]], [[0, 0], [0, 0], [0, 0], [0, 0]], rgb, code); this.quad([[a + l / 2, y, z], [a + l / 2, y0, z0], [a + l / 2, y1, z1], [a + l / 2, y, z]], [[0, 0], [0, 0], [0, 0], [0, 0]], rgb, code);
    }
  }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.p), 3));
    g.setAttribute('color', new THREE.BufferAttribute(new Uint8Array(this.c), 4, true));
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(this.u), 2));
    g.setIndex(this.i.length > 65535 || this.p.length / 3 > 65535 ? new THREE.BufferAttribute(new Uint32Array(this.i), 1) : new THREE.BufferAttribute(new Uint16Array(this.i), 1));
    g.computeBoundingSphere();
    return g;
  }
}

function buildFront(h, solid, thin, lin8, commercial) {
  const { W, H, s } = h;
  const r1 = fract(s * 7), r2 = fract(s * 13), r3 = fract(s * 29), r4 = fract(s * 53), r5 = fract(s * 97), r6 = fract(s * 113);
  const style = styleOf(s), nUp = Math.max(0, Math.round((H - GROUND_H) / FLOOR_H));
  const L = (r, g, b) => [lin8(r), lin8(g), lin8(b)];
  const paint = [h.c[0], h.c[1], h.c[2]].map((v) => Math.round(lin8(v) * 0.80));
  const trim = r2 < 0.5 ? [173, 168, 155] : r2 < 0.8 ? paint.map((v) => Math.round(v * 0.62)) : [77, 56, 43];
  const iron = r3 < 0.6 ? [14, 14, 16] : [120, 118, 112];
  const metal = [92, 95, 98];
  solid.frame(h); thin.frame(h);

  // tường chắn mái + gờ đỉnh
  const ph = 0.55 + 0.5 * r5;
  solid.box(0, W, H, H + ph, -0.14, 0.05, paint, 255, true);
  solid.box(-0.02, W + 0.02, H + ph, H + ph + 0.09, -0.18, 0.12, trim, 255, true);

  for (let f = 0; f < nUp; f++) {
    const y = GROUND_H + f * FLOOR_H;
    const { n, cell, hw } = openings(style, W);
    if (style === 0 || (style === 1 && f === 0 && r4 < 0.4)) {
      const D = 0.85 + 0.45 * r5;
      solid.box(0.04, W - 0.04, y - 0.10, y + 0.06, 0, D, trim);
      if (r4 < 0.62 || style === 1) { // song sắt
        thin.quad([[0.06, y + 0.06, D - 0.04], [W - 0.06, y + 0.06, D - 0.04], [W - 0.06, y + 1.02, D - 0.04], [0.06, y + 1.02, D - 0.04]], [[0, 0], [W, 0], [W, 0.96], [0, 0.96]], iron, 200);
        thin.quad([[0.06, y + 0.06, 0], [0.06, y + 0.06, D - 0.04], [0.06, y + 1.02, D - 0.04], [0.06, y + 1.02, 0]], [[0, 0], [D, 0], [D, 0.96], [0, 0.96]], iron, 200);
        thin.quad([[W - 0.06, y + 0.06, D - 0.04], [W - 0.06, y + 0.06, 0], [W - 0.06, y + 1.02, 0], [W - 0.06, y + 1.02, D - 0.04]], [[0, 0], [D, 0], [D, 0.96], [0, 0.96]], iron, 200);
        solid.box(0.04, W - 0.04, y + 1.00, y + 1.05, D - 0.07, D - 0.01, iron);
      } else if (r4 < 0.82) { // kính cường lực
        thin.quad([[0.06, y + 0.06, D - 0.04], [W - 0.06, y + 0.06, D - 0.04], [W - 0.06, y + 1.0, D - 0.04], [0.06, y + 1.0, D - 0.04]], [[0, 0], [W, 0], [W, 0.94], [0, 0.94]], [40, 62, 66], 160);
        solid.box(0.04, W - 0.04, y + 0.99, y + 1.04, D - 0.07, D - 0.01, metal);
      } else { // tường xây thấp
        solid.box(0.04, W - 0.04, y + 0.06, y + 0.95, D - 0.12, D, paint, 255, true);
        solid.box(0.02, W - 0.02, y + 0.95, y + 1.02, D - 0.16, D + 0.03, trim, 255, true);
      }
      if (fract(s * 61 + f * 0.43) < 0.28) { // chậu cây ban công
        const a = 0.4 + (W - 1.6) * fract(s * 19 + f * 0.3);
        solid.box(a, a + 0.8, y + 0.06, y + 0.34, D - 0.42, D - 0.14, [120, 62, 40], 255, true);
        solid.box(a - 0.05, a + 0.85, y + 0.34, y + 0.34 + 0.3 + 0.35 * r6, D - 0.48, D - 0.08, [22, 48, 14], 20, true);
      }
    }
    if (style === 1) {
      for (let k = 0; k < n; k++) {
        const c = 0.2 + (k + 0.5) * cell;
        solid.box(c - hw - 0.15, c + hw + 0.15, y + 2.42, y + 2.52, 0, 0.45, trim);
        solid.box(c - hw - 0.08, c + hw + 0.08, y + 0.87, y + 0.95, 0, 0.10, trim);
      }
    } else if (style === 2) { // khung bao nhô
      solid.box(0.12, 0.30, y + 0.10, y + 3.10, 0, 0.26, trim);
      solid.box(W - 0.30, W - 0.12, y + 0.10, y + 3.10, 0, 0.26, trim);
      solid.box(0.12, W - 0.12, y + 3.00, y + 3.14, 0, 0.26, trim);
      if (r4 < 0.5) for (let k = 0; k < 4; k++) solid.box(0.30, W - 0.30, y + 2.36 + k * 0.15, y + 2.40 + k * 0.15, 0.10, 0.24, metal);
    } else if (style === 3) { // cánh cửa chớp mở áp tường
      const g = r3 < 0.6 ? [26, 56, 38] : [60, 36, 22];
      for (let k = 0; k < n; k++) {
        const c = 0.2 + (k + 0.5) * cell;
        solid.box(c - hw - 0.44, c - hw - 0.02, y + 0.80, y + 2.30, 0, 0.05, g, 100);
        solid.box(c + hw + 0.02, c + hw + 0.44, y + 0.80, y + 2.30, 0, 0.05, g, 100);
        solid.box(c - hw - 0.06, c + hw + 0.06, y + 0.72, y + 0.80, 0, 0.09, trim);
        solid.box(c - hw - 0.12, c + hw + 0.12, y + 2.38, y + 2.46, 0, 0.22, trim);
      }
    }
    // cục nóng điều hoà
    if (fract(s * 43 + f * 0.37) < 0.42) {
      const a = r6 < 0.5 ? 0.08 : W - 0.92, y0 = y + (style === 0 ? 0.10 : 0.12), z = style === 0 ? 0.03 : 0.08;
      solid.box(a, a + 0.84, y0, y0 + 0.58, z, z + 0.32, [168, 168, 160], 40);
    }
  }
  // ống thoát nước nhựa chạy dọc mép nhà, hộp công tơ điện, chuồng cọp, dây phơi đồ, chảo thu
  const r7 = fract(s * 151), r8 = fract(s * 173), r9 = fract(s * 211);
  if (r7 < 0.55 && nUp) { const a = r8 < 0.5 ? 0.03 : W - 0.11, mau = r9 < 0.6 ? [150, 152, 150] : [58, 78, 104]; solid.box(a, a + 0.08, 0.15, H + 0.1, 0.05, 0.13, mau); for (let y = 1.2; y < H; y += 1.9) solid.box(a - 0.015, a + 0.095, y, y + 0.03, 0.05, 0.145, metal); }
  if (r8 < 0.7) { const a = r7 < 0.5 ? 0.16 : W - 0.52; solid.box(a, a + 0.34, 3.15, 3.55, 0.02, 0.17, [126, 132, 134]); solid.box(a + 0.06, a + 0.28, 3.3, 3.5, 0.165, 0.175, [30, 34, 38]); if (r9 < 0.5) solid.box(a + 0.4, a + 0.66, 3.2, 3.52, 0.02, 0.14, [150, 150, 142]); }
  for (let f = 0; f < nUp; f++) {
    const y = GROUND_H + f * FLOOR_H, q = fract(s * 131 + f * 0.61);
    if (style === 1 && q < 0.42) { // chuồng cọp: khung sắt nhô ra ngoài cửa sổ, trong để chậu cây
      const { n, cell, hw } = openings(style, W), k = Math.min(n - 1, Math.floor(q * 7.1) % n), c = 0.2 + (k + 0.5) * cell, a0 = c - hw - 0.1, a1 = c + hw + 0.1, y0 = y + 0.72, y1 = y + 2.4, D = 0.48, w = a1 - a0, hh = y1 - y0, sat = r9 < 0.5 ? [24, 26, 28] : [140, 142, 140];
      thin.quad([[a0, y0, D], [a1, y0, D], [a1, y1, D], [a0, y1, D]], [[0, 0], [w, 0], [w, hh], [0, hh]], sat, 200);
      thin.quad([[a0, y0, 0], [a0, y0, D], [a0, y1, D], [a0, y1, 0]], [[0, 0], [D, 0], [D, hh], [0, hh]], sat, 200); thin.quad([[a1, y0, D], [a1, y0, 0], [a1, y1, 0], [a1, y1, D]], [[0, 0], [D, 0], [D, hh], [0, hh]], sat, 200);
      for (const yy of [y0, y0 + hh * 0.5, y1 - 0.03]) solid.box(a0, a1, yy, yy + 0.03, D - 0.02, D + 0.012, sat); solid.box(a0, a1, y0 - 0.02, y0 + 0.012, 0, D, [96, 98, 98], 255, true);
      if (q < 0.26) { const b = a0 + 0.1 + (w - 0.7) * r8; solid.box(b, b + 0.42, y0 + 0.01, y0 + 0.2, 0.18, 0.4, [118, 60, 40], 255, true); solid.box(b - 0.05, b + 0.47, y0 + 0.2, y0 + 0.62, 0.12, 0.44, [26, 56, 16], 20, true); }
    }
    if (style === 0 && q > 0.55 && q < 0.85) { // dây phơi quần áo trên ban công
      const D = 0.55 + 0.3 * r5, M = [[150, 40, 40], [40, 70, 130], [200, 198, 190], [60, 110, 90], [190, 150, 60], [90, 60, 110], [34, 36, 42]]; solid.box(0.1, W - 0.1, y + 2.18, y + 2.195, D, D + 0.012, metal);
      for (let k = 0, a = 0.3 + 0.4 * r6; a < W - 0.7; k++) { const w = 0.34 + 0.22 * fract(q * 13 + k * 0.37), l = 0.5 + 0.45 * fract(q * 29 + k * 0.53); thin.quad([[a, y + 2.18 - l, D + 0.03], [a + w, y + 2.18 - l, D + 0.03], [a + w * 0.96, y + 2.19, D + 0.005], [a + w * 0.04, y + 2.19, D + 0.005]], [[0, 0], [w, 0], [w, l], [0, l]], M[Math.floor(fract(q * 41 + k * 0.29) * 6.99)], 255); a += w + 0.06 + 0.3 * fract(q * 53 + k * 0.7); }
    }
    if (style !== 2) { solid.box(-0.005, W + 0.005, y - 0.03, y + 0.05, 0, 0.055, trim); } // gờ chỉ từng sàn
  }
  // mái hiên tầng trệt (nhà ở; cửa hàng đã có mái trong ảnh mặt tiền)
  if (!(commercial && r1 < 0.72) && r5 < 0.45) {
    const D = 1.1 + 0.8 * r6, y1 = 3.62, y0 = y1 - 0.42;
    const tint = [[14, 62, 120], [18, 92, 66], [150, 30, 26], [170, 150, 118], [60, 66, 72]][Math.floor(r4 * 4.99)];
    const code = r2 < 0.6 ? 120 : 80;
    thin.quad([[0.05, y0, D], [W - 0.05, y0, D], [W - 0.05, y1, 0.02], [0.05, y1, 0.02]], [[0, 0], [W, 0], [W, D], [0, D]], tint, code);
    if (code === 120) thin.quad([[0.05, y0 - 0.22, D], [W - 0.05, y0 - 0.22, D], [W - 0.05, y0, D], [0.05, y0, D]], [[0, 0], [W, 0], [W, 0.22], [0, 0.22]], tint, 120);
  }
  // sân thượng: tum cầu thang hoặc mái tôn che
  if (nUp >= 2 && r6 < 0.35) solid.box(0.15, W - 0.15, H, H + 2.6, -7.0, -3.2, paint, 255, true);
  else if (nUp >= 1 && r6 < 0.62) {
    const ton = r1 < 0.4 ? [26, 58, 100] : r1 < 0.7 ? [96, 30, 22] : [120, 122, 124];
    thin.quad([[0.05, H + 2.35, -0.2], [W - 0.05, H + 2.35, -0.2], [W - 0.05, H + 2.75, -4.6], [0.05, H + 2.75, -4.6]], [[0, 0], [W, 0], [W, 4.4], [0, 4.4]], ton, 80);
    for (const a of [0.12, W - 0.18]) solid.box(a, a + 0.06, H, H + 2.36, -0.3, -0.24, metal, 255, true);
  }
}

// Hông nhà góc: ô văng + bậu cửa + tường chắn mái (cửa sổ do shader vẽ, cùng cách chia nhịp)
function buildSides(g, op, solid, yBase, lin8) {
  const [ox, oz, ux, uz, nx, nz, w, d, H, c] = g, s = houseSeed(ox, oz);
  const nUp = Math.max(0, Math.round((H - GROUND_H) / FLOOR_H)), r2 = fract(s * 13);
  const paint = c.map((v) => Math.round(lin8(v) * 0.80));
  const trim = r2 < 0.5 ? [173, 168, 155] : r2 < 0.8 ? paint.map((v) => Math.round(v * 0.62)) : [77, 56, 43];
  const n = Math.max(1, Math.floor(d / 3.4)), cell = (d - 0.4) / n, old = s >= 0.84;
  const hw = old ? 0.45 : n === 1 ? 1.05 : Math.min(0.75, cell * 0.5 - 0.3), top = old ? 2.38 : 2.42, sill = old ? 0.72 : 0.87;
  for (const bit of [1, 2]) {
    if (!(op & bit)) continue;
    // mép trái của tường khi đứng ngoài nhìn vào: k=1 bắt đầu từ góc trước phải, k=3 từ góc sau trái
    const h = bit === 1 ? { ox: ox + ux * w, oz: oz + uz * w, ux: nx, uz: nz, nx: -ux, nz: -uz } : { ox: ox + nx * d, oz: oz + nz * d, ux: -nx, uz: -nz, nx: ux, nz: uz };
    solid.frame({ ...h, y: yBase });
    solid.box(0, d, H, H + 0.55 + 0.5 * fract(s * 97), -0.14, 0.05, paint, 255, true);
    for (let k = 0; k < n; k++) {
      const m = 0.2 + (k + 0.5) * cell;
      solid.box(m - 0.85, m + 0.85, 2.45, 2.54, 0, 0.4, trim);
      for (let f = 0; f < nUp; f++) {
        const y = GROUND_H + f * FLOOR_H;
        solid.box(m - hw - 0.15, m + hw + 0.15, y + top, y + top + 0.09, 0, 0.42, trim);
        solid.box(m - hw - 0.08, m + hw + 0.08, y + sill, y + sill + 0.08, 0, 0.10, trim);
      }
    }
  }
}

function makeDetailMaterial(thin) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, flatShading: true, side: thin ? THREE.DoubleSide : THREE.FrontSide });
  m.name = thin ? 'NT_FrontThin' : 'NT_FrontSolid';
  m.userData.uShift = { value: 0 };
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uShift = m.userData.uShift;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vHf; varying vec3 vHfW;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvHf = uv; vHfW = (modelMatrix * vec4(position, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vHf; varying vec3 vHfW;\nuniform float uShift;\nfloat hfRough;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        {
          float code = floor(vColor.a * 255.0 + 0.5);
          diffuseColor.a = 1.0; hfRough = 0.0;
          float px = max(fwidth(vHf.x), fwidth(vHf.y));
          float ign = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))) + uShift);
          if (code > 190.0 && code < 210.0) { // song sắt: xa thì thành lưới thưa thay vì nhấp nháy
            float b = smoothstep(0.012 + px, 0.012 - px * 0.5, abs(fract(vHf.x / 0.115) - 0.5) * 0.115);
            b = max(b, smoothstep(0.02 + px, 0.02 - px * 0.5, min(abs(vHf.y - 0.05), abs(vHf.y - 0.80))));
            b = mix(b, 0.30, smoothstep(0.03, 0.08, px));
            if (b < max(ign, 0.08)) discard;
          } else if (code > 150.0 && code < 170.0) {
            if (ign > 0.42) discard;
            hfRough = -0.7;
          } else if (code > 110.0 && code < 130.0) {
            float st = smoothstep(-px, px, sin(vHf.x * 11.0) * 0.09);
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.60, 0.59, 0.55), st) * (0.9 + 0.1 * smoothstep(0.0, 0.5, vHf.y));
          } else if (code > 90.0 && code < 105.0) {
            diffuseColor.rgb *= 1.0 + 0.3 * (1.0 - smoothstep(0.01, 0.04, px)) * sin(vHf.y * 90.0);
          } else if (code > 70.0 && code < 90.0) {
            diffuseColor.rgb *= 1.0 + 0.2 * (1.0 - smoothstep(0.03, 0.10, px)) * sin(vHf.x * 42.0);
            hfRough = -0.3;
          } else if (code > 55.0 && code < 65.0) { hfRough = -0.62; // inox, tấm pin nóng lạnh
          } else if (code > 30.0 && code < 48.0) { // quạt cục nóng
            float r = length(vHf - vec2(0.32, 0.29));
            float ring = smoothstep(0.24 + px, 0.24 - px, r);
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.055) + 0.10 * step(0.5, fract(r * 22.0)) * (1.0 - smoothstep(0.01, 0.03, px)), ring);
          } else if (code > 10.0 && code < 30.0) { // cây trong chậu: khoét mép cho ra bụi lá
            vec2 q = floor(vHf / 0.045);
            float h = fract(sin(dot(q, vec2(12.9898, 78.233))) * 43758.5453);
            if (h < 0.16 + 0.5 * smoothstep(0.2, 0.6, vHf.y)) discard;
            diffuseColor.rgb *= 0.6 + 1.1 * h;
          }
          float gh = vHfW.y - 0.15;
          if (gh < 1.4 && !(code > 10.0 && code < 30.0)) { // chân tường, cửa cuốn bám bụi
            float gn = 0.5 + 0.25 * sin((vHfW.x + vHfW.z) * 2.3) + 0.25 * sin((vHfW.x - vHfW.z) * 5.9 + 1.0);
            diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 0.5 + vec3(0.028, 0.023, 0.017), 0.55 * smoothstep(0.22 + 0.55 * gn, 0.0, gh)) * mix(0.82, 1.0, smoothstep(0.0, 1.3, gh));
          }
        }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor = clamp(roughnessFactor + hfRough, 0.05, 1.0);');
  };
  m.customProgramCacheKey = () => 'ntFront5' + (thin ? 't' : 's');
  return m;
}

export class HouseFronts {
  constructor({ parent, perTile, yBase, toLin8, isCommercial = () => false }) {
    this.group = new THREE.Group();
    this.group.name = 'NT_HouseFronts';
    parent.add(this.group);
    this.cells = new Map();
    this.y = yBase; this.toLin8 = toLin8; this.isCommercial = isCommercial;
    this.radius = 150;
    this.mats = [makeDetailMaterial(false), makeDetailMaterial(true)];
    this.live = new Set();
    this.queue = [];
    this.maxMs = 0;
    for (const list of perTile.values()) for (const g of list) {
      const a = g[0] + g[2] * g[6] * 0.5, b = g[1] + g[3] * g[6] * 0.5;
      const i = Math.floor(a / CELL), j = Math.floor(b / CELL), k = i * 100003 + j;
      let c = this.cells.get(k);
      if (!c) this.cells.set(k, (c = { i, j, list: [], meshes: null, d: 0 }));
      c.list.push(g);
    }
  }

  // Căn đã có mặt tiền dựng tay (facades_nt.js) thì không dựng chồng
  setHeroBays(bays) {
    this.hero = new Map();
    for (const b of bays || []) {
      const k = `${Math.round(b[0] / 4)},${Math.round(b[1] / 4)}`;
      if (!this.hero.has(k)) this.hero.set(k, []);
      this.hero.get(k).push(b);
    }
    for (const c of this.live) this._drop(c);
    this.live.clear();
    this.last = null;
  }

  // Vật dựng tay khác cùng cách nạp theo ô (toà nhà của facades_nt.js): [{ x, z, build(solid, thin, lin8) }]
  themNha(ds) {
    for (const t of ds) { const i = Math.floor(t.x / CELL), j = Math.floor(t.z / CELL), k = i * 100003 + j; let c = this.cells.get(k); if (!c) this.cells.set(k, (c = { i, j, list: [], meshes: null, d: 0 })); (c.them ||= []).push(t); }
    this.last = null;
  }

  _isHero(x, z) {
    if (!this.hero) return false;
    const i = Math.round(x / 4), j = Math.round(z / 4);
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const h of this.hero.get(`${i + a},${j + b}`) || []) if (Math.hypot(h[0] - x, h[1] - z) < 1.8) return true;
    return false;
  }

  // Dựng dần: mỗi khung chỉ tiêu ~3 ms (ms = Infinity: dựng hết ngay, dùng khi dịch chuyển). Trả về true khi xong.
  _build(c, ms) {
    const t0 = performance.now();
    const job = (c.job ||= { solid: new Buf(), thin: new Buf(), i: 0 });
    while (job.i < c.list.length) {
      const g = c.list[job.i++], W = g[6], cx = g[0] + g[2] * W * 0.5, cz = g[1] + g[3] * W * 0.5;
      if (W >= 2.8 && !this._isHero(cx, cz)) {
        buildFront({ ox: g[0], oz: g[1], ux: g[2], uz: g[3], nx: g[4], nz: g[5], W, H: g[8], c: g[9], s: houseSeed(g[0], g[1]), y: this.y + (g[11] || 0) }, job.solid, job.thin, this.toLin8, this.isCommercial(cx, cz));
        if (g[10]) buildSides(g, g[10], job.solid, this.y + (g[11] || 0), this.toLin8);
      }
      if (performance.now() - t0 > ms) { this.maxMs = Math.max(this.maxMs, performance.now() - t0); return false; }
    }
    for (job.k ||= 0; job.k < (c.them?.length || 0);) { c.them[job.k++].build(job.solid, job.thin, this.toLin8); if (performance.now() - t0 > ms) return false; }
    c.job = null;
    c.meshes = [];
    [job.solid, job.thin].forEach((b, k) => {
      if (!b.i.length) return;
      const m = new THREE.Mesh(b.geometry(), this.mats[k]);
      m.castShadow = k === 0; m.receiveShadow = true; m.userData.noFarShadow = true;
      m.name = k ? 'NT_FrontThin' : 'NT_FrontSolid';
      this.group.add(m); m.updateMatrixWorld(true);
      c.meshes.push(m);
    });
    if (ms < 1000) this.maxMs = Math.max(this.maxMs, performance.now() - t0);
    return true;
  }
  _drop(c) { for (const m of c.meshes || []) { m.removeFromParent(); m.geometry.dispose(); } c.meshes = null; }

  // Ô 100 m gần nhất trước
  update(pos, budget = 1) {
    this.frame = ((this.frame || 0) + 1) % 1024;
    this.mats[1].userData.uShift.value = this.temporal ? (this.frame * 0.61803) % 1 : 0;
    const R = this.radius, x = pos.x, z = pos.z;
    const dist = (c) => Math.hypot(Math.max(c.i * CELL - x, 0, x - (c.i + 1) * CELL), Math.max(c.j * CELL - z, 0, z - (c.j + 1) * CELL));
    if (!this.last || Math.hypot(this.last.x - x, this.last.z - z) > 6 || this.queue.length) {
      this.last = { x, z };
      for (const c of this.live) if (dist(c) > R + 40) { this._drop(c); this.live.delete(c); }
      this.queue.length = 0;
      const n = Math.ceil(R / CELL) + 1, ci = Math.floor(x / CELL), cj = Math.floor(z / CELL);
      for (let i = ci - n; i <= ci + n; i++) for (let j = cj - n; j <= cj + n; j++) {
        const c = this.cells.get(i * 100003 + j);
        if (!c || c.meshes || (c.d = dist(c)) >= R) continue;
        if (c.list.every((g) => g[10] !== undefined)) this.queue.push(c);
        else this.last = null; // ô 500 m chứa nó chưa dựng xong: khung sau thử lại
      }
      this.queue.sort((a, b) => a.d - b.d);
      for (let k = 0; k < budget && this.queue.length; k++) {
        if (!this._build(this.queue[0], budget > 1 ? Infinity : 3)) break;
        this.live.add(this.queue.shift());
      }
    }
  }
  setRadius(r) { if (r !== this.radius) { this.radius = r; this.last = null; } }
}
