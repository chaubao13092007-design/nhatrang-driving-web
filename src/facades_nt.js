import * as THREE from 'three';
import { LAYER_MAIN_ONLY } from './city_nt.js';
import { assetUrl } from './core/asset_versions.js';
import { TROI_GLSL } from './bau_troi.js';
import { hinhVaLa } from './bui_cay.js';
import { chiaNha, chiTietNha, bienKhachSan } from './mat_pho.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';


// Hệ thống mặt tiền kiến trúc 3D mô-đun điêu khắc bằng Blender 5.3 (tools/city/build_shop_kit.py)
// Rải đúng tọa độ 1:1 mặt tiền nhà thật dọc Trần Phú (mặt Tây), Nguyễn Thiện Thuật, Hùng Vương, Lê Thánh Tôn.
// Toàn bộ dùng InstancedMesh (~16 draw call cho hàng nghìn tầng lầu & cửa hàng) → giữ mượt 60 FPS!

const SHOP_STYLES = {
  awningTints: [0x0284c7, 0x0f766e, 0x991b1b, 0x15803d, 0xd97706, 0x1d4ed8],
};

function makeStripedAwningTex() {
  const cv = document.createElement('canvas');
  cv.width = 256; cv.height = 128;
  const ctx = cv.getContext('2d');
  const stripes = 8;
  const sw = 256 / stripes;
  for (let i = 0; i < stripes; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#f8fafc' : '#a8b0b8';
    ctx.fillRect(i * sw, 0, sw, 128);
  }
  // Diềm mép dưới lượn sóng tối nhẹ
  ctx.fillStyle = '#374151';
  ctx.fillRect(0, 108, 256, 20);
  ctx.fillStyle = '#f8fafc';
  for (let i = 0; i < stripes; i++) {
    ctx.beginPath();
    ctx.arc(i * sw + sw * 0.5, 108, sw * 0.36, 0, Math.PI, false);
    ctx.fill();
  }
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

async function makeShopPBRMaterial(assets) {
  const opts = {
    wrapS: THREE.ClampToEdgeWrapping,
    wrapT: THREE.ClampToEdgeWrapping,
    anisotropy: 4,
    minFilter: THREE.LinearMipmapLinearFilter,
  };
  const [map, normalMap, roughnessMap, emissiveMap] = await Promise.all([
    assets.loadTexture('./assets/textures/NT_Shops_Color.ktx2', opts),
    assets.loadTexture('./assets/textures/NT_Shops_Normal.ktx2', opts),
    assets.loadTexture('./assets/textures/NT_Shops_Rough.ktx2', opts),
    assets.loadTexture('./assets/textures/NT_Shops_Emissive.ktx2', opts),
  ]);

  const m = new THREE.MeshStandardMaterial({
    map,
    normalMap,
    normalScale: new THREE.Vector2(1.15, 1.15),
    roughnessMap,
    roughness: 1.0,
    metalness: 0.04,
    emissive: 0xffffff,
    emissiveMap,
    emissiveIntensity: 0.0,
  });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aShopSlot;')
      .replace(
        '#include <uv_vertex>',
        `#include <uv_vertex>
        {
          float _s = floor(aShopSlot + 0.5);
          float _col = mod(_s, 8.0);
          float _row = floor(_s / 8.0);
          float _uy = clamp(uv.y, 0.004, 0.996);
          if (_row > 0.5) {
            // Row 1 (slots 8..15) có viền mái trống 0..0.195 trên ảnh atlas gốc → ánh xạ lại signboard vào đúng 0.195..0.365!
            _uy = (_uy < 0.23) ? mix(0.195, 0.365, _uy / 0.23) : mix(0.375, 0.996, (_uy - 0.23) / 0.766);
          }
          vec2 _shopUv = vec2(
            (_col + clamp(uv.x, 0.004, 0.996)) / 8.0,
            (_row + _uy) / 2.0
          );
          #ifdef USE_MAP
            vMapUv = _shopUv;
          #endif
          #ifdef USE_NORMALMAP
            vNormalMapUv = _shopUv;
          #endif
          #ifdef USE_ROUGHNESSMAP
            vRoughnessMapUv = _shopUv;
          #endif
          #ifdef USE_EMISSIVEMAP
            vEmissiveMapUv = _shopUv;
          #endif
        }`
      );
  };
  m.customProgramCacheKey = () => 'ntShopKitPBR2';
  return m;
}

// Phần chung của các vật liệu mặt tiền: vị trí trong ô (vKp), vị trí thật (vKw, vKr), số riêng của toà nhà (vNha)
const KIT_V = (sh) => {
  sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aNha;\nvarying float vNha;\nvarying vec3 vKp, vKw, vKr;')
    .replace('#include <project_vertex>', '#include <project_vertex>\nvNha = aNha; vKp = position; { vec4 kw = vec4(transformed, 1.0);\n#ifdef USE_INSTANCING\n kw = instanceMatrix * kw;\n#endif\n kw = modelMatrix * kw; vKw = kw.xyz; vKr = kw.xyz - cameraPosition; }');
};
const KIT_F = `#include <common>
  varying float vNha; varying vec3 vKp, vKw, vKr; float kRough;
  float kh(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
  float kn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(kh(i), kh(i + vec2(1.0, 0.0)), f.x), mix(kh(i + vec2(0.0, 1.0)), kh(i + vec2(1.0, 1.0)), f.x), f.y); }`;

// Kính cửa: phòng có chiều sâu, rèm kéo hờ, soi đúng màu trời; đêm phòng nào sáng đèn thì thấy bên trong
function makeKinh(hw, y0, y1) {
  const uNight = { value: 0.0 }, uO = { value: new THREE.Vector3(hw, y0, y1) };
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.07, metalness: 0.2 });
  m.userData.uNight = uNight;
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uNight = uNight; sh.uniforms.uO = uO; KIT_V(sh);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aWinLit;\nvarying float vWinLit;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvWinLit = aWinLit;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', KIT_F + `\n uniform float uNight; uniform vec3 uO; varying float vWinLit; vec3 kGlow; ${TROI_GLSL}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        {
          vec2 size = vec2(2.0 * uO.x, uO.z - uO.y), q = clamp(vec2(vKp.x + uO.x, vKp.y - uO.y) / size, 0.0, 1.0);
          vec3 cr = cross(dFdx(vKr), dFdy(vKr)), N = dot(cr, cr) > 1e-12 ? normalize(cr) : vec3(0.0, 0.0, 1.0), ray = normalize(vKr);
          vec3 T = normalize(cross(vec3(0.0, 1.0, 0.0), N) + 1e-5);
          float s = kh(floor(vKw.xz * 0.18) + floor(vKw.y / 3.3) * 7.0 + vNha * 91.0);
          vec3 r = vec3(dot(ray, T) / size.x, ray.y / size.y, max(0.08, dot(ray, -N)) / 3.6);
          vec3 t = vec3((r.x > 0.0 ? 1.0 - q.x : q.x) / (abs(r.x) + 1e-4), (r.y > 0.0 ? 1.0 - q.y : q.y) / (abs(r.y) + 1e-4), 1.0 / r.z);
          float tm = min(t.z, min(t.x, t.y)); vec3 p = vec3(q, 0.0) + r * tm; float ao = mix(1.0, 0.42, clamp(p.z, 0.0, 1.0));
          vec3 tuong = mix(vec3(0.62, 0.55, 0.45), vec3(0.50, 0.56, 0.58), fract(s * 9.0));
          vec3 c = tm == t.z ? tuong * (0.7 + 0.4 * step(0.18, abs(p.x - 0.5))) * mix(1.0, 0.45, step(abs(p.x - 0.62), 0.09) * step(0.38, p.y) * step(p.y, 0.72)) : (tm == t.y ? (r.y > 0.0 ? vec3(0.75) : vec3(0.26, 0.18, 0.12)) : tuong * 0.85);
          if (p.y < 0.24 && p.z > 0.45 && abs(p.x - 0.45) < 0.3) c = vec3(0.70, 0.68, 0.64); // giường
          // rèm: voan trắng hoặc vải màu, kéo từ hai bên
          float k1 = 0.10 + 0.42 * fract(s * 5.3) * step(fract(s * 3.1), 0.7), k2 = 0.08 + 0.40 * fract(s * 7.7) * step(fract(s * 11.3), 0.6), nep = 0.80 + 0.20 * sin(q.x * size.x * 34.0);
          float rem = max(step(q.x, k1), step(1.0 - k2, q.x)); vec3 mr = fract(vNha * 5.0) < 0.6 ? vec3(0.74, 0.72, 0.67) : (fract(vNha * 9.0) < 0.5 ? vec3(0.52, 0.42, 0.30) : vec3(0.36, 0.42, 0.46));
          vec3 ngay = mix(c * ao * 0.17, mr * nep * (0.34 + 0.22 * q.y), rem);
          kGlow = (mix(c * ao, mr * nep * 0.62, rem)) * (fract(s * 13.0) < 0.7 ? vec3(1.0, 0.74, 0.42) : vec3(0.82, 0.92, 1.0)) * step(0.01, vWinLit) * (0.7 + 0.7 * vWinLit);
          float f = pow(1.0 - abs(dot(ray, N)), 4.0); vec3 soi = reflect(ray, N), sky = min(troiMau(normalize(vec3(soi.x, abs(soi.y) + 0.06, soi.z)), 0.0) * (0.7 + 0.5 * f), vec3(0.95));
          vec3 am = fract(vNha * 3.0) < 0.45 ? vec3(0.80, 0.95, 1.0) : (fract(vNha * 3.0) < 0.75 ? vec3(0.86, 1.0, 0.93) : vec3(1.0, 0.92, 0.82)); // sắc kính: xanh dương, xanh lá, nâu
          diffuseColor.rgb = mix(ngay * am, sky * am, clamp(0.17 + 0.62 * f, 0.0, 0.9)) * (1.0 - 0.5 * smoothstep(0.12, 0.0, 1.0 - q.y));
        }`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += kGlow * uNight;');
  };
  m.customProgramCacheKey = () => 'ntKinh1';
  return m;
}
// Lan can: kính trong, kính mờ, song sắt hoặc tường xây thấp, tuỳ toà nhà
function makeLanCan() {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6, side: THREE.DoubleSide });
  m.userData.uShift = { value: 0 };
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uShift = m.userData.uShift; KIT_V(sh);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', KIT_F + '\nuniform float uShift;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        {
          float k = fract(vNha * 7.31), px = max(fwidth(vKp.x), fwidth(vKp.y)), ign = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))) + uShift); kRough = 0.0;
          if (k < 0.34) { if (ign > 0.36) discard; diffuseColor.rgb = vec3(0.10, 0.17, 0.16); kRough = -0.52; }
          else if (k < 0.52) { if (ign > 0.80) discard; diffuseColor.rgb = vec3(0.50, 0.56, 0.56); kRough = -0.35; }
          else if (k < 0.78) {
            float b = smoothstep(0.014 + px, 0.014 - px * 0.5, abs(fract(vKp.x / 0.13) - 0.5) * 0.13); b = max(b, smoothstep(0.022 + px, 0.022 - px * 0.5, min(abs(vKp.y - 0.27), abs(vKp.y - 0.92)))); b = mix(b, 0.30, smoothstep(0.03, 0.08, px));
            if (b < max(ign, 0.08)) discard; diffuseColor.rgb = k < 0.66 ? vec3(0.02) : vec3(0.42);
          } else diffuseColor.rgb *= 0.9 - 0.12 * kn(vKw.xy * 1.7 + vKw.z);
        }`).replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor = clamp(roughnessFactor + kRough, 0.05, 1.0);');
  };
  m.customProgramCacheKey = () => 'ntLanCan1';
  return m;
}
// Tường sơn / đá ốp: loang sơn, vệt nước mưa dưới gờ, mạch đá; da = 1: ốp đá theo tấm
function makeTuong(da) {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: da ? 0.55 : 0.86 });
  m.onBeforeCompile = (sh) => {
    KIT_V(sh);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', KIT_F).replace('#include <color_fragment>', `#include <color_fragment>
        {
          float u = vKw.x + vKw.z, y = vKw.y - 0.15, px = max(fwidth(u), fwidth(y)), n = kn(vec2(u, y) * 0.7 + vNha * 50.0) * 0.6 + kn(vec2(u, y) * 3.1) * 0.4; kRough = 0.0;
          ${da ? `vec2 o = vec2(vKp.x / 0.6, y / 0.4), i = floor(o), e = abs(fract(o) - 0.5); float mach = smoothstep(0.485 - px, 0.5, max(e.x, e.y * 1.01));
          float van = kn(vec2(u * 7.0, y * 2.4 + 3.0 * n)); diffuseColor.rgb *= (0.86 + 0.16 * kh(i + vNha * 31.0) + 0.14 * (van - 0.5)) * (1.0 - 0.45 * mach * (1.0 - smoothstep(0.02, 0.06, px))); kRough = 0.25 * van - 0.12;` : `
          float vet = smoothstep(0.52, 0.95, kn(vec2(u * 5.0 + vNha * 40.0, y * 0.4))), duoi = smoothstep(1.5, 0.0, 3.3 - vKp.y);
          diffuseColor.rgb *= 0.90 + 0.10 * n; diffuseColor.rgb *= 1.0 - 0.20 * vet * (0.35 + 0.65 * duoi) - 0.10 * smoothstep(0.25, 0.0, vKp.y);
          if (fract(vNha * 13.0) < 0.45 && abs(vKp.x) > 2.2) diffuseColor.rgb *= fract(vNha * 17.0) < 0.5 ? vec3(0.62, 0.60, 0.58) : vec3(0.72, 0.52, 0.40); // trụ sơn màu nhấn
          else if (fract(vNha * 13.0) > 0.75 && vKp.y < 0.24) diffuseColor.rgb *= vec3(0.58, 0.60, 0.62);`}
          diffuseColor.rgb *= mix(0.72, 1.0, smoothstep(0.0, 0.9 + 0.5 * n, y));
        }`).replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor = clamp(roughnessFactor + kRough, 0.05, 1.0);');
  };
  m.customProgramCacheKey = () => 'ntTuong1' + (da ? 'd' : 's');
  return m;
}

function hash01(n) {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
}

export async function buildNhaTrangHeroFacades({ loader, assets = null, parent, yPlaza = 0.15, them = [] }) {
  const group = new THREE.Group();
  group.name = 'NT_HeroFacades_3D';
  parent.add(group);

  const glbUrl = assetUrl('./assets/models/nt_shop_kit.glb');
  const [data, gltf, shopMat] = await Promise.all([
    fetch(assetUrl('./assets/data/nt_hero_facades.json')).then((r) => r.json()),
    assets
      ? assets.loadGLB(glbUrl)
      : new Promise((resolve, reject) => loader.load(glbUrl, resolve, undefined, reject)),
    makeShopPBRMaterial(assets),
  ]);

  if (!data?.bays?.length) return { group, bays: [], chiTiet: [], stats: {}, setNight() {} };
  const { bays, nha } = chiaNha([...data.bays, ...them]), chiTiet = nha.map((n) => chiTietNha(n, yPlaza));

  // Thu thập hình học từng mesh con theo tên trong nt_shop_kit.glb
  const geoByName = new Map();
  gltf.scene.updateMatrixWorld(true);
  gltf.scene.traverse((o) => {
    if (!o.isMesh) return;
    const g = o.geometry.clone();
    // Apply any local transforms from Blender export
    g.applyMatrix4(o.matrixWorld);
    geoByName.set(o.name, g);
  });
  // Giải phóng tài nguyên gốc không dùng của nt_shop_kit.glb (đã thay bằng vật liệu PBR KTX2 riêng)
  if (assets) assets.dispose(glbUrl);

  const mats = {
    shop: shopMat,
    glassUS: makeKinh(1.43, 0.19, 2.73),
    glassUH: makeKinh(2.23, 0.19, 2.93),
    balustrade: makeLanCan(),
    da: makeTuong(1),
    upper: makeTuong(0),
    dark: new THREE.MeshStandardMaterial({ color: 0x242930, roughness: 0.38, metalness: 0.72 }),
    sat: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.45, metalness: 0.45 }),
    awning: new THREE.MeshStandardMaterial({ color: 0xffffff, map: makeStripedAwningTex(), roughness: 0.74, side: THREE.DoubleSide }),
    ac: new THREE.MeshStandardMaterial({ color: 0xd8dad6, roughness: 0.52, metalness: 0.18 }),
    plant: hinhVaLa().mat,
  };
  { // hai chậu cây trước cửa: bụi lá thay cho khối tròn
    const bui = hinhVaLa().geo, D = new THREE.Object3D(), g = [-2, 2].map((x) => { D.position.set(x, 0.72, 0.47); D.rotation.set(0, x, 0); D.scale.set(0.34, 0.5, 0.34); D.updateMatrix(); return bui.clone().applyMatrix4(D.matrix); });
    geoByName.set('GC_Plant', mergeGeometries(g));
  }

  // Phân loại mảng instance: tầng trệt (Shop / Cafe) & tầng lầu (Shophouse / Hotel)
  const instGS = [];
  const instGC = [];
  const instUS = [];
  const instUH = [];

  for (let i = 0; i < bays.length; i++) {
    const [x, z, yaw, w, h, style, shopSlot, , id] = bays[i], N = nha[id];
    const sx = Math.max(0.78, Math.min(1.28, w / 5.0));
    const groundRec = { x, y: yPlaza, z, yaw, sx, shopSlot, N, winLit: 0, seed: i };
    if (style === 0) instGS.push(groundRec);
    else instGC.push(groundRec);

    if (h > 5.4) {
      const nFloors = Math.max(1, Math.round((h - 4.1) / 3.3));
      const maxF = style === 2 ? Math.min(7, nFloors) : Math.min(6, nFloors);
      const sy = Math.max(0.84, Math.min(1.18, (h - 4.1) / (maxF * 3.3)));
      for (let f = 0; f < maxF; f++) {
        const litRoll = hash01(i * 13.7 + f * 5.3);
        const winLit = litRoll > 0.62 ? (litRoll > 0.84 ? 0.90 : 0.45) : 0.0;
        const uRec = { x, y: yPlaza + 4.1 + f * 3.3 * sy, z, yaw, sx, sy, shopSlot: 0, N, winLit, seed: i * 17 + f };
        if (style === 2) instUH.push(uRec);
        else instUS.push(uRec);
      }
    }
  }

  const dummy = new THREE.Object3D();
  const col = new THREE.Color();

  // Trước đây 679 căn của cả thành phố được vẽ mỗi khung, kể cả sau lưng (~2,8 triệu tam giác tính cả lượt bóng).
  // Giờ chỉ xếp vào ảnh dữ liệu những căn trong tầm vẽ và trong khung nhìn (vật đổ bóng: thêm căn quanh xe).
  const parts = [];
  const buildIM = (name, records, mat, opts = {}) => {
    const srcGeo = geoByName.get(name);
    if (!srcGeo || !records.length) return null;
    const geo = srcGeo.clone();
    const n = records.length;
    if (opts.shopAttr) {
      const arr = new Float32Array(n);
      for (let i = 0; i < n; i++) arr[i] = records[i].shopSlot;
      geo.setAttribute('aShopSlot', new THREE.InstancedBufferAttribute(arr, 1));
    }
    if (opts.nha) {
      const arr = new Float32Array(n);
      for (let i = 0; i < n; i++) arr[i] = records[i].N.r;
      geo.setAttribute('aNha', new THREE.InstancedBufferAttribute(arr, 1));
    }
    if (opts.glassAttr) {
      const arr = new Float32Array(n);
      for (let i = 0; i < n; i++) arr[i] = records[i].winLit;
      geo.setAttribute('aWinLit', new THREE.InstancedBufferAttribute(arr, 1));
    }
    const im = new THREE.InstancedMesh(geo, mat, n);
    im.name = 'HF_' + name;
    for (let i = 0; i < n; i++) {
      const r = records[i];
      dummy.position.set(r.x, r.y, r.z);
      dummy.rotation.set(0, r.yaw, 0);
      dummy.scale.set(r.sx, r.sy || 1, 1);
      dummy.updateMatrix();
      im.setMatrixAt(i, dummy.matrix);
      if (opts.colorMode === 'awning') im.setColorAt(i, col.setHex(SHOP_STYLES.awningTints[Math.floor(hash01((r.N.ks ? r.N.id : r.seed) * 3.1) * SHOP_STYLES.awningTints.length)]));
      else if (opts.colorMode === 'la') im.setColorAt(i, col.setHSL(0.25 + 0.05 * hash01(r.seed), 0.42, 0.30));
      else if (opts.colorMode) im.setColorAt(i, col.setHex(r.N[opts.colorMode]));
    }
    im.frustumCulled = false; // tự lọc bên dưới
    im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    const src = [[im.instanceMatrix, im.instanceMatrix.array.slice(), 16]];
    if (im.instanceColor) src.push([im.instanceColor, im.instanceColor.array.slice(), 3]);
    for (const k of ['aShopSlot', 'aWinLit', 'aNha']) if (geo.attributes[k]) src.push([geo.attributes[k], geo.attributes[k].array.slice(), 1]);
    parts.push({ im, src, records, far: opts.far || 1e9, cast: !!opts.cast });
    im.castShadow = !!opts.cast;
    im.receiveShadow = true;
    im.layers.set(LAYER_MAIN_ONLY);
    group.add(im);
    return im;
  };

  // Ground Shop (style 0)
  buildIM('GS_ShopFront', instGS, mats.shop, { shopAttr: true, cast: false });
  buildIM('GS_Frame', instGS, mats.da, { colorMode: 'da', nha: true, cast: true });
  buildIM('GS_Trim', instGS, mats.dark, { cast: false, far: 140 });
  buildIM('GS_Awning', instGS, mats.awning, { colorMode: 'awning', cast: true });

  // Ground Cafe (style 1 & 2)
  buildIM('GC_ShopFront', instGC, mats.shop, { shopAttr: true, cast: false });
  buildIM('GC_Frame', instGC, mats.da, { colorMode: 'da', nha: true, cast: true });
  buildIM('GC_Trim', instGC, mats.dark, { cast: false, far: 140 });
  buildIM('GC_Awning', instGC, mats.awning, { colorMode: 'awning', cast: true });
  buildIM('GC_Plant', instGC, mats.plant, { colorMode: 'la', cast: false, far: 90 });

  // Upper Shophouse (style 0 & 1)
  buildIM('US_Wall', instUS, mats.upper, { colorMode: 'mau', nha: true, cast: true });
  buildIM('US_Glass', instUS, mats.glassUS, { glassAttr: true, nha: true, cast: false });
  buildIM('US_Metal', instUS, mats.sat, { colorMode: 'sat', cast: false, far: 160 });
  buildIM('US_AC', instUS, mats.ac, { cast: false, far: 120 });

  // Upper Coastal Hotel (style 2)
  buildIM('UH_Wall', instUH, mats.upper, { colorMode: 'mau', nha: true, cast: true });
  buildIM('UH_Glass', instUH, mats.glassUH, { glassAttr: true, nha: true, cast: false });
  buildIM('UH_Balustrade', instUH, mats.balustrade, { colorMode: 'mau', nha: true, cast: false, far: 260 });
  buildIM('UH_Metal', instUH, mats.sat, { colorMode: 'sat', cast: false, far: 160 });

  const bien = bienKhachSan(group, nha, chiTiet, LAYER_MAIN_ONLY);
  let range = 380, dirty = true, khung = 0;
  const last = new THREE.Vector3(1e9, 0, 0), lastDir = new THREE.Vector3(), dir = new THREE.Vector3(), fr = new THREE.Frustum(), pv = new THREE.Matrix4(), sp = new THREE.Sphere(new THREE.Vector3(), 5.5);
  const NEAR = 75; // m: trong khoảng này giữ cả căn ngoài khung nhìn, vì bóng của nó có thể đổ vào khung hình
  const update = (cam) => {
    cam.getWorldDirection(dir);
    mats.balustrade.userData.uShift.value = range >= 340 ? ((khung = (khung + 1) % 1024) * 0.61803) % 1 : 0;
    if (!dirty && last.distanceToSquared(cam.position) < 16 && lastDir.dot(dir) > 0.997) return;
    dirty = false; last.copy(cam.position); lastDir.copy(dir);
    // nới khung nhìn ~12° mỗi bên để không phải lọc lại liên tục khi xoay nhẹ
    const e = pv.copy(cam.projectionMatrix).elements; e[0] *= 0.76; e[5] *= 0.76; e[8] = e[9] = 0;
    fr.setFromProjectionMatrix(pv.multiply(cam.matrixWorldInverse));
    for (const p of parts) {
      const R = Math.min(range, p.far), R2 = R * R;
      let n = 0;
      for (let i = 0; i < p.records.length; i++) {
        const r = p.records[i], dx = r.x - cam.position.x, dz = r.z - cam.position.z, d2 = dx * dx + dz * dz;
        if (d2 > R2) continue;
        if (!(p.cast && d2 < NEAR * NEAR)) { sp.center.set(r.x, r.y + 2, r.z); if (!fr.intersectsSphere(sp)) continue; }
        if (n !== i || p.moved) for (const [at, a, k] of p.src) for (let j = 0, o = i * k, q = n * k; j < k; j++) at.array[q + j] = a[o + j];
        n++;
      }
      p.moved = true;
      p.im.count = n; p.im.visible = n > 0;
      for (const [at, , k] of p.src) { at.clearUpdateRanges(); at.addUpdateRange(0, n * k); at.needsUpdate = true; }
    }
  };

  return {
    group,
    update,
    setRange(r) { if (r !== range) { range = r; dirty = true; } },
    bays,
    chiTiet,
    stats: {
      nha: nha.length,
      bays: bays.length,
      groundShop: instGS.length,
      groundCafe: instGC.length,
      upperShophouse: instUS.length,
      upperHotel: instUH.length,
      corridors: data.counts,
    },
    setNight(isNight) {
      mats.shop.emissiveIntensity = isNight ? 1.15 : 0.0;
      mats.glassUS.userData.uNight.value = mats.glassUH.userData.uNight.value = isNight ? 1.0 : 0.0;
      if (bien) bien.material.emissiveIntensity = isNight ? 0.85 : 0.0;
    },
  };
}
