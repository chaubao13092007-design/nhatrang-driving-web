import * as THREE from 'three';

// Hệ thống thời tiết nhiệt đới Nha Trang & không khí biển AAA:
// - 5 trạng thái: Nắng biển / Mây gió biển / Trời âm u / Mưa rào / Mưa giông biển (có sấm chớp!).
// - 7.000 vệt mưa + 460 chỗ bắn nước tính hết trong vertex shader (mỗi thứ 1 lệnh vẽ, CPU không ghi ma trận).
// - applyScene(): mây che nắng, ngả xám bầu trời / sương / ánh nền / ảnh phản chiếu / mặt biển.
// - 360 hạt bụi nắng / sương biển lơ lửng ven đường Trần Phú lúc bình minh & hoàng hôn.
// - 14 cánh chim hải âu lượn trên vịnh Nha Trang cạnh Tháp Trầm Hương.
// - Lớp nước mưa chạy trên kính chắn gió trong góc nhìn Khoang lái (<canvas id="rain-glass">).

// sunMul: phần nắng trực tiếp (và trăng) còn lọt qua mây; ambMul: ánh nền trời (đèn bán cầu); envMul: ảnh phản chiếu;
// overcast: 0 = còn thấy trời xanh, 1 = mây phủ kín (ngả xám trời, sương, phản chiếu).
export const WEATHER_PRESETS = {
  clear:    { label: 'Nắng biển', wetness: 0.35, rain: 0.00, fogMult: 1.00, cloudBoost: 0.00, darken: 0.00, sunMul: 1.00, ambMul: 1.00, envMul: 1.00, overcast: 0.00, lightning: false },
  cloudy:   { label: 'Mây gió biển', wetness: 0.55, rain: 0.00, fogMult: 1.28, cloudBoost: 0.22, darken: 0.28, sunMul: 0.55, ambMul: 1.45, envMul: 1.00, overcast: 0.22, lightning: false },
  overcast: { label: 'Trời âm u', wetness: 0.45, rain: 0.00, fogMult: 1.55, cloudBoost: 0.48, darken: 0.22, sunMul: 0.10, ambMul: 2.70, envMul: 1.10, overcast: 1.00, lightning: false },
  rain:     { label: 'Mưa rào Nha Trang', wetness: 0.96, rain: 0.72, fogMult: 1.90, cloudBoost: 0.44, darken: 0.52, sunMul: 0.07, ambMul: 2.40, envMul: 1.00, overcast: 1.00, lightning: false },
  storm:    { label: 'Mưa giông biển', wetness: 1.00, rain: 1.00, fogMult: 2.60, cloudBoost: 0.50, darken: 0.74, sunMul: 0.03, ambMul: 1.45, envMul: 0.70, overcast: 1.00, lightning: true },
};
const SMOOTH_KEYS = ['wetness', 'fogMult', 'cloudBoost', 'darken', 'sunMul', 'ambMul', 'envMul', 'overcast'];

const RAIN_COUNT = 7000;
const SPLASH_COUNT = 460;
const DUST_COUNT = 90;
const GULL_COUNT = 14;

// Mưa: hạt đứng yên trong toạ độ thế giới rồi rơi, "cuộn vòng" trong hộp quanh camera. Vệt kéo theo vận tốc TƯƠNG ĐỐI
// (rơi + gió − vận tốc xe) như ảnh chụp phơi 1/28 giây, nên xe chạy nhanh thì mưa quất xiên ngược vào kính.
const RAIN_VERT = /* glsl */ `
  attribute vec4 aSeed; // xyz: vị trí 0..1 trong hộp, w: hệ số tốc độ rơi
  uniform float uTime, uViewH, uOpacity, uNight, uFlash, uHead;
  uniform vec3 uCenter, uCamVel, uColor, uBoxMin, uBoxMax;
  uniform vec2 uWind;
  uniform mat4 uCarInv;
  varying vec2 vUvR;
  varying vec3 vCol;
  varying float vA;
  const vec3 BOX = vec3(32.0, 20.0, 32.0);

  bool inCar(vec3 w) {
    vec3 l = (uCarInv * vec4(w, 1.0)).xyz;
    return all(greaterThan(l, uBoxMin)) && all(lessThan(l, uBoxMax));
  }

  void main() {
    vec3 vel = vec3(uWind.x, -8.6 * aSeed.w, uWind.y);
    vec3 origin = uCenter - vec3(BOX.x * 0.5, 7.0, BOX.z * 0.5);
    vec3 p = mod(aSeed.xyz * BOX + vel * uTime - origin, BOX) + origin;
    vec3 rel = vel - uCamVel;
    float spd = length(rel);
    vec3 dir = rel / spd;
    float len = clamp(spd * 0.036, 0.24, 0.95) * (0.7 + 0.6 * fract(aSeed.x * 37.7));
    vec3 toCam = cameraPosition - p;
    float dist = length(toCam);
    vec3 side = normalize(cross(dir, toCam));
    // hạt ở xa: giữ bề ngang tối thiểu ~1 điểm ảnh (đỡ nhấp nháy) và giảm độ đậm tương ứng
    float w = 0.0075;
    float wd = max(w, dist * 2.3 / (projectionMatrix[1][1] * uViewH));
    vec3 wp = p + dir * len * position.y + side * wd * position.x;

    float edge = 1.0 - smoothstep(0.38, 0.5, max(abs(p.x - uCenter.x), abs(p.z - uCenter.z)) / BOX.x);
    float a = uOpacity * sqrt(w / wd) * edge * smoothstep(0.45, 1.4, dist) * mix(1.0, 0.55, smoothstep(5.0, 18.0, dist));
    vec3 col = uColor * (1.0 + uFlash * 1.6);
    // ban đêm hạt mưa trong chùm đèn pha sáng lên
    vec3 l = (uCarInv * vec4(p, 1.0)).xyz;
    float ahead = -l.z - 2.0;
    float beam = uHead * step(0.0, ahead) * (1.0 - smoothstep(6.0, 26.0, ahead))
      * (1.0 - smoothstep(0.6, 1.4, abs(l.x) / (1.0 + ahead * 0.28))) * (1.0 - smoothstep(0.8, 2.0, l.y));
    col += vec3(0.75, 0.68, 0.52) * beam;
    a *= 1.0 + beam * 0.8;

    vUvR = vec2(position.x, position.y);
    vCol = col;
    vA = a;
    gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
    // không cho mưa xuyên vào khoang lái: ẩn vệt nào chạm hộp bao xe
    if (inCar(p) || inCar(p + dir * len * 0.5) || inCar(p - dir * len * 0.5)) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  }
`;
const RAIN_FRAG = /* glsl */ `
  varying vec2 vUvR;
  varying vec3 vCol;
  varying float vA;
  void main() {
    float across = 1.0 - smoothstep(0.15, 0.5, abs(vUvR.x));
    float along = smoothstep(-0.5, -0.1, vUvR.y) * (1.0 - smoothstep(0.2, 0.5, vUvR.y));
    float a = vA * across * along;
    if (a < 0.004) discard;
    gl_FragColor = vec4(vCol, a);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

// Nước bắn: vòng loang trên mặt đường + chùm giọt nhỏ bật lên (2 tấm trong cùng 1 hình khối).
const SPLASH_VERT = /* glsl */ `
  attribute vec4 aSeed; // xy: vị trí 0..1, z: pha, w: nhịp
  attribute float aKind; // 0: vòng nằm, 1: giọt bật đứng
  uniform float uTime, uGroundY;
  uniform vec3 uCenter, uBoxMin, uBoxMax;
  uniform mat4 uCarInv;
  varying vec2 vUvS;
  varying float vPh, vKind;
  void main() {
    float t = aSeed.z + uTime * aSeed.w;
    float ph = fract(t);
    vec2 jit = fract(sin(vec2(floor(t) * 12.9898, floor(t) * 78.233) + aSeed.xy * 43.7) * 43758.5453);
    const float S = 26.0;
    vec2 origin = uCenter.xz - S * 0.5;
    vec2 xz = mod((aSeed.xy + jit) * S - origin, S) + origin;
    vec3 base = vec3(xz.x, uGroundY + 0.02, xz.y);
    vec3 wp = base;
    if (aKind < 0.5) {
      wp.xz += position.xy * (0.07 + ph * 0.32);
    } else {
      vec3 side = normalize(cross(vec3(0.0, 1.0, 0.0), cameraPosition - base));
      float hop = sin(min(ph * 2.4, 1.0) * 3.14159);
      wp += side * position.x * (0.07 + ph * 0.17);
      wp.y += (position.y + 0.5) * 0.13 * hop;
    }
    vUvS = position.xy * 2.0;
    vPh = ph;
    vKind = aKind;
    gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.0);
    vec3 l = (uCarInv * vec4(base, 1.0)).xyz;
    if (all(greaterThan(l.xz, uBoxMin.xz)) && all(lessThan(l.xz, uBoxMax.xz))) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  }
`;
const SPLASH_FRAG = /* glsl */ `
  uniform float uOpacity;
  uniform vec3 uColor;
  varying vec2 vUvS;
  varying float vPh, vKind;
  void main() {
    float a;
    if (vKind < 0.5) {
      float r = length(vUvS);
      a = (1.0 - smoothstep(0.0, 0.22, abs(r - 0.76))) * pow(1.0 - vPh, 1.3);
      a += (1.0 - smoothstep(0.0, 0.4, r)) * max(0.0, 1.0 - vPh * 5.0);
    } else {
      // vài giọt li ti văng thành vòng cung
      vec2 q = vec2(vUvS.x, vUvS.y * 0.5 + 0.5);
      float d = min(min(length(q - vec2(-0.62, 0.5)), length(q - vec2(-0.2, 0.85))),
                    min(length(q - vec2(0.3, 0.72)), length(q - vec2(0.7, 0.4))));
      a = (1.0 - smoothstep(0.05, 0.17, d)) * max(0.0, 1.0 - vPh * 2.4) * 0.75;
    }
    a *= uOpacity;
    if (a < 0.004) discard;
    gl_FragColor = vec4(uColor, a);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

function instancedSeeds(geo, count) {
  const seed = new Float32Array(count * 4);
  for (let i = 0; i < seed.length; i++) seed[i] = Math.random();
  geo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seed, 4));
  return seed;
}

// Viền kính chắn gió phần nhìn thấy được từ ghế lái (toạ độ carGroup): giọt nước trên kính chỉ vẽ trong viền này
const WINDSHIELD = [
  [-0.60, 0.45, -0.95], [-0.30, 0.45, -1.14], [0.30, 0.45, -1.14], [0.70, 0.45, -0.95],
  [0.57, 0.785, -0.47], [0.00, 0.80, -0.50], [-0.50, 0.785, -0.47],
];

// gương chiếu hậu trong xe nằm trước kính: khoét khỏi viền để giọt nước không vẽ đè lên gương
const REARVIEW = [[-0.145, 0.69, -0.42], [0.115, 0.69, -0.42], [0.115, 0.775, -0.42], [-0.145, 0.775, -0.42]];

const lum = (c) => c.r * 0.2126 + c.g * 0.7152 + c.b * 0.0722;

export class WeatherSystem {
  constructor(scene, opts = {}) {
    this.scene = scene;
    this.onThunder = opts.onThunder || null;
    this.mode = 'clear';
    for (const key of SMOOTH_KEYS) this[key] = WEATHER_PRESETS.clear[key];
    this.rainIntensity = 0.0;
    this.lightningFlash = 0.0;
    this._stormTimer = 6.0;
    this._time = 0;

    // Uniform dùng chung cho mưa và nước bắn (hộp bao xe để ẩn hạt lọt vào trong xe)
    const shared = {
      uTime: { value: 0 },
      uCenter: { value: new THREE.Vector3() },
      uCarInv: { value: new THREE.Matrix4() },
      uBoxMin: { value: new THREE.Vector3(1, 1, 1) },
      uBoxMax: { value: new THREE.Vector3(-1, -1, -1) },
    };
    this._shared = shared;

    // 1) Mưa 3D: tấm 1×1 m, shader tự kéo thành vệt
    const rGeo = new THREE.PlaneGeometry(1, 1);
    instancedSeeds(rGeo, RAIN_COUNT);
    const seed = rGeo.getAttribute('aSeed').array;
    for (let i = 0; i < RAIN_COUNT; i++) seed[i * 4 + 3] = 0.9 + seed[i * 4 + 3] * 0.2; // hạt rơi 7,7–9,5 m/s
    this.rainMat = new THREE.ShaderMaterial({
      uniforms: {
        ...shared,
        uCamVel: { value: new THREE.Vector3() },
        uWind: { value: new THREE.Vector2(1.6, 0.5) },
        uColor: { value: new THREE.Color() },
        uOpacity: { value: 0 },
        uViewH: { value: 900 },
        uNight: { value: 0 },
        uFlash: { value: 0 },
        uHead: { value: 0 },
      },
      vertexShader: RAIN_VERT,
      fragmentShader: RAIN_FRAG,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      forceSinglePass: true, // giữ đúng 1 lệnh vẽ
    });
    this.rainMesh = new THREE.InstancedMesh(rGeo, this.rainMat, RAIN_COUNT);
    this.rainMesh.frustumCulled = false;
    this.rainMesh.visible = false;
    this.rainMesh.userData.ignoreGTAO = true;
    this.rainMesh.renderOrder = 20;
    scene.add(this.rainMesh);

    // 1b) Nước bắn trên mặt đường quanh xe
    const spGeo = new THREE.BufferGeometry();
    const quad = [-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0];
    spGeo.setAttribute('position', new THREE.Float32BufferAttribute([...quad, ...quad], 3));
    spGeo.setAttribute('aKind', new THREE.Float32BufferAttribute([0, 0, 0, 0, 1, 1, 1, 1], 1));
    spGeo.setIndex([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7]);
    instancedSeeds(spGeo, SPLASH_COUNT);
    const spSeed = spGeo.getAttribute('aSeed').array;
    for (let i = 0; i < SPLASH_COUNT; i++) spSeed[i * 4 + 3] = 1.5 + spSeed[i * 4 + 3] * 1.5;
    this.splashMat = new THREE.ShaderMaterial({
      uniforms: {
        ...shared,
        uGroundY: { value: 0 },
        uOpacity: { value: 0 },
        uColor: { value: new THREE.Color() },
      },
      vertexShader: SPLASH_VERT,
      fragmentShader: SPLASH_FRAG,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      forceSinglePass: true,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    });
    this.splashMesh = new THREE.InstancedMesh(spGeo, this.splashMat, SPLASH_COUNT);
    this.splashMesh.frustumCulled = false;
    this.splashMesh.visible = false;
    this.splashMesh.userData.ignoreGTAO = true;
    this.splashMesh.renderOrder = 6;
    scene.add(this.splashMesh);

    // 2) Hạt bụi nắng / hơi biển mịn ven bờ (bình minh & hoàng hôn)
    const dPos = new Float32Array(DUST_COUNT * 3);
    for (let i = 0; i < DUST_COUNT; i++) {
      dPos[i * 3 + 0] = (Math.random() - 0.5) * 44;
      dPos[i * 3 + 1] = 0.6 + Math.random() * 14;
      dPos[i * 3 + 2] = (Math.random() - 0.5) * 44;
    }
    const dGeo = new THREE.BufferGeometry();
    dGeo.setAttribute('position', new THREE.BufferAttribute(dPos, 3));
    const dCv = document.createElement('canvas');
    dCv.width = dCv.height = 32;
    const dCtx = dCv.getContext('2d');
    const dg = dCtx.createRadialGradient(16, 16, 1, 16, 16, 15);
    dg.addColorStop(0, 'rgba(255, 240, 210, 0.9)');
    dg.addColorStop(1, 'rgba(255, 240, 210, 0.0)');
    dCtx.fillStyle = dg;
    dCtx.fillRect(0, 0, 32, 32);
    this.dustMat = new THREE.PointsMaterial({
      map: new THREE.CanvasTexture(dCv),
      color: 0xffe8c2,
      size: 0.11,
      transparent: true,
      opacity: 0.11,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.dustPoints = new THREE.Points(dGeo, this.dustMat);
    this.dustPoints.frustumCulled = false;
    this.dustPoints.userData.ignoreGTAO = true;
    scene.add(this.dustPoints);
    this._dustBase = dPos;

    // 3) 14 chim hải âu lượn trên vịnh biển Nha Trang (cánh lớn hơn & đầu cánh xám để dễ nhận ra!)
    const gPos = new Float32Array([
      0, 0, -0.33,  -1.17, 0.21, 0.18,   0, 0, 0.30,
      0, 0, -0.33,   0, 0, 0.30,         1.17, 0.21, 0.18,
    ]);
    const gCol = new Float32Array([
      0.98, 0.99, 1.0,  0.34, 0.40, 0.48,  0.96, 0.98, 1.0,
      0.98, 0.99, 1.0,  0.96, 0.98, 1.0,   0.34, 0.40, 0.48,
    ]);
    const gGeo = new THREE.BufferGeometry();
    gGeo.setAttribute('position', new THREE.BufferAttribute(gPos, 3));
    gGeo.setAttribute('color', new THREE.BufferAttribute(gCol, 3));
    gGeo.computeVertexNormals();
    this.gullMat = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide });
    this.gullMesh = new THREE.InstancedMesh(gGeo, this.gullMat, GULL_COUNT);
    this.gullMesh.frustumCulled = false;
    this.gullMesh.userData.ignoreGTAO = true;
    scene.add(this.gullMesh);
    this._gulls = Array.from({ length: GULL_COUNT }, (_, i) => ({
      cx: 28 + (i % 4) * 26,
      cz: -120 + Math.floor(i / 4) * 85,
      r: 22 + (i % 5) * 9,
      y: 19 + (i % 6) * 3.1,
      spd: (0.20 + (i % 3) * 0.06) * (i % 2 ? 1 : -1),
      ph: i * 1.15,
    }));

    // 4) Canvas giọt nước trượt trên kính chắn gió (chỉ bật ở góc nhìn Khoang lái khi đang mưa!)
    this.glassCanvas = typeof document !== 'undefined' ? document.getElementById('rain-glass') : null;
    this.gctx = this.glassCanvas ? this.glassCanvas.getContext('2d') : null;
    this._drops = Array.from({ length: 75 }, () => ({
      x: Math.random(),
      y: Math.random(),
      r: 1.5 + Math.random() * 2.8,
      v: 0.06 + Math.random() * 0.14,
      len: 10 + Math.random() * 26,
    }));

    this._dummy = new THREE.Object3D();
    this._col = new THREE.Color();
    this._grey = new THREE.Color();
    this._zen = new THREE.Color();
    this._one = new THREE.Vector3(1, 1, 1);
    this._m = new THREE.Matrix4();
    this._carM = new THREE.Matrix4();
    this._v = new THREE.Vector3();
    this._wsPts = [...WINDSHIELD, ...REARVIEW].map(() => ({ x: 0, y: 0 }));
  }

  setMode(mode, instant = false) {
    if (!WEATHER_PRESETS[mode]) mode = 'clear';
    this.mode = mode;
    if (instant) {
      const p = WEATHER_PRESETS[mode];
      for (const key of SMOOTH_KEYS) this[key] = p[key];
      this.rainIntensity = p.rain;
      this.lightningFlash = 0;
    }
    return WEATHER_PRESETS[mode];
  }

  // Gọi mỗi khung sau update(): mây che trời. Màu gốc theo giờ được ghi lại mỗi khi world.js tạo sương mới (đổi giờ),
  // nên trời quang trở lại đúng y màu ban đầu. Không cấp phát gì trong vòng lặp (trừ lúc nướng ảnh phản chiếu xám).
  applyScene(map, scene, car) {
    const fog = scene.fog;
    if (!fog) return;
    const over = this.overcast;
    const isNight = !!map._isNight;
    if (this._fog !== fog) {
      this._fog = fog;
      this._baseFog = fog.color.clone();
      this._baseSky = map.ambient.color.clone();
      this._baseGround = map.ambient.groundColor.clone();
    }

    // Sương & chân trời ngả xám
    this._greyOf(this._baseFog, this.darken, isNight, this._grey);
    fog.color.copy(this._baseFog).lerp(this._grey, over);
    if (map._vistaFogColU) map._vistaFogColU.value.copy(fog.color);

    // Ánh nền: từ xanh da trời sang trắng xám
    const g = lum(this._baseSky);
    map.ambient.color.copy(this._baseSky).lerp(this._col.setRGB(g * 0.97, g, g * 1.04), over * 0.85);
    map.ambient.groundColor.copy(this._baseGround).lerp(this._col.setScalar(lum(this._baseGround)), over * 0.5);

    // Vòm mây: kín trời thì che hẳn đĩa mặt trời; chân trời đúng bằng màu sương
    this._zen.copy(fog.color).multiplyScalar(isNight ? 0.85 : 1.18);
    map.skyLayers?.setOvercast(over, fog.color, this._zen, this.sunMul, this.lightningFlash);

    this._applyEnvironment(map, scene, isNight);
    this._applyWater(map, fog);

    if (car?.carGroup) {
      const o = car.carGroup;
      const h = car.comHeightOffset || 0;
      this._m.compose(o.position, o.quaternion, this._one);
      this._shared.uCarInv.value.copy(this._m).invert();
      this._car = car;
      this._shared.uBoxMin.value.set(-1.05, -0.3 - h, -2.4);
      this._shared.uBoxMax.value.set(1.05, 1.62 - h, 2.4);
      this.rainMat.uniforms.uHead.value = car.headlightsOn && isNight ? 1 : 0;
    }
  }

  // Xám hơi lạnh cùng độ sáng với màu gốc; mưa giông thì sẫm hơn. Ban đêm giữ chút quầng đèn phố hắt lên mây.
  _greyOf(base, darken, isNight, out) {
    const l = lum(base) * (isNight ? 1.0 : 0.80 * (1.0 - darken * 0.70));
    out.setRGB(l * 0.93, l, l * 1.09);
    if (isNight) out.setRGB(Math.max(out.r, 0.020), Math.max(out.g, 0.019), Math.max(out.b, 0.023));
    return out;
  }

  // Ảnh phản chiếu của world.js là trời xanh có mặt trời: trời kín mây thì thay bằng ảnh xám đều (nướng 1 lần mỗi giờ/thời tiết)
  _applyEnvironment(map, scene, isNight) {
    scene.environmentIntensity = this.envMul;
    if (!map.pmrem || !map.envRT) return;
    if (this.overcast <= 0.5) {
      if (this._envOn) { scene.environment = map.envRT.texture; this._envOn = false; }
      return;
    }
    if (this._envFog !== this._fog || this._envMode !== this.mode) {
      const p = WEATHER_PRESETS[this.mode];
      const darken = p.overcast > 0.5 ? p.darken : this.darken;
      const hor = this._greyOf(this._baseFog, darken, isNight, new THREE.Color());
      const geo = new THREE.SphereGeometry(50, 24, 16);
      const mat = new THREE.ShaderMaterial({
        uniforms: { uHor: { value: hor }, uZen: { value: hor.clone().multiplyScalar(1.3) } },
        vertexShader: 'varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: 'uniform vec3 uHor; uniform vec3 uZen; varying vec3 vD; void main(){ vec3 c = vD.y > 0.0 ? mix(uHor, uZen, smoothstep(0.0, 0.8, vD.y)) : uHor * mix(1.0, 0.22, smoothstep(0.0, 0.12, -vD.y)); gl_FragColor = vec4(c, 1.0); }',
        side: THREE.BackSide,
      });
      const envScene = new THREE.Scene();
      envScene.add(new THREE.Mesh(geo, mat));
      this._greyEnv?.dispose();
      this._greyEnv = map.pmrem.fromScene(envScene, 0.04);
      geo.dispose();
      mat.dispose();
      this._envFog = this._fog;
      this._envMode = this.mode;
    }
    scene.environment = this._greyEnv.texture;
    this._envOn = true;
  }

  // Mặt biển là vật liệu tự tô màu (không nhận đèn) nên phải tự làm xám và bớt lấp lánh
  _applyWater(map, fog) {
    const over = this.overcast;
    const shade = 1.0 - this.darken * 0.45;
    for (const wm of map.waterMaterials) {
      const u = wm.uniforms;
      let b = wm.userData.wx;
      if (!b) b = wm.userData.wx = { shallow: u.uShallow.value.clone(), deep: u.uDeep.value.clone(), fog: null };
      if (b.fog !== fog) {
        b.fog = fog;
        b.sun = u.uSunCol.value.clone();
        b.tint = u.uSkyTint.value.clone();
        b.fogCol = u.uFogCol.value.clone();
      }
      u.uSunCol.value.copy(b.sun).multiplyScalar(this.sunMul);
      u.uSkyTint.value.copy(b.tint).lerp(this._col.copy(fog.color).multiplyScalar(1.1), over);
      u.uFogCol.value.copy(b.fogCol).lerp(fog.color, over);
      if (u.uFogDensity) u.uFogDensity.value = fog.density;
      const s = lum(b.shallow) * 0.55, d = lum(b.deep) * 0.8;
      u.uShallow.value.copy(b.shallow).lerp(this._col.setRGB(s * 0.8, s, s * 1.05), over * 0.6).multiplyScalar(shade);
      u.uDeep.value.copy(b.deep).lerp(this._col.setRGB(d * 0.8, d, d * 1.1), over * 0.55).multiplyScalar(shade);
    }
  }

  // Chiếu viền kính chắn gió lên màn hình; trả false nếu kính không nằm trọn phía trước camera
  _projectWindshield(camera, w, h) {
    const o = this._car?.carGroup;
    if (!o || !camera) return false;
    camera.updateMatrixWorld();
    this._carM.compose(o.position, o.quaternion, this._one);
    for (let i = 0; i < this._wsPts.length; i++) {
      const v = this._v.fromArray(i < WINDSHIELD.length ? WINDSHIELD[i] : REARVIEW[i - WINDSHIELD.length]).applyMatrix4(this._carM).applyMatrix4(camera.matrixWorldInverse);
      if (v.z > -0.05) return false;
      v.applyMatrix4(camera.projectionMatrix);
      this._wsPts[i].x = (v.x * 0.5 + 0.5) * w;
      this._wsPts[i].y = (0.5 - v.y * 0.5) * h;
    }
    return true;
  }

  update(dt, camPos, carVel, camera, timeMode, isCockpit, paused = false, groundY = 0.0) {
    if (!paused) this._time += dt;
    const p = WEATHER_PRESETS[this.mode] || WEATHER_PRESETS.clear;
    const k = Math.min(1, dt * 1.6);
    for (const key of SMOOTH_KEYS) {
      const d = p[key] - this[key];
      this[key] = Math.abs(d) < 0.004 ? p[key] : this[key] + d * k;
    }
    this.rainIntensity += (p.rain - this.rainIntensity) * k;

    // 1) Mưa 3D (vị trí tính trong shader, ở đây chỉ cập nhật uniform)
    const activeRain = this.rainIntensity > 0.02;
    const isNight = timeMode === 'night';
    const sh = this._shared;
    sh.uTime.value = this._time;
    sh.uCenter.value.copy(camera ? camera.position : camPos);
    this.rainMesh.visible = activeRain;
    if (activeRain) {
      const u = this.rainMat.uniforms;
      this.rainMesh.count = Math.max(1, Math.floor(RAIN_COUNT * this.rainIntensity));
      u.uCamVel.value.set(carVel ? carVel.x : 0, 0, carVel ? carVel.z : 0);
      u.uWind.value.set(1.0 + this.rainIntensity * 1.4, 0.4 + this.rainIntensity * 0.6);
      u.uNight.value = isNight ? 1 : 0;
      u.uFlash.value = this.lightningFlash;
      u.uViewH.value = typeof window !== 'undefined' ? Math.max(600, window.innerHeight) : 900;
      if (isNight) u.uColor.value.setRGB(0.20, 0.26, 0.36);
      else u.uColor.value.setRGB(0.66, 0.72, 0.80);
      u.uOpacity.value = Math.min(1, this.rainIntensity * 1.5) * (isNight ? 0.42 : 0.55);
    }

    // 1b) Nước mưa bắn trên mặt đường
    const showSplash = this.rainIntensity > 0.15;
    this.splashMesh.visible = showSplash;
    if (showSplash) {
      const u = this.splashMat.uniforms;
      this.splashMesh.count = Math.max(1, Math.floor(SPLASH_COUNT * this.rainIntensity));
      u.uGroundY.value = groundY;
      if (isNight) u.uColor.value.setRGB(0.22, 0.30, 0.42);
      else u.uColor.value.setRGB(0.80, 0.87, 0.96);
      u.uOpacity.value = Math.min(0.80, (this.rainIntensity - 0.12) * 1.1);
    }

    // 2) Bụi nắng / sương biển lơ lửng (mảnh nhẹ tự nhiên, hết lỗi đốm tuyết trắng!)
    const wantDust = (timeMode === 'dawn' || timeMode === 'sunset') && this.rainIntensity < 0.2 && this.overcast < 0.5;
    this.dustPoints.visible = wantDust;
    if (wantDust) {
      this.dustMat.color.setHex(timeMode === 'sunset' ? 0xffcb8e : 0xffeacc);
      this.dustMat.opacity = 0.11 * (1.0 - this.rainIntensity);
      this.dustPoints.position.set(
        camPos.x + Math.sin(this._time * 0.25) * 1.8,
        camPos.y - 2.5 + Math.cos(this._time * 0.18) * 0.8,
        camPos.z + Math.cos(this._time * 0.22) * 1.8
      );
    }

    // 3) Hải âu lượn trên vịnh biển Nha Trang
    const showGulls = this.rainIntensity < 0.55 && timeMode !== 'night';
    this.gullMesh.visible = showGulls;
    if (showGulls) {
      for (let i = 0; i < GULL_COUNT; i++) {
        const g = this._gulls[i];
        const a = this._time * g.spd + g.ph;
        const x = g.cx + Math.cos(a) * g.r;
        const z = g.cz + Math.sin(a) * g.r;
        const y = g.y + Math.sin(a * 2.0 + g.ph) * 1.4;
        const flap = 0.72 + Math.sin(this._time * 5.2 + g.ph) * 0.52;
        this._dummy.position.set(x, y, z);
        this._dummy.rotation.set(0, -a + (g.spd > 0 ? Math.PI * 0.5 : -Math.PI * 0.5), Math.sin(a) * 0.18);
        this._dummy.scale.set(1.25, flap, 1.15);
        this._dummy.updateMatrix();
        this.gullMesh.setMatrixAt(i, this._dummy.matrix);
      }
      this.gullMesh.instanceMatrix.needsUpdate = true;
    }

    // 4) Sấm chớp khi mưa giông biển
    if (p.lightning && !paused) {
      this._stormTimer -= dt;
      if (this._stormTimer <= 0) {
        this._stormTimer = 7.5 + Math.random() * 8.5;
        this.lightningFlash = 1.0;
        if (this.onThunder) this.onThunder(0.55 + Math.random() * 1.45, 0.75 + Math.random() * 0.25);
      }
    }
    this.lightningFlash = Math.max(0, this.lightningFlash - dt * 4.2);

    // 5) Giọt nước trên kính chắn gió (góc nhìn Khoang lái)
    if (this.glassCanvas && this.gctx) {
      const showGlass = isCockpit && activeRain;
      this.glassCanvas.style.display = showGlass ? 'block' : 'none';
      if (showGlass) {
        const w = this.glassCanvas.width = window.innerWidth;
        const h = this.glassCanvas.height = window.innerHeight;
        const ctx = this.gctx;
        ctx.clearRect(0, 0, w, h);
        if (!this._projectWindshield(camera, w, h)) return;
        let x0 = w, x1 = 0, y0 = h, y1 = 0;
        ctx.save();
        ctx.beginPath();
        for (let i = 0; i < this._wsPts.length; i++) {
          const pt = this._wsPts[i];
          if (i === 0 || i === WINDSHIELD.length) ctx.moveTo(pt.x, pt.y);
          else ctx.lineTo(pt.x, pt.y);
          if (i === WINDSHIELD.length - 1 || i === this._wsPts.length - 1) ctx.closePath();
          if (i < WINDSHIELD.length) {
            x0 = Math.min(x0, pt.x); x1 = Math.max(x1, pt.x); y0 = Math.min(y0, pt.y); y1 = Math.max(y1, pt.y);
          }
        }
        // vùng kính nhìn thấy nằm trong màn hình (kính kéo quá mép phải thì không phí giọt ở ngoài)
        x0 = Math.max(0, x0); x1 = Math.min(w, x1); y0 = Math.max(0, y0); y1 = Math.min(h, y1);
        ctx.clip('evenodd');
        const spdFactor = carVel ? 1.0 + Math.min(2.6, Math.hypot(carVel.x, carVel.z) * 0.06) : 1.0;
        const count = Math.floor(this._drops.length * this.rainIntensity);
        ctx.strokeStyle = 'rgba(220, 242, 255, 0.28)';
        ctx.fillStyle = 'rgba(225, 245, 255, 0.34)';
        for (let i = 0; i < count; i++) {
          const d = this._drops[i];
          if (!paused) {
            d.y = (d.y + d.v * dt * spdFactor) % 1.0;
            d.x = (d.x + (d.x - 0.5) * 0.08 * dt * spdFactor + 1.0) % 1.0;
          }
          const px = x0 + d.x * (x1 - x0), py = y0 + d.y * (y1 - y0);
          ctx.lineWidth = Math.max(1, d.r * 0.55);
          ctx.beginPath();
          ctx.moveTo(px, py - d.len * spdFactor * 0.3);
          ctx.lineTo(px, py);
          ctx.stroke();
          ctx.beginPath();
          ctx.arc(px, py, d.r * 0.72, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }
    }
  }
}
