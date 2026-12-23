import * as THREE from 'three';
import { TROI_GLSL, troiUniforms } from './bau_troi.js';

// Fast procedural PBR texture & reflective water shader generator (<40ms startup, zero extra downloads)
function makeCanvasTex(size, drawFn, repeatX = 1, repeatY = 1, isColor = true) {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  drawFn(ctx, size);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = 8;
  if (isColor) tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createPBRTextures() {
  // 1. Lush Tropical / Highland Grass (multi-tone noise + grass blades)
  const grassColor = makeCanvasTex(512, (ctx, s) => {
    ctx.fillStyle = '#3d6b34';
    ctx.fillRect(0, 0, s, s);
    for (let i = 0; i < 6500; i++) {
      const x = (Math.sin(i * 12.9898) * 43758.5453) % 1;
      const y = (Math.sin(i * 78.233) * 19341.231) % 1;
      const px = Math.abs(x) * s;
      const py = Math.abs(y) * s;
      const tone = i % 3 === 0 ? '#4e8240' : (i % 3 === 1 ? '#2f5628' : '#5e9248');
      ctx.fillStyle = tone;
      ctx.fillRect(px, py, 2 + (i % 3), 5 + (i % 6));
    }
    // Subtle organic meadow patches
    for (let p = 0; p < 28; p++) {
      const px = ((p * 97) % s);
      const py = ((p * 151) % s);
      const g = ctx.createRadialGradient(px, py, 4, px, py, 42);
      g.addColorStop(0, p % 2 === 0 ? 'rgba(115, 165, 72, 0.22)' : 'rgba(32, 62, 26, 0.2)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(px - 42, py - 42, 84, 84);
    }
  }, 24, 24);

  // 2. Striated Mountain Rock Cliff (Khánh Lê pass granite/basalt)
  const rockColor = makeCanvasTex(512, (ctx, s) => {
    ctx.fillStyle = '#5c5a55';
    ctx.fillRect(0, 0, s, s);
    for (let y = 0; y < s; y += 6) {
      const shade = 78 + Math.round(Math.sin(y * 0.08) * 16 + Math.cos(y * 0.23) * 10);
      ctx.fillStyle = `rgb(${shade + 4}, ${shade + 1}, ${shade - 4})`;
      ctx.fillRect(0, y, s, 6);
    }
    for (let i = 0; i < 3200; i++) {
      const px = Math.abs((Math.sin(i * 91.7) * 9182.3) % 1) * s;
      const py = Math.abs((Math.sin(i * 47.3) * 4123.7) % 1) * s;
      ctx.fillStyle = i % 2 === 0 ? 'rgba(35,34,32,0.28)' : 'rgba(165,160,150,0.22)';
      ctx.fillRect(px, py, 4 + (i % 12), 2 + (i % 5));
    }
    // Subtle moss streaks
    for (let m = 0; m < 18; m++) {
      const mx = (m * 73) % s;
      const my = (m * 139) % s;
      const g = ctx.createRadialGradient(mx, my, 4, mx, my, 36);
      g.addColorStop(0, 'rgba(58, 92, 46, 0.35)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(mx - 36, my - 36, 72, 72);
    }
  }, 8, 2);

  // 3. Hanoi Red-Terracotta Brick Promenade & Sidewalk
  const brickColor = makeCanvasTex(256, (ctx, s) => {
    ctx.fillStyle = '#8b4a3a';
    ctx.fillRect(0, 0, s, s);
    const rows = 8;
    const cols = 4;
    const rh = s / rows;
    const cw = s / cols;
    for (let r = 0; r < rows; r++) {
      const off = (r % 2) * (cw * 0.5);
      for (let c = -1; c <= cols; c++) {
        const v = ((r * 7 + c * 13) % 5) * 6;
        ctx.fillStyle = `rgb(${156 + v}, ${82 + Math.floor(v * 0.6)}, ${64 + Math.floor(v * 0.5)})`;
        ctx.fillRect(c * cw + off + 2, r * rh + 2, cw - 4, rh - 4);
      }
    }
  }, 42, 42);

  // 4. Granitic Sand Beach (Nha Trang)
  const sandColor = makeCanvasTex(512, (ctx, s) => {
    ctx.fillStyle = '#e6cb9c';
    ctx.fillRect(0, 0, s, s);
    for (let i = 0; i < 6000; i++) {
      const px = Math.abs((Math.sin(i * 33.1) * 7312.9) % 1) * s;
      const py = Math.abs((Math.sin(i * 61.9) * 5129.1) % 1) * s;
      ctx.fillStyle = i % 2 === 0 ? 'rgba(255,248,230,0.35)' : 'rgba(186,152,102,0.28)';
      ctx.fillRect(px, py, 2, 2);
    }
  }, 16, 48);

  // 5. Colonial French Building Facade (Yellow Ochre Plaster + Green Shuttered Windows + Cornices)
  const colonialFacade = makeCanvasTex(512, (ctx, s) => {
    ctx.fillStyle = '#efd89d';
    ctx.fillRect(0, 0, s, s);
    // Subtle plaster variation
    for (let i = 0; i < 900; i++) {
      const px = (i * 53) % s;
      const py = (i * 89) % s;
      ctx.fillStyle = i % 2 === 0 ? 'rgba(255,250,235,0.12)' : 'rgba(170,140,80,0.1)';
      ctx.fillRect(px, py, 14, 14);
    }
    // Horizontal cream string courses
    ctx.fillStyle = '#faf3dc';
    ctx.fillRect(0, 0, s, 14);
    ctx.fillRect(0, 175, s, 12);
    ctx.fillRect(0, 345, s, 14);
    // 4 columns x 2 upper stories of French green-shuttered windows
    for (let col = 0; col < 4; col++) {
      const cx = 64 + col * 128;
      for (const wy of [46, 214]) {
        // Green wooden shutters
        ctx.fillStyle = '#255c3a';
        ctx.fillRect(cx - 38, wy, 16, 94);
        ctx.fillRect(cx + 22, wy, 16, 94);
        // Dark reflective window glass + white mullions
        ctx.fillStyle = '#1e3547';
        ctx.fillRect(cx - 22, wy, 44, 94);
        ctx.strokeStyle = '#f8fafc';
        ctx.lineWidth = 3;
        ctx.strokeRect(cx - 22, wy, 44, 94);
        ctx.beginPath();
        ctx.moveTo(cx, wy); ctx.lineTo(cx, wy + 94);
        ctx.moveTo(cx - 22, wy + 47); ctx.lineTo(cx + 22, wy + 47);
        ctx.stroke();
      }
      // Ground floor arched arcade / shop door
      ctx.fillStyle = '#3b2416';
      ctx.fillRect(cx - 30, 382, 60, 130);
      ctx.fillStyle = '#243b4e';
      ctx.fillRect(cx - 22, 392, 44, 65);
    }
  }, 1, 1);

  // 6. Chợ Đà Lạt / Modern Market Multi-Tier Facade
  const marketFacade = makeCanvasTex(512, (ctx, s) => {
    ctx.fillStyle = '#f6ecd8';
    ctx.fillRect(0, 0, s, s);
    ctx.fillStyle = '#e7d7b9';
    ctx.fillRect(0, 0, s, 20);
    ctx.fillRect(0, 170, s, 14);
    ctx.fillRect(0, 330, s, 14);
    for (let col = 0; col < 6; col++) {
      const cx = 42 + col * 85;
      for (const wy of [45, 205]) {
        ctx.fillStyle = '#28455c';
        ctx.fillRect(cx - 24, wy, 48, 92);
        ctx.strokeStyle = '#f8fafc';
        ctx.lineWidth = 3;
        ctx.strokeRect(cx - 24, wy, 48, 92);
      }
      // Ground red-white striped market awning + dark entrance
      ctx.fillStyle = '#263442';
      ctx.fillRect(cx - 28, 375, 56, 137);
      ctx.fillStyle = col % 2 === 0 ? '#dc2626' : '#ea580c';
      ctx.fillRect(cx - 34, 344, 68, 32);
    }
  }, 2, 1);

  return { grassColor, rockColor, brickColor, sandColor, colonialFacade, marketFacade };
}

// Animated Reflective Ocean & River Shader (Multi-octave FBM ripples, lacy breaking surf, sunset/night dark bay + fog)
export function createWaterShaderMaterial(opts = {}) {
  const shallow = new THREE.Color(opts.shallow || 0x1f8f96);
  const deep = new THREE.Color(opts.deep || 0x0b4568);
  const skyTint = new THREE.Color(opts.skyTint || 0xb7dcf2);
  return new THREE.ShaderMaterial({
    uniforms: {
      ...troiUniforms,
      uTime: { value: 0 },
      uSunDir: { value: opts.sunDir || new THREE.Vector3(0.85, 0.35, 0.3) },
      uSunCol: { value: new THREE.Color(opts.sunCol || 0xfff6e0) },
      uShallow: { value: shallow },
      uDeep: { value: deep },
      uSkyTint: { value: skyTint },
      uFogCol: { value: new THREE.Color(opts.fogCol || 0xb9cfe3) },
      uFogDensity: { value: opts.fogDensity !== undefined ? opts.fogDensity : 0.00024 },
      uNight: { value: 0.0 },
      uShoreX: { value: opts.shoreX !== undefined ? opts.shoreX : -99999 },
      uCoastalNT: { value: opts.coastalNT ? 1.0 : 0.0 },
      uWaveAmp: { value: opts.waveAmp !== undefined ? opts.waveAmp : 0.08 },
      uDenBien: { value: Array.from({ length: 14 }, () => new THREE.Vector4(0, 1, 0, 0)) }, // đèn thuyền: x, cao, z, độ mạnh (âm: vàng ấm)
    },
    vertexShader: `
      uniform float uTime;
      uniform float uWaveAmp;
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        // Sóng biển đa hướng biên độ nhỏ để không gây sọc zebra khi nhìn từ flycam
        float w1 = sin(wp.x * 0.045 + wp.z * 0.018 - uTime * 1.15);
        float w2 = cos(wp.z * 0.038 - wp.x * 0.025 + uTime * 0.92);
        wp.y += (w1 * 0.6 + w2 * 0.4) * uWaveAmp;
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      ${TROI_GLSL}
      uniform vec3 uSunDir;
      uniform vec3 uSunCol;
      uniform vec3 uShallow;
      uniform vec3 uDeep;
      uniform vec3 uSkyTint;
      uniform vec3 uFogCol;
      uniform float uFogDensity;
      uniform float uNight;
      uniform float uTime;
      uniform float uShoreX;
      uniform float uCoastalNT;
      varying vec3 vWorldPos;
      uniform vec4 uDenBien[14];

      // Vệt đèn trên mặt nước: muốn thấy ánh đèn L tại điểm P thì mặt sóng phải nghiêng đúng (sx, sy); sóng nhỏ nghiêng ngẫu nhiên
      // quanh 0 nên độ sáng = xác suất gặp độ nghiêng đó (mô hình Cox–Munk). Vệt tự kéo dài về phía mắt nhìn như thật.
      float vetDen(vec2 P, vec3 L, vec2 b, float tc, vec2 n) {
        vec2 a = L.xz - P; float da = max(length(a), 1.0); a /= da;
        if (dot(a, b) < 0.0) return 0.0;
        float tl = L.y / da, sx = (a.x * b.y - a.y * b.x) / (tl + tc) + n.x, sy = (tl - tc) * 0.5 + n.y;
        return exp(-sx * sx * 120.0 - sy * sy * 80.0);
      }
      float bienBo(float z) { float c = clamp(z, -2100.0, 1800.0); return 66.0 + c * 0.138 + max(0.0, c - 220.0) * 0.145 + max(0.0, -450.0 - c) * 0.04; }
      vec3 matDem(vec2 P, vec3 V, float dist, vec3 N, float shore);

      float wHash(vec2 p) {
        vec3 p3 = fract(vec3(p.xyx) * 0.1031);
        p3 += dot(p3, p3.yzx + 33.33);
        return fract((p3.x + p3.y) * p3.z);
      }
      float wNoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(wHash(i), wHash(i + vec2(1.0, 0.0)), u.x),
          mix(wHash(i + vec2(0.0, 1.0)), wHash(i + vec2(1.0, 1.0)), u.x),
          u.y
        );
      }
      // FBM 3 tầng xoay góc khác nhau → hoàn toàn KHÔNG còn sọc song song / Moiré!
      float wFbm(vec2 p, float t) {
        mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
        float v = 0.0;
        float a = 0.52;
        vec2 q = p + vec2(-t * 0.28, t * 0.14);
        v += a * wNoise(q);
        q = rot * (p * 1.95) + vec2(t * 0.34, -t * 0.22);
        a *= 0.52;
        v += a * wNoise(q);
        q = rot * (q * 1.85) + vec2(-t * 0.45, t * 0.31);
        a *= 0.48;
        v += a * wNoise(q);
        return v;
      }

      vec3 matDem(vec2 P, vec3 V, float dist, vec3 N, float shore) {
        vec3 R = reflect(-V, N); R.y = abs(R.y);
        float F = 0.02 + 0.98 * pow(1.0 - clamp(dot(V, N), 0.0, 1.0), 5.0), phoTay = smoothstep(0.35, -0.75, R.x);
        vec3 troi = mix(mix(vec3(0.0105, 0.0125, 0.0190), vec3(0.030, 0.025, 0.022), phoTay * uCoastalNT), vec3(0.0032, 0.0050, 0.0100), sqrt(clamp(R.y, 0.0, 1.0)));
        vec3 c = mix(vec3(0.0012, 0.0034, 0.0052) + vec3(0.010, 0.016, 0.015) * exp(-shore * 0.09), troi, F);
        vec2 b = -V.xz; float lb = max(length(b), 1e-3), tc = V.y / lb; b /= lb;
        vec2 n = vec2(dot(N.xz, vec2(-b.y, b.x)), dot(N.xz, b)) * 1.15;
        vec3 den = vec3(0.0);
        if (uCoastalNT > 0.5) {
          if (P.x > bienBo(P.y) - 12.0 && b.x < -0.02) { // nhìn về phố: hàng đèn Trần Phú và khách sạn
            float z = P.y; for (int k = 0; k < 2; k++) z = P.y + b.y / b.x * (bienBo(z) - 92.0 - P.x);
            if (z > -2300.0 && z < 1900.0) {
              float i0 = floor(z / 36.0 + 0.5);
              for (float k = -1.0; k < 1.5; k++) { float zl = (i0 + k) * 36.0; den += vetDen(P, vec3(bienBo(zl) - 92.0, 9.0, zl), b, tc, n) * vec3(1.0, 0.60, 0.26) * 0.80; }
              float j0 = floor(z / 70.0 + 0.5);
              for (float k = -1.0; k < 1.5; k++) { float j = j0 + k, h = wHash(vec2(j, 3.7)), zl = j * 70.0 + 30.0 * h; vec3 m = h < 0.4 ? vec3(1.0, 0.74, 0.42) : h < 0.6 ? vec3(0.35, 0.62, 1.0) : h < 0.72 ? vec3(1.0, 0.26, 0.34) : h < 0.84 ? vec3(0.30, 1.0, 0.72) : vec3(0.85, 0.90, 1.0); float cao = 14.0 + 46.0 * wHash(vec2(j, 9.1)); den += (vetDen(P, vec3(bienBo(zl) - 128.0, cao, zl), b, tc, n) + 0.6 * vetDen(P, vec3(bienBo(zl) - 128.0, cao * 0.5, zl), b, tc, n)) * m * 0.55; }
            }
          }
          for (int i = 0; i < 14; i++) { vec4 L = uDenBien[i]; if (L.w != 0.0) den += vetDen(P, L.xyz, b, tc, n) * abs(L.w) * (L.w < 0.0 ? vec3(1.0, 0.62, 0.28) : vec3(0.80, 1.0, 0.92)); }
        }
        if (uCoastalNT < 0.5 || P.x < bienBo(P.y) - 12.0) { // sông, hồ: đèn hai bờ theo hướng nhìn
          float az = atan(R.z, R.x) * 44.0, i = floor(az), h = wHash(vec2(i, 5.0));
          den += step(0.4, h) * pow(max(0.0, 1.0 - abs(fract(az) - 0.5) * 3.0), 2.0) * exp(-R.y * (10.0 + 14.0 * h)) * mix(vec3(1.0, 0.58, 0.25), vec3(0.75, 0.85, 1.0), step(0.86, h)) * 0.5;
        }
        return c + den * (0.10 + 0.90 * F);
      }

      void main() {
        vec3 camVec = cameraPosition - vWorldPos;
        float dist = length(camVec);
        vec3 viewDir = camVec / max(dist, 0.001);

        // Giảm cường độ gợn sóng mịn theo khoảng cách để không bị aliasing / Moiré ở chân trời
        float rippleFade = 1.0 - smoothstep(140.0, 1600.0, dist);
        vec2 wp = vWorldPos.xz;
        float eps = 0.42;
        float h0 = wFbm(wp * 0.14, uTime);
        float hx = wFbm((wp + vec2(eps, 0.0)) * 0.14, uTime);
        float hz = wFbm((wp + vec2(0.0, eps)) * 0.14, uTime);
        float detailX = (wNoise(wp * 0.55 + vec2(-uTime * 0.6, uTime * 0.35)) - 0.5) * 0.10;
        float detailZ = (wNoise(wp * 0.51 + vec2(uTime * 0.42, -uTime * 0.53)) - 0.5) * 0.10;
        float nScale = mix(0.09, 0.34, rippleFade);
        vec3 N = normalize(vec3((h0 - hx) * nScale + detailX * rippleFade, 1.0, (h0 - hz) * nScale + detailZ * rippleFade));

        // Khoảng cách từ bờ cát Nha Trang (cong nhẹ theo cung vịnh Trần Phú!)
        float shoreDist = 180.0;
        if (uCoastalNT > 0.5) {
          // Đường cong bờ cát thực tế dọc Trần Phú có độ uốn lượn tự nhiên (khớp với city_nt.js _wetSand!)
          float zc = clamp(vWorldPos.z, -2100.0, 1800.0);
          float waveCoast = sin(zc * 0.022) * 3.8 + cos(zc * 0.058) * 1.9;
          float coastX = 66.0 + zc * 0.138 + max(0.0, zc - 220.0) * 0.145 + max(0.0, -450.0 - zc) * 0.04 + waveCoast;
          if (vWorldPos.z > -2050.0 && vWorldPos.z < 1850.0 && vWorldPos.x > coastX - 25.0) {
            shoreDist = max(0.0, vWorldPos.x - coastX);
          }
        } else if (uShoreX > -90000.0) {
          shoreDist = max(0.0, vWorldPos.x - uShoreX);
        }

        // Chuyển màu nước ngọc bích ven bờ → xanh lam sâu ngoài khơi; tán xạ ngọc & caustics nước nông ban ngày!
        float depthT = smoothstep(0.0, 115.0, shoreDist);
        vec3 dayShallow = uShallow * (0.90 + 0.18 * h0);
        vec3 dayDeep = uDeep * (0.88 + 0.22 * h0);
        vec3 waterDay = mix(dayShallow, dayDeep, depthT);
        // Tán xạ ngọc bích dưới sóng (subsurface scattering) ở vùng nước nông
        float sss = pow(max(0.0, h0 - 0.42), 2.0) * (1.0 - uNight) * (1.0 - depthT * 0.65);
        waterDay += vec3(0.08, 0.68, 0.66) * sss * 0.45;
        // Hoa văn ánh nắng khúc xạ đáy cát (caustics) vùng bờ nông (< 42 m)
        if (shoreDist < 42.0 && uNight < 0.95) {
          float cWarp = h0 * 2.4;
          float c1 = sin(wp.x * 0.88 + cWarp - uTime * 1.35) * cos(wp.y * 0.82 - cWarp + uTime * 1.05);
          float c2 = sin(wp.x * 1.42 - wp.y * 0.98 + cWarp + uTime * 1.65);
          float caust = pow(clamp(0.5 + 0.5 * (c1 * 0.58 + c2 * 0.42), 0.0, 1.0), 3.0);
          float caustMask = smoothstep(38.0, 2.0, shoreDist) * (1.0 - uNight) * rippleFade;
          waterDay += vec3(0.30, 0.90, 0.86) * caust * caustMask * 0.34;
        }
        vec3 waterNight = mix(vec3(0.025, 0.065, 0.115), vec3(0.012, 0.032, 0.068), depthT);
        vec3 baseCol = mix(waterDay, waterNight, uNight);

        // Phản chiếu bầu trời Fresnel mềm tự nhiên
        float fresnel = pow(1.0 - max(dot(viewDir, N), 0.0), 4.2);
        // Mặt nước soi đúng bầu trời đang có (bau_troi.js); càng nhìn xiên càng giống gương. Trời âm u thì ngả về màu mây.
        vec3 R = reflect(-viewDir, N); R.y = abs(R.y) + 0.01;
        vec3 skyRefl = mix(troiMau(normalize(R), 0.0), uSkyTint * 0.92, max(uTroi[0].w, uNight));
        float sang = clamp((uTroi[1].g + uTroi[2].g) * 0.55 + max(uSunDir.y, 0.0) * 0.55, 0.12, 1.0); // nắng thấp thì lòng nước tối dần
        float F = 0.02 + 0.98 * pow(1.0 - clamp(dot(viewDir, N), 0.0, 1.0), 5.0);
        vec3 col = mix(baseCol * mix(sang, 1.0, uNight), skyRefl, clamp(F * 0.92, 0.0, 1.0));
        // Vệt nắng trên sóng: xác suất mặt sóng nghiêng đúng góc để hắt mặt trời vào mắt (sóng nhỏ nghiêng ngẫu nhiên quanh N)
        vec3 L = normalize(uSunDir), H = normalize(L + viewDir), Hs = H - N * dot(H, N);
        float c2 = max(dot(H, N), 0.05); float ts = dot(Hs, Hs) / (c2 * c2), Fs = 0.02 + 0.98 * pow(1.0 - max(dot(viewDir, H), 0.0), 5.0);
        float lap = wNoise(wp * 2.3 + uTime * vec2(0.9, -0.7)) * wNoise(wp * 5.1 - uTime * vec2(1.1, 0.6)); // lấp lánh từng đốm khi ở gần
        vec3 glint = uSunCol * step(0.0, L.y) * Fs * (exp(-ts * 70.0) * 9.0 * mix(1.0, lap * 3.6, rippleFade) + exp(-ts * 14.0) * 0.9) * (1.0 - uNight);
        // Phản chiếu đường chân trời khách sạn ven biển (chuyển mượt KHÔNG dùng floor gây sọc ngang!)
        float cityMask = uNight * smoothstep(340.0, 28.0, shoreDist) * step(uNight, 0.5);
        if (cityMask > 0.005) {
          float waveRibbon = (abs(N.x) * 3.0 + 0.52) * (0.38 + 0.62 * wNoise(wp * vec2(0.055, 0.22) + vec2(0.0, uTime * 0.32)));
          float bandHue = wNoise(vec2(wp.x * 0.006, wp.y * 0.011) + vec2(4.2, 1.7));
          vec3 cityCol = mix(vec3(1.0, 0.66, 0.28), vec3(0.22, 0.68, 1.0), smoothstep(0.48, 0.80, bandHue) * 0.68);
          float shimmer = 0.55 + 0.45 * wNoise(vec2(wp.x * 0.16, wp.y * 0.03) + vec2(-uTime * 0.22, 0.0));
          col += cityCol * cityMask * waveRibbon * shimmer * (0.35 + 0.65 * fresnel) * 0.38;
        }
        col += glint;
        if (uNight > 0.5) col = matDem(wp, viewDir, dist, N, shoreDist);

        // 2-3 lớp bọt sóng trắng ren hữu cơ mảnh, trong rõ đáy nước ngọc ven bờ cát Nha Trang
        if (shoreDist < 34.0) {
          float warp = wFbm(wp * 0.10 + vec2(0.0, uTime * 0.12), uTime) * 6.5;
          float s = shoreDist + warp;
          float wavePhase1 = sin(s * 0.58 - uTime * 2.1);
          float wavePhase2 = sin(s * 0.38 - uTime * 1.45 + 1.9);
          float lace1 = wNoise(wp * 0.48 + vec2(-uTime * 0.36, 0.0));
          float lace2 = wNoise(wp * 1.35 + vec2(-uTime * 0.55, uTime * 0.2));
          float lace = pow(clamp(mix(lace1, lace1 * 0.55 + lace2 * 0.45, rippleFade), 0.0, 1.0), 1.35);
          float surf1 = smoothstep(0.70, 0.96, wavePhase1) * smoothstep(26.0, 3.0, shoreDist);
          float surf2 = smoothstep(0.74, 0.97, wavePhase2) * smoothstep(32.0, 9.0, shoreDist);
          float wash = smoothstep(4.8, 0.0, shoreDist) * (0.35 + 0.65 * lace);
          float foam = clamp((surf1 * 0.68 + surf2 * 0.46) * (0.30 + 0.85 * lace) + wash * 0.78, 0.0, 0.88);
          vec3 foamCol = mix(mix(vec3(0.95, 0.98, 1.0), uSunCol * 0.8 + 0.12, 0.6) * mix(0.55, 1.0, sang), vec3(0.055, 0.058, 0.060), smoothstep(0.3, 0.9, uNight));
          col = mix(col, foamCol, foam);
        }

        // Hòa sương mù chân trời khớp hoàn toàn với scene.fog (FogExp2)
        float fogFactor = 1.0 - exp(-uFogDensity * uFogDensity * dist * dist);
        col = mix(col, uFogCol, clamp(fogFactor, 0.0, 1.0));

        gl_FragColor = vec4(col, 0.96);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
    transparent: true,
  });
}
