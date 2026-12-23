import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

// MÂY TÍCH 3D (chế độ Siêu thực). Mây ở rất xa nên không cần raymarch theo màn hình: raymarch vào một ẢNH VÒM TRỜI
// (ngang = phương vị 360°, dọc = góc ngẩng, dồn điểm ảnh về chân trời), mỗi khung chỉ vẽ 1/16 (một dải dọc).
// 3 ảnh xoay vòng: hiển thị trộn "ảnh trước → ảnh mới nhất" trong lúc dựng ảnh kế tiếp, nên mây trôi và đổi
// giờ/thời tiết hoà dần, không giật, không đường nối, không bóng ma do dời điểm ảnh.

const W = 1536, H = 576, STRIPS = 16;
const BASE = 950, THICK = 1000; // m: đáy và độ dày lớp mây
const EARTH = 80000; // bán kính cong "giả": mây xa hạ dần xuống chân trời
const WIND = new THREE.Vector2(7.0, 2.6); // m/s

const QUAD_VERT = /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

// ---------------- Nhiễu (sinh 1 lần trên GPU, lặp khít) ----------------
const NOISE_COMMON = /* glsl */ `
  precision highp float;
  varying vec2 vUv;
  vec3 hash3(vec3 p) {
    uvec3 q = uvec3(ivec3(p) + 1024) * uvec3(1597334673u, 3812015801u, 2798796415u);
    q = (q.x ^ q.y ^ q.z) * uvec3(1597334673u, 3812015801u, 2798796415u);
    return vec3(q) / 4294967295.0;
  }
  // Worley đảo ngược (1 = tâm ô), lặp theo chu kỳ f
  float worley(vec3 p, float f) {
    p *= f;
    vec3 i = floor(p), fr = fract(p);
    float m = 1.0;
    for (int z = -1; z <= 1; z++) for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
      vec3 o = vec3(x, y, z);
      vec3 d = o + hash3(mod(i + o, f)) - fr;
      m = min(m, dot(d, d));
    }
    return 1.0 - sqrt(m);
  }
  float grad(vec3 i, vec3 f, vec3 o, float per) {
    return dot(normalize(hash3(mod(i + o, per) + 37.0) * 2.0 - 1.0), f - o);
  }
  float perlin(vec3 p, float per) {
    p *= per;
    vec3 i = floor(p), f = fract(p), u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
    return mix(mix(mix(grad(i, f, vec3(0, 0, 0), per), grad(i, f, vec3(1, 0, 0), per), u.x),
                   mix(grad(i, f, vec3(0, 1, 0), per), grad(i, f, vec3(1, 1, 0), per), u.x), u.y),
               mix(mix(grad(i, f, vec3(0, 0, 1), per), grad(i, f, vec3(1, 0, 1), per), u.x),
                   mix(grad(i, f, vec3(0, 1, 1), per), grad(i, f, vec3(1, 1, 1), per), u.x), u.y), u.z);
  }
  float remap(float v, float a, float b) { return clamp((v - a) / (b - a), 0.0, 1.0); }
`;
// r: Perlin–Worley (khối chính); g: Worley fbm (gặm mép)
const NOISE3D_FRAG = NOISE_COMMON + /* glsl */ `
  uniform float uZ;
  void main() {
    vec3 p = vec3(vUv, uZ);
    float pn = perlin(p, 4.0) + 0.5 * perlin(p, 8.0) + 0.25 * perlin(p, 16.0);
    pn = clamp(0.5 + pn * 0.75, 0.0, 1.0);
    float w4 = worley(p, 4.0), w8 = worley(p, 8.0), w16 = worley(p, 16.0);
    float wf = w4 * 0.625 + w8 * 0.25 + w16 * 0.125;
    float pw = remap(pn, 0.0, 1.0) * (1.0 - wf) + wf; // phồng Perlin theo các múi Worley
    float detail = worley(p, 6.0) * 0.55 + worley(p, 12.0) * 0.3 + worley(p, 24.0) * 0.15;
    gl_FragColor = vec4(pw, detail, 0.0, 1.0);
  }
`;
// Bản đồ thời tiết 2D: r = chỗ nào có đám mây (đám rời), g = đám cao hay thấp
const WEATHER_FRAG = NOISE_COMMON + /* glsl */ `
  void main() {
    vec3 p = vec3(vUv, 0.37);
    vec3 warp = vec3(perlin(p + 0.21, 12.0), perlin(p + 0.63, 12.0), 0.0) * 0.06;
    float cell = worley(vec3(vUv, 0.0) + warp, 9.0) * 0.65 + worley(vec3(vUv, 0.5) + warp * 1.7, 19.0) * 0.35;
    float wide = 0.5 + perlin(p, 5.0) * 0.9;
    float cover = clamp(cell * 0.78 + wide * 0.42 - 0.12, 0.0, 1.0);
    float tall = clamp(0.5 + perlin(p + 0.4, 7.0) * 1.3, 0.0, 1.0);
    gl_FragColor = vec4(cover, tall, 0.0, 1.0);
  }
`;

// ---------------- Raymarch vào ảnh vòm ----------------
const MARCH_FRAG = /* glsl */ `
  precision highp float;
  precision highp sampler3D;
  varying vec2 vUv;
  uniform sampler3D tNoise;
  uniform sampler2D tWeather;
  uniform vec2 uOrigin;   // m: vị trí xe + trôi theo gió
  uniform vec3 uSunDir, uLit, uShade, uSunColor, uFogColor, uOverHor, uOverZen;
  uniform float uCover, uOver, uSunMul, uOpacity;

  const float BASE = ${BASE.toFixed(1)}, THICK = ${THICK.toFixed(1)}, EARTH = ${EARTH.toFixed(1)};
  const float PI = 3.14159265;

  float remap01(float v, float a, float b) { return clamp((v - a) / (b - a), 0.0, 1.0); }

  float altitude(vec3 p) { return p.y + dot(p.xz, p.xz) / (2.0 * EARTH); }

  // Mật độ tại p (toạ độ quanh người nhìn). fine = có gặm mép chi tiết hay không.
  float density(vec3 p, bool fine) {
    float h = (altitude(p) - BASE) / THICK;
    if (h <= 0.0 || h >= 1.0) return 0.0;
    vec2 xz = p.xz + uOrigin;
    // bẻ cong chân mây để không thành đốm bầu dục
    vec2 warp = textureLod(tNoise, vec3(xz / 1900.0, 0.43).xzy, 0.0).rg - vec2(0.62, 0.4);
    vec4 w = textureLod(tWeather, (xz + warp * 650.0) / 11000.0, 0.0);
    float c = remap01(w.r, 1.0 - uCover, 1.0 - uCover + 0.34);
    if (c <= 0.0) return 0.0;
    float top = mix(0.28, 1.0, smoothstep(0.0, 0.85, c) * (0.35 + 0.65 * w.g));
    // đáy phẳng, đỉnh tròn dần
    float prof = smoothstep(0.0, 0.06, h) * (1.0 - smoothstep(top * 0.35, top, h));
    if (prof <= 0.0) return 0.0;
    vec3 q = vec3(xz.x, p.y, xz.y);
    float n = textureLod(tNoise, q / 2300.0, 0.0).r;
    // đáy giữ phẳng (nhiễu ít tác động), càng lên cao càng lồi lõm thành ụ
    float bump = (n - 0.64) * mix(0.5, 2.3, smoothstep(0.02, 0.3, h));
    float d = remap01(c * prof * 0.85 + bump * smoothstep(0.0, 0.3, prof), 0.14, 0.52);
    if (d <= 0.0) return 0.0;
    if (fine) {
      float e = textureLod(tNoise, q / 800.0 + vec3(0.31, 0.0, 0.17), 0.0).g;
      float e2 = textureLod(tNoise, q / 310.0, 0.0).g;
      float er = remap01(1.0 - (e * 0.7 + e2 * 0.3), 0.2, 0.85); // gặm vào mép, đỉnh sần kiểu súp lơ
      d = remap01(d, er * mix(0.48, 0.82, h), 1.0);
    }
    return d * mix(0.55, 1.0, smoothstep(0.02, 0.3, h));
  }

  float hg(float mu, float g) { float g2 = g * g; return (1.0 - g2) / pow(1.0 + g2 - 2.0 * g * mu, 1.5); }

  // khoảng cách tới mặt cầu ở độ cao h
  float shell(float mu, float h) { return -EARTH * mu + sqrt(EARTH * EARTH * mu * mu + 2.0 * EARTH * h + h * h); }

  void main() {
    float az = (vUv.x - 0.5) * 2.0 * PI, el = vUv.y * vUv.y * 0.5 * PI;
    vec3 rd = vec3(cos(el) * cos(az), sin(el), cos(el) * sin(az));
    float over = smoothstep(0.0, 0.97, uOver);
    vec3 col = vec3(0.0);
    float alpha = 0.0;

    if (over < 0.999) {
      vec3 sun = uSunDir;
      if (sun.y < 0.0) sun = normalize(vec3(sun.x, 0.75, sun.z)); // đêm: ánh trăng từ trên cao
      float mu = dot(rd, sun);
      // pha Henyey–Greenstein 2 thuỳ (thuỳ trước mạnh = viền bạc khi ngược nắng)
      float phase = mix(hg(mu, 0.62), hg(mu, -0.25), 0.45);
      float silver = pow(max(mu, 0.0), 14.0);

      float t0 = shell(rd.y, BASE), t1 = shell(rd.y, BASE + THICK);
      t1 = min(t1, t0 + 7000.0);
      float steps = floor(mix(48.0, 34.0, rd.y));
      float dt = (t1 - t0) / steps;
      // lệch điểm bắt đầu theo nhiễu cố định để không thành vân tầng
      float ign = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
      float t = t0 + dt * (0.38 + 0.26 * ign);
      float T = 1.0, distSum = 0.0, wSum = 0.0;
      vec3 L = vec3(0.0);
      for (int i = 0; i < 48; i++) {
        if (float(i) >= steps || T < 0.02) break;
        vec3 p = rd * t;
        float d = density(p, true);
        if (d > 0.002) {
          // đi 6 bước về phía mặt trời để tính tự che
          float tau = 0.0, s = 0.0, ls = 28.0;
          for (int j = 0; j < 6; j++) {
            tau += density(p + sun * (s + ls * 0.5), j < 2) * ls;
            s += ls; ls *= 1.55;
          }
          tau *= 0.022;
          float beer = max(exp(-tau), 0.55 * exp(-tau * 0.22)); // Beer + tán xạ nhiều lần
          float powder = mix(1.0, 1.0 - exp(-d * 5.0), 0.5 * (1.0 - max(mu, 0.0))); // mép mỏng hơi sẫm
          float h = clamp((altitude(p) - BASE) / THICK, 0.0, 1.0);
          vec3 direct = uLit * beer * powder * (0.95 + 0.40 * phase) * uSunMul
                      + uSunColor * silver * exp(-tau * 0.6) * 0.9 * uSunMul;
          // ánh trời bớt ám xanh, đáy xám hơn đỉnh
          vec3 amb = mix(uShade, vec3(dot(uShade, vec3(0.3333))), 0.45) * mix(0.62, 1.2, smoothstep(0.0, 0.7, h)); // đáy xám hơn đỉnh
          float a = 1.0 - exp(-d * 0.032 * dt);
          L += T * a * (direct + amb);
          distSum += T * a * t; wSum += T * a;
          T *= 1.0 - a;
        }
        t += dt;
      }
      alpha = clamp((1.0 - T) / 0.98, 0.0, 1.0);
      if (wSum > 0.0) {
        vec3 c = L / wSum;
        // phối cảnh khí quyển: mây xa hoà vào màu sương chân trời rồi mờ đi
        float dist = distSum / wSum;
        float haze = 1.0 - exp(-max(dist - 1500.0, 0.0) / 9000.0);
        c = mix(c, uFogColor, haze * 0.85);
        alpha *= uOpacity * (1.0 - 0.35 * haze) * smoothstep(0.0, 0.055, rd.y);
        col = c * alpha;
      }
    }

    // Trời âm u: trần mây xám phủ kín (che hẳn đĩa mặt trời), gợn theo cùng nhiễu 3D
    if (over > 0.0) {
      float tb = shell(max(rd.y, 0.0), BASE);
      vec2 q = rd.xz * min(tb, 9000.0) + uOrigin;
      float m = textureLod(tNoise, vec3(q / 5200.0, 0.2).xzy, 0.0).r * 0.7
              + textureLod(tNoise, vec3(q / 1900.0, 0.7).xzy, 0.0).r * 0.3;
      vec3 deck = uOverZen * (0.74 + 0.52 * smoothstep(0.35, 0.95, m));
      deck = mix(uOverHor, deck, smoothstep(0.01, 0.26, rd.y));
      col = mix(col, deck, over);
      alpha = mix(alpha, 1.0, over);
    }
    gl_FragColor = vec4(col, alpha);
  }
`;

// ---------------- Vòm hiển thị ----------------
const DOME_VERT = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = position;
    vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    p.z = p.w * 0.99999;
    gl_Position = p;
  }
`;
const DOME_FRAG = /* glsl */ `
  uniform sampler2D tPrev, tNext;
  uniform float uMix, uOver, uFlash;
  uniform vec3 uOverHor;
  varying vec3 vDir;
  // lọc 4 điểm lệch nửa điểm ảnh: xoá hạt lấm tấm do lệch điểm bắt đầu khi raymarch
  vec4 soft(sampler2D t, vec2 uv) {
    const vec2 o = vec2(${(0.6 / W).toFixed(6)}, ${(0.6 / H).toFixed(6)});
    return 0.25 * (textureLod(t, uv + o, 0.0) + textureLod(t, uv - o, 0.0)
                 + textureLod(t, uv + vec2(o.x, -o.y), 0.0) + textureLod(t, uv + vec2(-o.x, o.y), 0.0));
  }
  void main() {
    vec3 d = normalize(vDir);
    vec4 c;
    if (d.y > 0.0) {
      vec2 uv = vec2(atan(d.z, d.x) / 6.2831853 + 0.5, sqrt(asin(min(d.y, 1.0)) / 1.5707963));
      c = mix(soft(tPrev, uv), soft(tNext, uv), uMix);
    } else {
      float over = smoothstep(0.0, 0.97, uOver);
      if (over <= 0.0) discard;
      c = vec4(uOverHor * over, over);
    }
    c.rgb += vec3(0.55, 0.62, 0.85) * uFlash * 0.45 * smoothstep(0.0, 0.3, d.y) * c.a;
    if (c.a <= 0.001) discard;
    gl_FragColor = c;
  }
`;

export class VolumetricClouds {
  constructor(renderer, scene) {
    this.renderer = renderer;
    this.scene = scene;
    this.time = 0;
    this.strip = 0;
    this.ready = false;
    this._makeNoise();

    const opts = { type: THREE.HalfFloatType, depthBuffer: false, wrapS: THREE.RepeatWrapping };
    this.targets = [0, 1, 2].map(() => new THREE.WebGLRenderTarget(W, H, opts));
    this.prev = this.next = null; // chưa có ảnh nào
    this.build = this.targets[0];

    this.marchMat = new THREE.ShaderMaterial({
      uniforms: {
        tNoise: { value: this.noiseRT.texture }, tWeather: { value: this.weatherRT.texture },
        uOrigin: { value: new THREE.Vector2() }, uSunDir: { value: new THREE.Vector3(0, 1, 0) },
        uLit: { value: new THREE.Color() }, uShade: { value: new THREE.Color() }, uSunColor: { value: new THREE.Color() },
        uFogColor: { value: new THREE.Color() }, uOverHor: { value: new THREE.Color() }, uOverZen: { value: new THREE.Color() },
        uCover: { value: 0.35 }, uOver: { value: 0 }, uSunMul: { value: 1 }, uOpacity: { value: 1 },
      },
      vertexShader: QUAD_VERT,
      fragmentShader: MARCH_FRAG,
      depthTest: false, depthWrite: false, toneMapped: false, blending: THREE.NoBlending,
    });
    this.quad = new FullScreenQuad(this.marchMat);

    this.domeMat = new THREE.ShaderMaterial({
      uniforms: {
        tPrev: { value: null }, tNext: { value: null }, uMix: { value: 0 },
        uOver: { value: 0 }, uFlash: { value: 0 }, uOverHor: { value: new THREE.Color() },
      },
      vertexShader: DOME_VERT,
      fragmentShader: DOME_FRAG,
      transparent: true, premultipliedAlpha: true, depthWrite: false, side: THREE.BackSide, fog: false,
    });
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(2600, 48, 24, 0, Math.PI * 2, 0, Math.PI * 0.56), this.domeMat);
    this.dome.frustumCulled = false;
    this.dome.renderOrder = -10;
    this.dome.name = 'SkyClouds3D';
    this.dome.userData.ignoreGTAO = true;
    this.dome.visible = false;
    scene.add(this.dome);
    this._prepare();
  }

  // Biên dịch ngầm trước (vòng lặp nhiễu Worley biên dịch lâu trên Windows), xong mới sinh nhiễu; trong lúc chờ vẫn hiện mây 2D
  async _prepare() {
    const tmp = new THREE.Scene(), cam = new THREE.PerspectiveCamera(), g = new THREE.PlaneGeometry(2, 2);
    for (const m of [this.m3, this.m2, this.marchMat, this.domeMat]) tmp.add(new THREE.Mesh(g, m));
    try { await this.renderer.compileAsync(tmp, cam); } catch (e) { console.warn('mây 3D: biên dịch trước lỗi', e); }
    g.dispose();
    if (this.dead) return;
    this._bakeNoise();
    this.ready = true;
  }

  // Vẽ 1 lần: khối nhiễu 64³ (từng lát) + bản đồ thời tiết 256²
  _makeNoise() {
    const N = 64;
    this.noiseRT = new THREE.WebGL3DRenderTarget(N, N, N, { depthBuffer: false });
    const t3 = this.noiseRT.texture;
    t3.wrapS = t3.wrapT = t3.wrapR = THREE.RepeatWrapping;
    t3.minFilter = t3.magFilter = THREE.LinearFilter;
    t3.generateMipmaps = false;
    this.weatherRT = new THREE.WebGLRenderTarget(256, 256, { depthBuffer: false, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping });
    const mk = (fragmentShader, uniforms) => new THREE.ShaderMaterial({
      uniforms, vertexShader: QUAD_VERT, fragmentShader, depthTest: false, depthWrite: false, toneMapped: false, blending: THREE.NoBlending,
    });
    this.m3 = mk(NOISE3D_FRAG, { uZ: { value: 0 } });
    this.m2 = mk(WEATHER_FRAG, {});
  }
  _bakeNoise() {
    const r = this.renderer, old = r.getRenderTarget(), N = 64, { m3, m2 } = this;
    const quad = new FullScreenQuad(m3);
    for (let i = 0; i < N; i++) {
      m3.uniforms.uZ.value = (i + 0.5) / N;
      r.setRenderTarget(this.noiseRT, i);
      quad.render(r);
    }
    quad.material = m2;
    r.setRenderTarget(this.weatherRT);
    quad.render(r);
    r.setRenderTarget(old);
    quad.dispose(); m3.dispose(); m2.dispose();
  }

  // Chốt thông số trời cho ảnh vòm sắp dựng (giữ nguyên suốt 16 dải để không có đường nối).
  // sky: uniform của lớp mây 2D (đã gồm màu theo giờ + thời tiết).
  _snapshot(sky, camPos, fogColor, weather, night) {
    const u = this.marchMat.uniforms;
    u.uOrigin.value.set(camPos.x + WIND.x * this.time, camPos.z + WIND.y * this.time);
    u.uSunDir.value.copy(sky.uSunDir.value).normalize();
    u.uLit.value.copy(sky.uLit.value);
    u.uShade.value.copy(sky.uShade.value);
    u.uSunColor.value.copy(sky.uSunColor.value);
    u.uFogColor.value.copy(fogColor);
    u.uOverHor.value.copy(sky.uOverHor.value);
    u.uOverZen.value.copy(sky.uOverZen.value);
    u.uOver.value = sky.uOver.value;
    u.uSunMul.value = night ? 0.8 : 0.35 + 0.65 * sky.uSunMul.value;
    u.uOpacity.value = night ? 0.5 : 0.97;
    // quang ~1/3 trời có mây; nhiều mây/âm u thì lan kín
    u.uCover.value = Math.min(1, 0.43 + weather.cloudBoost * 0.55 + weather.overcast * 0.2);
  }

  _march(target, x, w) {
    const r = this.renderer, old = r.getRenderTarget(), auto = r.autoClear;
    target.scissorTest = true;
    target.scissor.set(x, 0, w, H);
    r.autoClear = false;
    r.setRenderTarget(target);
    this.quad.render(r);
    r.setRenderTarget(old);
    r.autoClear = auto;
  }

  // trả false khi còn đang chuẩn bị
  update(dt, { sky, camPos, domePos, fogColor, weather, night, paused }) {
    if (!this.ready) return false;
    if (!paused) this.time += dt;
    this.dome.position.copy(domePos);
    const L = sky.uLit.value; if (this.prev && this._lit && Math.abs(L.r - this._lit[0]) + Math.abs(L.b - this._lit[1]) > 0.15) this.prev = null; // đổi giờ: dựng lại ngay, không để mây trưa trôi trong đêm
    this._lit = [L.r, L.b];
    if (!this.prev) { // lần đầu: dựng trọn một ảnh
      this._snapshot(sky, camPos, fogColor, weather, night);
      this.build ||= this.targets[0]; this._march(this.build, 0, W);
      this.prev = this.next = this.build;
      this.build = this.targets.find((t) => t !== this.next);
      this.strip = 0;
    } else {
      if (this.strip === STRIPS) { // ảnh đang dựng đã xong: xoay vòng
        this.prev = this.next;
        this.next = this.build;
        this.build = this.targets.find((t) => t !== this.prev && t !== this.next);
        this.strip = 0;
      }
      if (this.strip === 0) this._snapshot(sky, camPos, fogColor, weather, night);
    }
    const d = this.domeMat.uniforms;
    d.tPrev.value = this.prev.texture;
    d.tNext.value = this.next.texture;
    d.uMix.value = this.strip / STRIPS;
    d.uOver.value = sky.uOver.value;
    d.uFlash.value = sky.uFlash.value;
    d.uOverHor.value.copy(sky.uOverHor.value);
    this._march(this.build, this.strip * (W / STRIPS), W / STRIPS);
    this.strip++;
    this.dome.visible = true;
    return true;
  }

  dispose() {
    this.dead = true;
    this.scene.remove(this.dome);
    this.dome.geometry.dispose();
    this.domeMat.dispose();
    this.marchMat.dispose();
    this.quad.dispose();
    for (const t of this.targets) t.dispose();
    this.noiseRT.dispose();
    this.weatherRT.dispose();
  }
}
