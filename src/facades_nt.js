import * as THREE from 'three';
import { LAYER_MAIN_ONLY } from './city_nt.js';
import { assetUrl } from './core/asset_versions.js';


// Hệ thống mặt tiền kiến trúc 3D mô-đun điêu khắc bằng Blender 5.3 (tools/city/build_shop_kit.py)
// Rải đúng tọa độ 1:1 mặt tiền nhà thật dọc Trần Phú (mặt Tây), Nguyễn Thiện Thuật, Hùng Vương, Lê Thánh Tôn.
// Toàn bộ dùng InstancedMesh (~16 draw call cho hàng nghìn tầng lầu & cửa hàng) → giữ mượt 60 FPS!

const SHOP_STYLES = {
  pastelWalls: [0xf2ecdf, 0xeee4ce, 0xe3e7e6, 0xdfdfe4, 0xf0e1d4, 0xe8e4d8, 0xdbe4ea, 0xefe6cc],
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

function makeBalconyGlassMaterial() {
  const uNight = { value: 0.0 };
  const m = new THREE.MeshPhysicalMaterial({
    color: 0x162b3d,
    roughness: 0.08,
    metalness: 0.25,
    clearcoat: 0.85,
    clearcoatRoughness: 0.08,
    envMapIntensity: 1.5,
  });
  m.userData.uNight = uNight;
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uNight = uNight;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aWinLit;\nvarying float vWinLit;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWinLit = aWinLit;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uNight;\nvarying float vWinLit;')
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        if (vWinLit > 0.01) {
          vec3 _roomCol = vWinLit > 0.65 ? vec3(0.80, 0.90, 1.0) : vec3(1.0, 0.78, 0.44);
          totalEmissiveRadiance += _roomCol * (0.48 + 0.35 * vWinLit) * uNight;
        }`
      );
  };
  m.customProgramCacheKey = () => 'ntBalconyGlass1';
  return m;
}

function hash01(n) {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
}

export async function buildNhaTrangHeroFacades({ loader, assets = null, parent, yPlaza = 0.15 }) {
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

  const bays = data?.bays || [];
  if (!bays.length) return { group, stats: {}, setNight() {} };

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
    glass: makeBalconyGlassMaterial(),
    balustrade: new THREE.MeshPhysicalMaterial({
      color: 0x102232,
      roughness: 0.08,
      metalness: 0.25,
      clearcoat: 1.0,
      clearcoatRoughness: 0.06,
      envMapIntensity: 1.5,
    }),
    stucco: new THREE.MeshStandardMaterial({ color: 0xe6e0d4, roughness: 0.84 }),
    woodstone: new THREE.MeshStandardMaterial({ color: 0xae8966, roughness: 0.76 }),
    upper: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.82 }),
    dark: new THREE.MeshStandardMaterial({ color: 0x242930, roughness: 0.38, metalness: 0.72 }),
    silver: new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.26, metalness: 0.86 }),
    awning: new THREE.MeshStandardMaterial({ color: 0xffffff, map: makeStripedAwningTex(), roughness: 0.74, side: THREE.DoubleSide }),
    ac: new THREE.MeshStandardMaterial({ color: 0xd8dad6, roughness: 0.52, metalness: 0.18 }),
    plant: new THREE.MeshStandardMaterial({ color: 0x3b7a36, roughness: 0.84 }),
  };

  // Phân loại mảng instance: tầng trệt (Shop / Cafe) & tầng lầu (Shophouse / Hotel)
  const instGS = [];
  const instGC = [];
  const instUS = [];
  const instUH = [];

  for (let i = 0; i < bays.length; i++) {
    const [x, z, yaw, w, h, style, shopSlot, colorIdx] = bays[i];
    const sx = Math.max(0.78, Math.min(1.28, w / 5.0));
    const groundRec = { x, y: yPlaza, z, yaw, sx, shopSlot, colorIdx, winLit: 0, seed: i };
    if (style === 0) instGS.push(groundRec);
    else instGC.push(groundRec);

    if (h > 5.4) {
      const nFloors = Math.max(1, Math.round((h - 4.1) / 3.3));
      const maxF = style === 2 ? Math.min(7, nFloors) : Math.min(6, nFloors);
      const sy = Math.max(0.84, Math.min(1.18, (h - 4.1) / (maxF * 3.3)));
      for (let f = 0; f < maxF; f++) {
        const litRoll = hash01(i * 13.7 + f * 5.3);
        const winLit = litRoll > 0.62 ? (litRoll > 0.84 ? 0.90 : 0.45) : 0.0;
        const uRec = { x, y: yPlaza + 4.1 + f * 3.3 * sy, z, yaw, sx, sy, shopSlot: 0, colorIdx, winLit, seed: i * 17 + f };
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
      if (opts.colorMode === 'wall') {
        col.setHex(SHOP_STYLES.pastelWalls[r.colorIdx % SHOP_STYLES.pastelWalls.length]);
        im.setColorAt(i, col);
      } else if (opts.colorMode === 'awning') {
        col.setHex(SHOP_STYLES.awningTints[Math.floor(hash01(r.seed * 3.1) * SHOP_STYLES.awningTints.length)]);
        im.setColorAt(i, col);
      }
    }
    im.frustumCulled = false; // tự lọc bên dưới
    im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    const src = [[im.instanceMatrix, im.instanceMatrix.array.slice(), 16]];
    if (im.instanceColor) src.push([im.instanceColor, im.instanceColor.array.slice(), 3]);
    for (const k of ['aShopSlot', 'aWinLit']) if (geo.attributes[k]) src.push([geo.attributes[k], geo.attributes[k].array.slice(), 1]);
    parts.push({ im, src, records, far: opts.far || 1e9, cast: !!opts.cast });
    im.castShadow = !!opts.cast;
    im.receiveShadow = true;
    im.layers.set(LAYER_MAIN_ONLY);
    group.add(im);
    return im;
  };

  // Ground Shop (style 0)
  buildIM('GS_ShopFront', instGS, mats.shop, { shopAttr: true, cast: false });
  buildIM('GS_Frame', instGS, mats.stucco, { cast: true });
  buildIM('GS_Trim', instGS, mats.dark, { cast: false, far: 140 });
  buildIM('GS_Awning', instGS, mats.awning, { colorMode: 'awning', cast: true });

  // Ground Cafe (style 1 & 2)
  buildIM('GC_ShopFront', instGC, mats.shop, { shopAttr: true, cast: false });
  buildIM('GC_Frame', instGC, mats.woodstone, { cast: true });
  buildIM('GC_Trim', instGC, mats.dark, { cast: false, far: 140 });
  buildIM('GC_Awning', instGC, mats.awning, { colorMode: 'awning', cast: true });
  buildIM('GC_Plant', instGC, mats.plant, { cast: false, far: 60 });

  // Upper Shophouse (style 0 & 1)
  buildIM('US_Wall', instUS, mats.upper, { colorMode: 'wall', cast: true });
  buildIM('US_Glass', instUS, mats.glass, { glassAttr: true, cast: false });
  buildIM('US_Metal', instUS, mats.dark, { cast: false, far: 160 });
  buildIM('US_AC', instUS, mats.ac, { cast: false, far: 120 });

  // Upper Coastal Hotel (style 2)
  buildIM('UH_Wall', instUH, mats.upper, { colorMode: 'wall', cast: true });
  buildIM('UH_Glass', instUH, mats.glass, { glassAttr: true, cast: false });
  buildIM('UH_Balustrade', instUH, mats.balustrade, { cast: false, far: 260 });
  buildIM('UH_Metal', instUH, mats.silver, { cast: false, far: 160 });

  let range = 380, dirty = true;
  const last = new THREE.Vector3(1e9, 0, 0), lastDir = new THREE.Vector3(), dir = new THREE.Vector3(), fr = new THREE.Frustum(), pv = new THREE.Matrix4(), sp = new THREE.Sphere(new THREE.Vector3(), 5.5);
  const NEAR = 75; // m: trong khoảng này giữ cả căn ngoài khung nhìn, vì bóng của nó có thể đổ vào khung hình
  const update = (cam) => {
    cam.getWorldDirection(dir);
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
    stats: {
      bays: bays.length,
      groundShop: instGS.length,
      groundCafe: instGC.length,
      upperShophouse: instUS.length,
      upperHotel: instUH.length,
      corridors: data.counts,
    },
    setNight(isNight) {
      mats.shop.emissiveIntensity = isNight ? 1.15 : 0.0;
      mats.glass.userData.uNight.value = isNight ? 1.0 : 0.0;
    },
  };
}
