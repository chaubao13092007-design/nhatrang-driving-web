import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { LAYER_MAIN_ONLY } from './city_nt.js?v=20261220audit1';

// Bảng màu & phong cách biển hiệu thật (từ tên thật OSM)
const SIGN_STYLES = {
  highlands:   { bg: '#6b1116', fg: '#ffffff', bd: '#d6a45b' },
  phuclong:    { bg: '#0c5933', fg: '#ffffff', bd: '#9fd3b6' },
  tch:         { bg: '#e87722', fg: '#1a1a1a', bd: '#ffffff' },
  trungnguyen: { bg: '#1e1916', fg: '#eab308', bd: '#a16207' },
  starbucks:   { bg: '#006241', fg: '#ffffff', bd: '#a7f3d0' },
  circlek:     { bg: '#d62828', fg: '#ffffff', bd: '#f77f00' },
  winmart:     { bg: '#b91c1c', fg: '#fde047', bd: '#ffffff' },
  gs25:        { bg: '#0072ce', fg: '#ffffff', bd: '#38bdf8' },
  bhx:         { bg: '#15803d', fg: '#fde047', bd: '#fef08a' },
  lottemart:   { bg: '#c8102e', fg: '#ffffff', bd: '#fde047' },
  vincom:      { bg: '#b91c1c', fg: '#ffffff', bd: '#facc15' },
  tgdd:        { bg: '#facc15', fg: '#111827', bd: '#111827' },
  fpt:         { bg: '#ea580c', fg: '#ffffff', bd: '#fef3c7' },
  dmx:         { bg: '#0369a1', fg: '#fde047', bd: '#ffffff' },
  vcb:         { bg: '#006a38', fg: '#ffffff', bd: '#86efac' },
  tcb:         { bg: '#b91c1c', fg: '#ffffff', bd: '#1f2937' },
  bidv:        { bg: '#005b5f', fg: '#facc15', bd: '#5eead4' },
  mb:          { bg: '#1d4ed8', fg: '#ffffff', bd: '#f87171' },
  agri:        { bg: '#881337', fg: '#ffffff', bd: '#fca5a5' },
  acb:         { bg: '#1e3a8a', fg: '#ffffff', bd: '#93c5fd' },
  sacom:       { bg: '#1e40af', fg: '#ffffff', bd: '#bfdbfe' },
  vietin:      { bg: '#0284c7', fg: '#ffffff', bd: '#f87171' },
  pharmacity:  { bg: '#0369a1', fg: '#ffffff', bd: '#7dd3fc' },
  longchau:    { bg: '#1e3a8a', fg: '#fde047', bd: '#60a5fa' },
  fastfood:    { bg: '#c8102e', fg: '#ffffff', bd: '#fde047' },
  supermarket: { bg: '#0f766e', fg: '#ffffff', bd: '#99f6e4' },
  mall:        { bg: '#991b1b', fg: '#ffffff', bd: '#fde68a' },
  pharmacy:    { bg: '#047857', fg: '#ffffff', bd: '#a7f3d0' },
  bank:        { bg: '#1e3a5f', fg: '#ffffff', bd: '#93c5fd' },
  hotel:       { bg: '#172554', fg: '#fde68a', bd: '#c8a951' },
  cafe:        { bg: '#3e2723', fg: '#fef3c7', bd: '#b08968' },
  food:        { bg: '#9a3412', fg: '#fef3c7', bd: '#fdba74' },
  hospital:    { bg: '#ffffff', fg: '#b91c1c', bd: '#0369a1' },
  school:      { bg: '#1e3a8a', fg: '#fde047', bd: '#ffffff' },
  religious:   { bg: '#7c2d12', fg: '#fef3c7', bd: '#facc15' },
  fashion:     { bg: '#1f2937', fg: '#f8fafc', bd: '#cbd5e1' },
  electronics: { bg: '#0f172a', fg: '#38bdf8', bd: '#64748b' },
  shop:        { bg: '#1e293b', fg: '#f8fafc', bd: '#94a3b8' },
  office:      { bg: '#0f172a', fg: '#e2e8f0', bd: '#38bdf8' },
  tourism:     { bg: '#0c4a6e', fg: '#fef08a', bd: '#7dd3fc' },
  landmark_gold: { bg: '#0f2547', fg: '#fde68a', bd: '#eab308' },
  landmark_red:  { bg: '#b91c1c', fg: '#ffffff', bd: '#fde047' },
  landmark_blue: { bg: '#0369a1', fg: '#ffffff', bd: '#bae6fd' },
  landmark_dark: { bg: '#0f172a', fg: '#f8fafc', bd: '#38bdf8' },
};

function makeSignAtlas(entries) {
  const cw = 256, ch = 64;
  const cols = 16;
  const rows = Math.max(1, Math.ceil(entries.length / cols));
  const canvas = document.createElement('canvas');
  canvas.width = cols * cw;
  canvas.height = rows * ch;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const uvMap = new Map();
  entries.forEach((e, i) => {
    const col = i % cols;
    const row = Math.floor(i / cols);
    const ox = col * cw;
    const oy = row * ch;
    const st = SIGN_STYLES[e.cat] || SIGN_STYLES.shop;

    ctx.fillStyle = st.bg;
    ctx.fillRect(ox + 2, oy + 2, cw - 4, ch - 4);
    ctx.strokeStyle = st.bd;
    ctx.lineWidth = 3;
    ctx.strokeRect(ox + 4, oy + 4, cw - 8, ch - 8);

    const txt = (e.text || '').toUpperCase();
    let fsize = 28;
    ctx.font = `700 ${fsize}px "Segoe UI", Arial, sans-serif`;
    while (fsize > 13 && ctx.measureText(txt).width > cw - 24) {
      fsize -= 1;
      ctx.font = `700 ${fsize}px "Segoe UI", Arial, sans-serif`;
    }
    ctx.fillStyle = st.fg;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(txt, ox + cw * 0.5, oy + ch * 0.53);

    // Three.js flipY=true default: canvas top = v=1
    const u0 = (ox + 2) / canvas.width;
    const u1 = (ox + cw - 2) / canvas.width;
    const v1 = 1 - (oy + 2) / canvas.height;
    const v0 = 1 - (oy + ch - 2) / canvas.height;
    uvMap.set(e.key, { u0, u1, v0, v1, bg: st.bg, bu: (ox + 6) / canvas.width, bv: 1 - (oy + 6) / canvas.height });
  });

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  return { tex, uvMap };
}

function makeBatcher() {
  const buckets = new Map();
  const qTmp = new THREE.Quaternion();
  const eTmp = new THREE.Euler();
  const mTmp = new THREE.Matrix4();
  const sTmp = new THREE.Vector3(1, 1, 1);
  const pTmp = new THREE.Vector3();

  return {
    add(mat, geo, x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1, castShadow = true) {
      const g = geo.index ? geo.toNonIndexed() : geo.clone();
      if (!g.attributes.normal) g.computeVertexNormals();
  // Xóa UV để merge đồng nhất khi trộn BoxGeometry & CylinderGeometry; shader kính dùng toạ độ thế giới!
      if (!g.attributes.uv) {
        const n = g.attributes.position.count;
        g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(n * 2), 2));
      }
      eTmp.set(rx, ry, rz, 'YXZ');
      qTmp.setFromEuler(eTmp);
      pTmp.set(x, y, z);
      sTmp.set(sx, sy, sz);
      mTmp.compose(pTmp, qTmp, sTmp);
      g.applyMatrix4(mTmp);
      geo.dispose(); // giải phóng ngay geometry nguồn
      let b = buckets.get(mat);
      if (!b) {
        b = { geos: [], castShadow: false };
        buckets.set(mat, b);
      }
      if (castShadow) b.castShadow = true;
      b.geos.push(g);
    },
    addBox(mat, w, h, d, x, y, z, ry = 0, castShadow = true) {
      this.add(mat, new THREE.BoxGeometry(w, h, d), x, y, z, 0, ry, 0, 1, 1, 1, castShadow);
    },
    build(parent, name = 'NT_Landmarks') {
      const grp = new THREE.Group();
      grp.name = name;
      let draws = 0;
      for (const [mat, b] of buckets) {
        if (!b.geos.length) continue;
        const merged = mergeGeometries(b.geos, false);
        b.geos.forEach((g) => g.dispose());
        if (!merged) continue;
        const m = new THREE.Mesh(merged, mat);
        m.castShadow = b.castShadow;
        m.receiveShadow = true;
        grp.add(m);
        draws++;
      }
      parent.add(grp);
      return { group: grp, draws };
    },
  };
}

function makeSignMeshBuilder(mat, name) {
  const pos = [], nor = [], uv = [], idx = [];
  const pushQuad = (px, py, pz, cy, sy, a, b, c, d, nx, ny, nz, uvs) => {
    const base = pos.length / 3;
    const pts = [a, b, c, d];
    const wnx = nx * cy + nz * sy;
    const wnz = -nx * sy + nz * cy;
    for (const p of pts) {
      pos.push(px + p[0] * cy + p[2] * sy, py + p[1], pz - p[0] * sy + p[2] * cy);
      nor.push(wnx, ny, wnz);
    }
    for (let k = 0; k < 4; k++) uv.push(uvs[k * 2], uvs[k * 2 + 1]);
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  };
  return {
    addPlate(px, py, pz, yaw, w, h, rect, doubleSided = true) {
      if (!rect) return;
      const hw = w * 0.5, hh = h * 0.5, hz = 0.08;
      const cy = Math.cos(yaw), sy = Math.sin(yaw);
      const { u0, u1, v0, v1 } = rect;
      pushQuad(px, py, pz, cy, sy, [-hw, -hh, hz], [hw, -hh, hz], [hw, hh, hz], [-hw, hh, hz], 0, 0, 1, [u0, v0, u1, v0, u1, v1, u0, v1]);
      if (doubleSided) {
        pushQuad(px, py, pz, cy, sy, [hw, -hh, -hz], [-hw, -hh, -hz], [-hw, hh, -hz], [hw, hh, -hz], 0, 0, -1, [u0, v0, u1, v0, u1, v1, u0, v1]);
      }
    },
    build(parent) {
      if (!idx.length) return null;
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      g.setIndex(idx);
      g.computeBoundingSphere();
      const mesh = new THREE.Mesh(g, mat);
      mesh.name = name;
      mesh.castShadow = false;
      mesh.layers.set(LAYER_MAIN_ONLY);
      parent.add(mesh);
      return mesh;
    },
  };
}

// Shader kính cao ốc theo toạ độ thế giới (0 UV, 0 texture, không sọc chéo ở mọi kích thước & độ cong!)
// Ban ngày: lưới kính xanh đại dương / bạc / đồng hiện đại. Ban đêm: ~32% ô phòng sáng ấm/trắng ngẫu nhiên như thật.
function makeTowerGlassMat(tintHex, emitScale, uNight, frameHex = 0xc2ccd6, mullW = 0.08) {
  const uniforms = {
    uNight: uNight || { value: 0.0 },
    uTint: { value: new THREE.Color(tintHex) },
    uFrame: { value: new THREE.Color(frameHex) },
    uMull: { value: mullW },
    uEmitScale: { value: emitScale },
  };
  const m = new THREE.MeshStandardMaterial({
    color: tintHex,
    roughness: 0.18,
    metalness: mullW > 0.15 ? 0.18 : 0.52,
  });
  m.userData.towerUniforms = uniforms;
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uNight = uniforms.uNight;
    sh.uniforms.uTint = uniforms.uTint;
    sh.uniforms.uFrame = uniforms.uFrame;
    sh.uniforms.uMull = uniforms.uMull;
    sh.uniforms.uEmitScale = uniforms.uEmitScale;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vTwWPos;\nvarying vec3 vTwRPos;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvec4 _tw = modelMatrix * vec4(transformed, 1.0);\nvTwWPos = _tw.xyz;\nvTwRPos = _tw.xyz - cameraPosition;');
    sh.fragmentShader = sh.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uNight;
        uniform vec3 uTint;
        uniform vec3 uFrame;
        uniform float uMull;
        uniform float uEmitScale;
        varying vec3 vTwWPos;
        varying vec3 vTwRPos;
        float twHash(vec2 p) {
          vec3 p3 = fract(vec3(p.xyx) * 0.1031);
          p3 += dot(p3, p3.yzx + 33.33);
          return fract((p3.x + p3.y) * p3.z);
        }`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        vec3 _twCr = cross(dFdx(vTwRPos), dFdy(vTwRPos));
        vec3 _twN = dot(_twCr, _twCr) > 1e-10 ? normalize(_twCr) : vec3(0.0, 1.0, 0.0);
        vec3 _twEmit = vec3(0.0);
        float _twFade = 1.0 - smoothstep(280.0, 1200.0, length(vTwRPos));
        if (abs(_twN.y) < 0.72) {
          bool _xDom = abs(_twN.x) > abs(_twN.z);
          float _tu = _xDom ? vTwWPos.z : vTwWPos.x;
          float _tv = vTwWPos.y;
          float _fx = fract(_tu / 3.2);
          float _fy = fract(_tv / 3.4);
          float _mull = step(_fx, uMull) + step(1.0 - uMull, _fx) + step(_fy, uMull + 0.05) + step(1.0 - (uMull + 0.02), _fy);
          float _cellId = twHash(vec2(floor(_tu / 3.2), floor(_tv / 3.4) + floor((_xDom ? vTwWPos.x : vTwWPos.z) * 0.05) * 31.0));
          // Chuyển sắc độ phản chiếu trời trên từng ô kính (hết cảm giác chấm bi đen trắng thô!)
          float _skyGrad = mix(0.76, 1.32, smoothstep(0.10, 0.92, _fy));
          vec3 _pane = mix(uTint * (0.82 + 0.28 * _cellId), vec3(0.46, 0.60, 0.74), 0.22 * _skyGrad * (1.0 - uNight));
          diffuseColor.rgb = mix(_pane, uFrame, clamp(_mull, 0.0, 1.0) * 0.88 * _twFade);
          float _lit = step(0.68, _cellId) * (1.0 - clamp(_mull, 0.0, 1.0));
          vec3 _roomCol = _cellId > 0.87 ? vec3(0.78, 0.90, 1.0) : vec3(1.0, 0.79, 0.44);
          _twEmit = _roomCol * _lit * uEmitScale * mix(0.35, 1.0, _twFade);
        }`
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        totalEmissiveRadiance += _twEmit * uNight;`
      );
  };
  m.customProgramCacheKey = () => 'ntTowerGlass1';
  return m;
}

function addLocalBoxCollider(RAPIER, world, cx, cy, cz, w, h, d, yaw) {
  const rb = world.createRigidBody(
    RAPIER.RigidBodyDesc.fixed()
      .setTranslation(cx, cy, cz)
      .setRotation({ x: 0, y: Math.sin(yaw * 0.5), z: 0, w: Math.cos(yaw * 0.5) })
  );
  world.createCollider(RAPIER.ColliderDesc.cuboid(w * 0.5, h * 0.5, d * 0.5), rb);
}

// Tạo vật liệu biển hiệu thật + hỗ trợ phát sáng ban đêm
export function buildNhaTrangLandmarksAndPois({ RAPIER, world, parent, data, uNight }) {
  if (!data) return { nightMats: [], draws: 0 };

  const group = new THREE.Group();
  group.name = 'NT_RealLandmarks_And_POIs';
  parent.add(group);

  // Vật liệu kiến trúc thực tế theo từng công trình biểu tượng
  const towerNightU = uNight || { value: 0.0 };
  const matStone = new THREE.MeshStandardMaterial({ color: 0xb2aba0, roughness: 0.88, flatShading: true });       // đá Nhà thờ Núi
  const matSlate = new THREE.MeshStandardMaterial({ color: 0x454e59, roughness: 0.80 });
  const matCham = new THREE.MeshStandardMaterial({ color: 0xb85c3a, roughness: 0.90, flatShading: true });        // gạch nung đỏ cam Tháp Bà Po Nagar
  const matChamDark = new THREE.MeshStandardMaterial({ color: 0x873e26, roughness: 0.92, flatShading: true });
  const matTempleGold = new THREE.MeshStandardMaterial({ color: 0xdab65a, roughness: 0.82 });                     // Chùa Long Sơn
  const matTempleRoof = new THREE.MeshStandardMaterial({ color: 0xa63a26, roughness: 0.78 });
  const matBuddhaWhite = new THREE.MeshStandardMaterial({ color: 0xf4f6f8, roughness: 0.62 });                    // Kim Thân Phật Tổ
  const matConcrete = new THREE.MeshStandardMaterial({ color: 0xcfd4d8, roughness: 0.86, flatShading: true });    // Chợ Đầm
  const matWhite = new THREE.MeshStandardMaterial({ color: 0xebedf0, roughness: 0.66 });
  const matCream = new THREE.MeshStandardMaterial({ color: 0xe3dac8, roughness: 0.74 });
  const matChampagne = new THREE.MeshStandardMaterial({ color: 0xd1c5b1, roughness: 0.58, metalness: 0.12 });
  const matRedBrand = new THREE.MeshStandardMaterial({ color: 0xc81f28, roughness: 0.45 });
  const matBlueBrand = new THREE.MeshStandardMaterial({ color: 0x0b528c, roughness: 0.42 });
  const matTealTrim = new THREE.MeshStandardMaterial({ color: 0x1e6078, roughness: 0.55 });
  const matGoldTrim = new THREE.MeshStandardMaterial({ color: 0xdcb45a, roughness: 0.32, metalness: 0.78 });
  const matGlassBlue = makeTowerGlassMat(0x214f73, 0.95, towerNightU);
  const matGlassSilver = makeTowerGlassMat(0x3f5f75, 0.88, towerNightU);
  const matGlassBronze = makeTowerGlassMat(0x323b45, 0.92, towerNightU);
  // Mường Thanh Luxury ngoài đời (theo video TikTok): lưới bê tông trắng sáng + ô cửa tối + LED đỏ góc tầng + cánh chim vàng đỉnh tháp
  const matMtGrid = makeTowerGlassMat(0x21394f, 0.85, towerNightU, 0xe8edf2, 0.16);
  const matPanoGlass = makeTowerGlassMat(0x162d42, 0.92, towerNightU, 0xdfe6ee, 0.10);
  const matPoolWater = new THREE.MeshStandardMaterial({ color: 0x0ea5b7, roughness: 0.14, metalness: 0.24 });
  const matTerracotta = new THREE.MeshStandardMaterial({ color: 0x9c422c, roughness: 0.78 });
  const matColonialWall = new THREE.MeshStandardMaterial({ color: 0xeadcc0, roughness: 0.72 });
  const matGlowCyan = new THREE.MeshStandardMaterial({ color: 0xe0f2fe, emissive: 0x38bdf8, emissiveIntensity: 0.85, roughness: 0.25 });
  const matGlowViolet = new THREE.MeshStandardMaterial({ color: 0xe9d5ff, emissive: 0x8b5cf6, emissiveIntensity: 0.65, roughness: 0.25 });
  const matGlowRed = new THREE.MeshStandardMaterial({ color: 0xfecaca, emissive: 0xef4444, emissiveIntensity: 0.72, roughness: 0.28 });
  const matGlowEmerald = new THREE.MeshStandardMaterial({ color: 0xd1fae5, emissive: 0x10b981, emissiveIntensity: 0.72, roughness: 0.28 });
  const matGlowWarm = new THREE.MeshStandardMaterial({ color: 0xfef3c7, emissive: 0xf59e0b, emissiveIntensity: 0.65, roughness: 0.3 });
  const matParkLawn = new THREE.MeshStandardMaterial({ color: 0x3f6b33, roughness: 0.95 });
  const matFoliage = new THREE.MeshStandardMaterial({ color: 0x264c24, roughness: 0.92, flatShading: true });
  const matTrunk = new THREE.MeshStandardMaterial({ color: 0x4c3626, roughness: 0.95 });
  const matBoatBlue = new THREE.MeshStandardMaterial({ color: 0x1e5c8c, roughness: 0.78 });

  const nightMats = [matGlassBlue, matGlassSilver, matGlassBronze, matMtGrid, matPanoGlass, matGlowCyan, matGlowViolet, matGlowRed, matGlowEmerald, matGlowWarm];
  const B = makeBatcher();

  // Danh sách toàn bộ biển hiệu thật: biển POI OSM + biển tên toà nhà biểu tượng
  const signEntries = [];
  const poiKey = (i) => `poi_${i}`;
  (data.pois || []).forEach((p, i) => {
    signEntries.push({ key: poiKey(i), text: p[4], cat: p[5] });
  });
  const lmSignMeta = [
    ['lm_mt', 'MƯỜNG THANH LUXURY', 'landmark_gold'],
    ['lm_pano', 'PANORAMA', 'landmark_dark'],
    ['lm_havana', 'HAVANA', 'landmark_gold'],
    ['lm_citi', 'CITADINES BAYFRONT', 'landmark_red'],
    ['lm_sher', 'SHERATON', 'landmark_blue'],
    ['lm_ic', 'INTERCONTINENTAL', 'landmark_gold'],
    ['lm_ntc', 'NHA TRANG CENTER', 'landmark_blue'],
    ['lm_vp', 'VINPEARL BEACHFRONT', 'landmark_gold'],
    ['lm_vc', 'VINCOM PLAZA', 'landmark_red'],
    ['lm_lm', 'LOTTE MART', 'landmark_red'],
    ['lm_cd', 'CHỢ ĐẦM', 'landmark_red'],
    ['lm_vinpearl_hill', 'VINPEARL', 'landmark_dark'],
    ['lm_novotel', 'NOVOTEL', 'landmark_blue'],
    ['lm_starcity', 'STARCITY', 'landmark_gold'],
    ['lm_costa', 'THE COSTA', 'landmark_gold'],
    ['lm_lodge', 'NHA TRANG LODGE', 'landmark_blue'],
    ['lm_lotte_cin', 'LOTTE CINEMA', 'landmark_red'],
    ['lm_winmart', 'WINMART', 'landmark_red'],
    ['lm_phuclong', 'PHÚC LONG', 'phuclong'],
  ];
  lmSignMeta.forEach(([key, text, cat]) => signEntries.push({ key, text, cat }));

  const atlas = makeSignAtlas(signEntries);
  const signMat = new THREE.MeshStandardMaterial({
    map: atlas.tex,
    roughness: 0.45,
    emissive: 0xffffff,
    emissiveMap: atlas.tex,
    emissiveIntensity: 0.14,
  });
  nightMats.push(signMat);

  const poiSigns = makeSignMeshBuilder(signMat, 'NT_RealPOISigns');
  const lmSigns = makeSignMeshBuilder(signMat, 'NT_LandmarkSigns');

  // Helper chuyển toạ độ cục bộ (lx, ly, lz) theo (cx, cz, yaw)
  const addLM = (lm) => {
    const { x: cx, z: cz, w, d, yaw, h, style } = lm;
    const cy = Math.cos(yaw), sy = Math.sin(yaw);
    const toW = (lx, lz) => [cx + lx * cy + lz * sy, cz - lx * sy + lz * cy];
    const addM = (mat, geo, lx, ly, lz, rx = 0, ry = 0, rz = 0, sx = 1, sy_ = 1, sz = 1, sh = true) => {
      const [wx, wz] = toW(lx, lz);
      B.add(mat, geo, wx, ly, wz, rx, yaw + ry, rz, sx, sy_, sz, sh);
    };
    const addBox = (mat, bw, bh, bd, lx, ly, lz, ry = 0, sh = true) => {
      addM(mat, new THREE.BoxGeometry(bw, bh, bd), lx, ly, lz, 0, ry, 0, 1, 1, 1, sh);
    };
    const addSign = (key, lx, ly, lz, ry, sw, sh, dbl = false) => {
      const [wx, wz] = toW(lx, lz);
      lmSigns.addPlate(wx, ly, wz, yaw + ry, sw, sh, atlas.uvMap.get(key), dbl);
    };
    // Tìm mặt cục bộ hướng về phía Đông (+X thế giới = nhìn thẳng ra đường biển Trần Phú!)
    const eastDir = () => {
      const dirs = [
        [1, 0, Math.PI * 0.5],
        [-1, 0, -Math.PI * 0.5],
        [0, 1, 0],
        [0, -1, Math.PI],
      ];
      let best = dirs[0], bestDot = -999;
      for (const dd of dirs) {
        const dot = dd[0] * cy + dd[1] * sy;
        if (dot > bestDot) { bestDot = dot; best = dd; }
      }
      return best; // [ex, ez, ery]
    };
    const y0 = 0.15;

    if (style === 'cathedral') {
      // Nhà thờ Chính tòa Nha Trang (Nhà thờ Núi — Gothic đá xám, tháp chuông 38 m)
      addBox(matStone, w + 4, 2.8, d + 4, 0, y0 + 1.4, 0); // nền đồi đá cao
      const naveW = Math.min(w, 34), naveD = Math.min(d, 16);
      addBox(matStone, naveW, 13.0, naveD, 0, y0 + 2.8 + 6.5, 0);
      // Mái dốc Gothic xoay đúng trục thân nhà thờ
      const roofGeo = new THREE.CylinderGeometry(0.1, naveD * 0.72, naveW + 0.8, 4);
      roofGeo.rotateY(Math.PI * 0.25);
      roofGeo.rotateZ(Math.PI * 0.5);
      addM(matSlate, roofGeo, 0, y0 + 2.8 + 15.8, 0, 0, 0, 0, 1, 1, 1);
      // Tháp chuông chính vươn 38 m + chóp & thánh giá
      addBox(matStone, 8.2, 24.0, 8.2, -naveW * 0.44, y0 + 2.8 + 12.0, 0);
      addBox(matStone, 6.2, 7.5, 6.2, -naveW * 0.44, y0 + 2.8 + 27.5, 0);
      addBox(matGlowWarm, 3.0, 3.0, 8.4, -naveW * 0.44, y0 + 2.8 + 19.5, 0, 0, false); // đồng hồ hai bên
      addBox(matGoldTrim, 0.45, 5.2, 0.45, -naveW * 0.44, y0 + 2.8 + 33.8, 0, 0, false);
      addBox(matGoldTrim, 2.4, 0.42, 0.42, -naveW * 0.44, y0 + 2.8 + 34.8, 0, 0, false);
      // Hàng cột đá / buttress & cửa vòm kính màu
      for (let i = -2; i <= 2; i++) {
        addBox(matStone, 1.1, 13.5, naveD + 1.1, i * 6.0, y0 + 2.8 + 6.75, 0, 0, false);
        addBox(matGlassBlue, 2.2, 6.2, naveD + 0.3, i * 6.0 + 3.0, y0 + 2.8 + 6.8, 0, 0, false);
      }
      addLocalBoxCollider(RAPIER, world, cx, y0 + 10, cz, naveW, 20, naveD, yaw);

    } else if (style === 'ponagar') {
      // Tháp Bà Po Nagar (gạch nung Chăm đỏ cam nằm giữa đồi cây xanh rậm ven bờ bắc Sông Cái — đúng video TikTok!)
      addBox(matParkLawn, 68, 1.4, 56, 0, y0 + 0.7, 0, 0, false);
      addBox(matChamDark, 38, 2.4, 28, 0, y0 + 1.8, 0);
      // Mandapa (nhà cột gạch phía đông)
      addBox(matCham, 14, 1.4, 20, 14, y0 + 1.3, 0);
      for (let ix = -1; ix <= 1; ix++) {
        for (let iz = -2; iz <= 2; iz++) {
          addBox(matCham, 1.0, 5.2, 1.0, 14 + ix * 4.5, y0 + 2.0 + 2.6, iz * 4.0, 0, false);
        }
      }
      const addChamTower = (tx, tz, bw, th) => {
        addBox(matCham, bw, th * 0.56, bw, tx, y0 + 3.0 + th * 0.28, tz);
        addBox(matChamDark, bw + 0.8, 1.2, bw + 0.8, tx, y0 + 3.0 + th * 0.56, tz, 0, false);
        addBox(matCham, bw * 0.78, th * 0.19, bw * 0.78, tx, y0 + 3.0 + th * 0.65, tz);
        addBox(matCham, bw * 0.54, th * 0.14, bw * 0.54, tx, y0 + 3.0 + th * 0.81, tz);
        addBox(matCham, bw * 0.30, th * 0.12, bw * 0.30, tx, y0 + 3.0 + th * 0.93, tz);
        addBox(matChamDark, bw + 0.3, th * 0.30, bw * 0.28, tx, y0 + 3.0 + th * 0.18, tz, 0, false);
      };
      addChamTower(-5, -2, 8.8, 22.8);  // Tháp Chính Po Nagar (23 m)
      addChamTower(-6, 9, 6.2, 14.5);   // Tháp Nam
      addChamTower(-11, -10, 5.8, 12.2);// Tháp Tây Bắc
      addChamTower(4, -9, 4.6, 10.2);   // Tháp Đông Nam
      // Vành cây xanh rậm rạp bao quanh đồi tháp (như clip flycam Po Nagar)
      for (let i = 0; i < 24; i++) {
        const a = (i / 24) * Math.PI * 2;
        const rr = 22.0 + (i % 3) * 4.2;
        const tx = Math.cos(a) * rr * 1.12;
        const tz = Math.sin(a) * rr * 0.88;
        const sc = 0.85 + (i % 4) * 0.18;
        addM(matTrunk, new THREE.CylinderGeometry(0.28, 0.42, 4.2 * sc, 5), tx, y0 + 1.4 + 2.1 * sc, tz, 0, 0, 0, 1, 1, 1, false);
        addM(matFoliage, new THREE.DodecahedronGeometry(3.8 * sc, 0), tx, y0 + 1.4 + 5.2 * sc, tz, 0, i * 0.9, 0, 1.1, 0.88, 1.1, false);
      }
      addLocalBoxCollider(RAPIER, world, cx, y0 + 6, cz, 32, 12, 24, yaw);

    } else if (style === 'longson') {
      // Chùa Long Sơn (mái cong ngói đỏ + tường vàng) & Kim Thân Phật Tổ trắng khổng lồ (24 m)
      addBox(matTempleGold, 22, 6.8, 15, 0, y0 + 3.4, 0);
      addBox(matTempleRoof, 26, 2.0, 19, 0, y0 + 7.4, 0);
      addBox(matTempleRoof, 20, 2.4, 13, 0, y0 + 9.4, 0);
      addBox(matGoldTrim, 18, 0.5, 0.6, 0, y0 + 10.8, 0, 0, false);
      // Tượng Phật trắng khổng lồ (Kim Thân Phật Tổ) trên đài sen phía sau đồi
      const bx = 0, bz = -36, by = y0 + 7.0;
      addBox(matConcrete, 22, 7.0, 22, bx, y0 + 3.5, bz); // gò đồi Trại Thủy
      addM(matBuddhaWhite, new THREE.CylinderGeometry(5.6, 6.8, 6.2, 14), bx, by + 3.1, bz); // đài sen
      addM(matBuddhaWhite, new THREE.SphereGeometry(5.8, 14, 10), bx, by + 8.5, bz, 0, 0, 0, 1.15, 0.58, 0.95); // chân kiết già
      addM(matBuddhaWhite, new THREE.CylinderGeometry(2.6, 4.2, 8.2, 12), bx, by + 13.5, bz); // thân tượng
      addM(matBuddhaWhite, new THREE.SphereGeometry(2.3, 14, 12), bx, by + 19.6, bz); // đầu tượng
      addM(matBuddhaWhite, new THREE.SphereGeometry(1.1, 10, 8), bx, by + 22.1, bz); // nhục kế
      addM(matGoldTrim, new THREE.TorusGeometry(3.4, 0.26, 8, 20), bx, by + 19.6, bz + 2.8, 0, 0, 0, 1, 1, 1, false);
      addLocalBoxCollider(RAPIER, world, cx, y0 + 4, cz, 22, 8, 15, yaw);

    } else if (style === 'chodam') {
      // Chợ Đầm: mái tròn bê tông xếp ly hình hoa sen nở (đường kính ~64 m)
      const rad = Math.min(34, Math.max(24, Math.min(w, d) * 0.36));
      addM(matConcrete, new THREE.CylinderGeometry(rad * 0.86, rad * 0.90, 9.2, 24), 0, y0 + 4.6, 0);
      addM(matTealTrim, new THREE.CylinderGeometry(rad * 0.92, rad * 0.92, 1.6, 24), 0, y0 + 8.8, 0, 0, 0, 0, 1, 1, 1, false);
      // Vành cánh sen xếp ly xoè ra ngoài
      addM(matWhite, new THREE.CylinderGeometry(rad * 1.06, rad * 0.78, 3.8, 24), 0, y0 + 11.1, 0);
      // Vành đỉnh chóp tròn thông gió giữa mái Chợ Đầm
      addM(matConcrete, new THREE.CylinderGeometry(rad * 0.25, rad * 0.98, 3.6, 24), 0, y0 + 14.2, 0);
      addM(matWhite, new THREE.CylinderGeometry(rad * 0.20, rad * 0.22, 2.2, 16), 0, y0 + 16.5, 0, 0, 0, 0, 1, 1, 1, false);
      // Các múi gân mái nổi tạo hiệu ứng bê tông xếp ly đặc trưng Chợ Đầm
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * Math.PI * 2;
        addBox(matWhite, 0.9, 4.4, rad * 0.42, Math.sin(a) * rad * 0.74, y0 + 12.2, Math.cos(a) * rad * 0.74, a, false);
      }
      addSign('lm_cd', 0, y0 + 9.2, rad * 0.96, 0, 11.5, 2.8, false);
      addSign('lm_cd', 0, y0 + 9.2, -rad * 0.96, Math.PI, 11.5, 2.8, false);
      addLocalBoxCollider(RAPIER, world, cx, y0 + 6, cz, rad * 1.6, 12, rad * 1.6, yaw);

    } else if (style === 'panorama') {
      // Panorama Nha Trang (chuẩn video @nhadatkhanhhoa): khối đế xám than + kính xanh đen sâu & ban công trắng thanh thoát + hồ bơi vô cực xanh ngọc + giàn lam mái cong mảnh!
      const rx = Math.max(16, w * 0.42), rz = Math.max(12, d * 0.44);
      addM(matSlate, new THREE.CylinderGeometry(rx * 1.06, rx * 1.08, 16, 28), 0, y0 + 8, 0, 0, 0, 0, 1, 1, rz / rx);
      addM(matPanoGlass, new THREE.CylinderGeometry(rx * 0.94, rx * 0.96, h - 18, 28), 0, y0 + 16 + (h - 18) * 0.5, 0, 0, 0, 0, 1, 1, rz / rx, false);
      // Dải sàn ban công trắng sắc nét dọc thân tháp
      for (let fy = 22; fy < h - 4; fy += 6.8) {
        addM(matWhite, new THREE.CylinderGeometry(rx * 0.99, rx * 0.99, 0.55, 28), 0, y0 + fy, 0, 0, 0, 0, 1, 1, rz / rx, false);
      }
      // Sân thượng + hồ bơi vô cực xanh ngọc bích thật (không còn vòng tím/xanh lòe loẹt & bỏ biển hộp đen!)
      addM(matWhite, new THREE.CylinderGeometry(rx * 1.01, rx * 0.98, 2.6, 28), 0, y0 + h - 1.3, 0, 0, 0, 0, 1, 1, rz / rx, false);
      addM(matPoolWater, new THREE.CylinderGeometry(rx * 0.78, rx * 0.78, 0.45, 24), 0, y0 + h + 0.12, 0, 0, 0, 0, 1, 1, rz / rx, false);
      // Giàn lam trắng cong mở thanh mảnh đặc trưng đỉnh Panorama
      addM(matWhite, new THREE.TorusGeometry(rx * 0.97, 0.28, 8, 32), 0, y0 + h + 4.2, 0, Math.PI * 0.5, 0, 0, 1, rz / rx, 1, false);
      for (let i = 0; i < 18; i++) {
        const a = (i / 18) * Math.PI * 2;
        addBox(matWhite, 0.36, 4.4, 0.36, Math.cos(a) * rx * 0.97, y0 + h + 2.1, Math.sin(a) * rz * 0.97, 0, false);
      }
      // 2 tum kỹ thuật gọn tinh tế trên mái
      addBox(matWhite, 7.5, 4.8, 6.2, -rx * 0.26, y0 + h + 2.4, -rz * 0.14, 0, false);
      addBox(matWhite, 5.8, 3.8, 5.0, rx * 0.22, y0 + h + 1.9, rz * 0.08, 0, false);
      addSign('lm_pano', rx + 0.5, y0 + 11.5, 0, Math.PI * 0.5, 13.5, 2.8, false);
      addLocalBoxCollider(RAPIER, world, cx, y0 + 20, cz, rx * 1.9, 40, rz * 1.9, yaw);

    } else if (style === 'muongthanh') {
      // Mường Thanh Luxury: 48 tầng (166,1 m), chuẩn video TikTok: lưới bê tông TRẮNG SÁNG + ô cửa tối + LED đỏ ngang góc + cánh chim vàng đỉnh tháp!
      const tw = Math.max(24, w * 0.78), td = Math.max(18, d * 0.74);
      addBox(matSlate, w * 0.95, 15, d * 0.92, 0, y0 + 7.5, 0); // khối đế tối
      addBox(matMtGrid, tw, h - 21, td, 0, y0 + 15 + (h - 21) * 0.5, 0, 0, false);
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          addBox(matWhite, 3.2, h - 18, 3.2, sx * (tw * 0.48), y0 + 15 + (h - 21) * 0.5, sz * (td * 0.48), 0, false);
        }
      }
      // Dải LED đỏ ngang nổi bật ở viền tầng ban đêm
      for (let fy = 26; fy < h - 10; fy += 18) {
        addBox(matGlowRed, tw + 0.9, 0.75, td + 0.9, 0, y0 + fy, 0, 0, false);
      }
      addBox(matWhite, tw + 2.4, 7.5, td + 2.4, 0, y0 + h - 3.8, 0, 0, false);
      // Biểu tượng cánh chim Mường Thanh phát sáng vàng cam xoè lên trên đỉnh tháp (xoay trục Z!)
      addM(matGlowWarm, new THREE.BoxGeometry(7.2, 2.0, 1.5), -4.2, y0 + h + 3.6, td * 0.35, 0, 0, -0.52, 1, 1, 1, false);
      addM(matGlowWarm, new THREE.BoxGeometry(7.2, 2.0, 1.5), 4.2, y0 + h + 3.6, td * 0.35, 0, 0, 0.52, 1, 1, 1, false);
      addM(matGlowWarm, new THREE.BoxGeometry(7.2, 2.0, 1.5), tw * 0.35, y0 + h + 3.6, -4.2, 0.52, Math.PI * 0.5, 0, 1, 1, 1, false);
      addM(matGlowWarm, new THREE.BoxGeometry(7.2, 2.0, 1.5), tw * 0.35, y0 + h + 3.6, 4.2, -0.52, Math.PI * 0.5, 0, 1, 1, 1, false);
      addSign('lm_mt', tw * 0.52 + 0.4, y0 + h - 3.8, 0, Math.PI * 0.5, 22, 4.6, false);
      addSign('lm_mt', 0, y0 + 12.0, d * 0.48, 0, 18, 3.8, false);
      addLocalBoxCollider(RAPIER, world, cx, y0 + 25, cz, w * 0.95, 50, d * 0.92, yaw);

    } else if (style === 'havana') {
      // Havana Nha Trang: tháp 41 tầng (146 m) + dải LED dọc xanh cyan (đúng video TikTok đêm)
      const tw = Math.max(24, w * 0.74), td = Math.max(18, d * 0.72);
      addBox(matChampagne, w * 0.94, 15, d * 0.92, 0, y0 + 7.5, 0);
      addBox(matGlassSilver, tw, h - 24, td, 0, y0 + 15 + (h - 24) * 0.5, 0, 0, false);
      addBox(matChampagne, tw * 0.25, h - 16, td + 1.4, 0, y0 + 15 + (h - 24) * 0.5, 0, 0, false);
      addBox(matGlowCyan, 1.4, h - 20, 1.4, tw * 0.50 + 0.3, y0 + 15 + (h - 20) * 0.5, td * 0.44, 0, false);
      addBox(matWhite, tw * 0.88, 9.0, td * 0.88, 0, y0 + h - 4.5, 0, 0, false);
      addM(matGlowWarm, new THREE.CylinderGeometry(tw * 0.36, tw * 0.42, 2.2, 16), 0, y0 + h + 0.8, 0, 0, 0, 0, 1, 1, 1, false);
      addSign('lm_havana', tw * 0.52 + 0.4, y0 + h - 4.5, 0, Math.PI * 0.5, 18, 4.0, false);
      addSign('lm_havana', 0, y0 + 12.0, d * 0.48, 0, 14, 3.2, false);
      addLocalBoxCollider(RAPIER, world, cx, y0 + 22, cz, w * 0.94, 44, d * 0.92, yaw);

    } else if (style === 'sheraton') {
      // Sheraton Nha Trang: 30 tầng (~115,1 m), mặt kính + dải đèn viền tầng vàng ấm
      const tw = Math.max(28, w * 0.82), td = Math.max(18, d * 0.68);
      addBox(matCream, w * 0.94, 14, d * 0.90, 0, y0 + 7, 0);
      addBox(matGlassSilver, tw, h - 18, td, 0, y0 + 14 + (h - 18) * 0.5, 0, 0, false);
      for (let fy = 22; fy < h - 8; fy += 10.5) {
        addBox(matWhite, tw + 0.9, 1.0, td + 0.9, 0, y0 + fy, 0, 0, false);
        addBox(matGlowWarm, tw + 1.1, 0.35, td + 1.1, 0, y0 + fy - 0.55, 0, 0, false);
      }
      addBox(matBlueBrand, tw + 2.2, 4.8, td + 2.2, 0, y0 + h - 2.4, 0, 0, false);
      addSign('lm_sher', tw * 0.52 + 0.4, y0 + h - 2.4, 0, Math.PI * 0.5, 18, 3.8, false);
      addSign('lm_sher', 0, y0 + 11.0, d * 0.48, 0, 15, 3.2, false);
      addLocalBoxCollider(RAPIER, world, cx, y0 + 20, cz, w * 0.94, 40, d * 0.90, yaw);

    } else if (style === 'intercon') {
      // InterContinental Nha Trang: 19 tầng (74 m), viền ban công sáng vàng ấm sang trọng
      const tw = Math.max(28, w * 0.84), td = Math.max(18, d * 0.72);
      addBox(matCream, w * 0.95, 14, d * 0.92, 0, y0 + 7, 0);
      addBox(matGlassBronze, tw, h - 18, td, 0, y0 + 14 + (h - 18) * 0.5, 0, 0, false);
      for (let fy = 18; fy < h - 4; fy += 6.2) {
        addBox(matWhite, tw + 1.3, 1.0, td + 1.3, 0, y0 + fy, 0, 0, false);
        addBox(matGlowWarm, tw + 1.45, 0.32, td + 1.45, 0, y0 + fy - 0.5, 0, 0, false);
      }
      addBox(matGoldTrim, tw + 1.8, 2.0, td + 1.8, 0, y0 + h - 1.0, 0, 0, false);
      addSign('lm_ic', tw * 0.52 + 0.4, y0 + h - 4.0, 0, Math.PI * 0.5, 20, 3.8, false);
      addSign('lm_ic', 0, y0 + 11.5, d * 0.48, 0, 16, 3.2, false);
      addLocalBoxCollider(RAPIER, world, cx, y0 + 18, cz, w * 0.95, 36, d * 0.92, yaw);

    } else if (style === 'citadines') {
      // Citadines Bayfront: 22 tầng (78 m), ban công ngang sáng vàng ấm + biển đỏ trên đỉnh
      const tw = Math.max(26, w * 0.82), td = Math.max(18, d * 0.74);
      addBox(matCream, w * 0.94, 13, d * 0.92, 0, y0 + 6.5, 0);
      addBox(matGlassBlue, tw, h - 17, td, 0, y0 + 13 + (h - 17) * 0.5, 0, 0, false);
      for (let fy = 18; fy < h - 4; fy += 5.8) {
        addBox(matWhite, tw + 1.1, 0.9, td + 1.1, 0, y0 + fy, 0, 0, false);
        addBox(matGlowWarm, tw + 1.25, 0.30, td + 1.25, 0, y0 + fy - 0.45, 0, 0, false);
      }
      addBox(matRedBrand, tw * 0.92, 3.4, td * 0.92, 0, y0 + h - 1.8, 0, 0, false);
      addSign('lm_citi', tw * 0.52 + 0.4, y0 + h - 1.8, 0, Math.PI * 0.5, 19, 3.6, false);
      addLocalBoxCollider(RAPIER, world, cx, y0 + 18, cz, w * 0.94, 36, d * 0.92, yaw);

    } else if (style === 'ntcenter') {
      // Nha Trang Center: khối đế TTTM kính lớn 4 tầng + tháp đôi 19 tầng
      addBox(matGlassBlue, w * 0.94, 16, d * 0.92, 0, y0 + 8, 0);
      addBox(matWhite, w * 0.96, 1.8, d * 0.94, 0, y0 + 16.5, 0, 0, false);
      addBox(matGlassSilver, w * 0.34, h - 18, d * 0.76, -w * 0.24, y0 + 16 + (h - 18) * 0.5, 0, 0, false);
      addBox(matGlassSilver, w * 0.34, h - 18, d * 0.76, w * 0.24, y0 + 16 + (h - 18) * 0.5, 0, 0, false);
      addBox(matWhite, w * 0.36, 3.2, d * 0.78, -w * 0.24, y0 + h - 1.6, 0, 0, false);
      addBox(matWhite, w * 0.36, 3.2, d * 0.78, w * 0.24, y0 + h - 1.6, 0, 0, false);
      addSign('lm_ntc', w * 0.50 + 0.4, y0 + 13.5, 0, Math.PI * 0.5, 22, 3.8, false);
      addSign('lm_ntc', 0, y0 + 13.5, d * 0.48, 0, 20, 3.8, false);
      addLocalBoxCollider(RAPIER, world, cx, y0 + 16, cz, w * 0.94, 32, d * 0.92, yaw);

    } else if (style === 'vinpearl') {
      // Vinpearl Beachfront (78–80 Trần Phú): khối đế Vincom tối + viền LED ấm từng tầng + biển WinMart / Lotte / Phúc Long quay ra Trần Phú!
      addBox(matSlate, w * 0.96, 17, d * 0.94, 0, y0 + 8.5, 0);
      for (let fy = 4.5; fy <= 16.5; fy += 4.0) {
        addBox(matGlowWarm, w * 0.975, 0.34, d * 0.955, 0, y0 + fy, 0, 0, false);
      }
      addBox(matRedBrand, w * 0.97, 2.2, d * 0.95, 0, y0 + 17.5, 0, 0, false);
      // Mặt hướng Đông (+X thế giới = Trần Phú): đặt biển đúng mặt trước thay vì mặt sau!
      const [ex, ez, ery] = eastDir();
      const eOff = Math.abs(ex) > 0.5 ? w * 0.49 + 0.45 : d * 0.48 + 0.45;
      const sideT = (s) => (Math.abs(ex) > 0.5 ? [ex * eOff, ez * eOff + s * d * 0.22] : [ex * eOff + s * w * 0.22, ez * eOff]);
      addSign('lm_vc', ex * eOff, y0 + 17.5, ez * eOff, ery, 18, 3.4, false);
      const sP = sideT(1), sM = sideT(-1);
      addSign('lm_lotte_cin', sP[0], y0 + 11.2, sP[1], ery, 9.2, 2.2, false);
      addSign('lm_winmart', sP[0], y0 + 8.4, sP[1], ery, 8.2, 2.0, false);
      addSign('lm_phuclong', sM[0], y0 + 3.8, sM[1], ery, 8.0, 2.0, false);
      // Biển phụ mặt hông phía Bắc để dễ nhận diện khi lái từ bắc xuống
      addSign('lm_vc', w * 0.50 + 0.4, y0 + 17.5, 0, Math.PI * 0.5, 16, 3.2, false);
      const tw = w * 0.78, td = d * 0.72;
      addBox(matGlassBlue, tw, h - 22, td, 0, y0 + 18 + (h - 22) * 0.5, 0, 0, false);
      for (let fy = 26; fy < h - 6; fy += 9.0) {
        addBox(matWhite, tw + 1.4, 1.4, td + 1.4, 0, y0 + fy, 0, 0, false);
      }
      addBox(matWhite, tw + 2.4, 5.2, td + 2.4, 0, y0 + h - 2.6, 0, 0, false);
      addBox(matGoldTrim, tw + 2.8, 1.1, td + 2.8, 0, y0 + h - 0.6, 0, 0, false);
      const teOff = Math.abs(ex) > 0.5 ? tw * 0.52 + 0.4 : td * 0.52 + 0.4;
      addSign('lm_vp', ex * teOff, y0 + h - 2.6, ez * teOff, ery, 22, 4.0, false);
      addSign('lm_vp', tw * 0.52 + 0.4, y0 + h - 2.6, 0, Math.PI * 0.5, 20, 3.8, false);
      addLocalBoxCollider(RAPIER, world, cx, y0 + 20, cz, w * 0.96, 40, d * 0.94, yaw);

    } else if (style === 'novotel') {
      // Novotel Nha Trang (50 Trần Phú): tháp trắng xám + chữ NOVOTEL xanh + màn LED đứng khổng lồ hướng ĐÔNG ra Trần Phú!
      const tw = Math.max(22, w * 0.88), td = Math.max(16, d * 0.82);
      addBox(matCream, tw, 12, td, 0, y0 + 6, 0);
      addBox(matMtGrid, tw * 0.92, h - 14, td * 0.90, 0, y0 + 12 + (h - 14) * 0.5, 0, 0, false);
      // Màn hình LED đứng sáng lớn quay đúng ra mặt đường Trần Phú (eastDir!)
      const [ex, ez, ery] = eastDir();
      if (Math.abs(ex) > 0.5) {
        addBox(matGlowCyan, 0.9, 19, 11.5, ex * (tw * 0.475), y0 + 25, 0, 0, false);
        addSign('lm_novotel', ex * (tw * 0.49 + 0.45), y0 + h - 1.9, 0, ery, 17, 3.6, false);
      } else {
        addBox(matGlowCyan, 11.5, 19, 0.9, 0, y0 + 25, ez * (td * 0.475), 0, false);
        addSign('lm_novotel', 0, y0 + h - 1.9, ez * (td * 0.49 + 0.45), ery, 17, 3.6, false);
      }
      addBox(matBlueBrand, tw * 0.94, 3.8, td * 0.92, 0, y0 + h - 1.9, 0, 0, false);
      // Biển phụ 2 mặt bắc/nam để lái hướng nào dọc Trần Phú cũng đọc rõ NOVOTEL
      addSign('lm_novotel', 0, y0 + h - 1.9, td * 0.48 + 0.3, 0, 15, 3.2, false);
      addSign('lm_novotel', 0, y0 + h - 1.9, -td * 0.48 - 0.3, Math.PI, 15, 3.2, false);
      addLocalBoxCollider(RAPIER, world, cx, y0 + 18, cz, tw, 36, td, yaw);

    } else if (style === 'starcity') {
      // StarCity Hotel (72–74 Trần Phú, cạnh Vincom): tháp kem vàng + chữ STARCITY + các ngôi sao sáng vàng trên vách hông!
      const tw = Math.max(22, w * 0.86), td = Math.max(16, d * 0.82);
      addBox(matCream, tw, 12, td, 0, y0 + 6, 0);
      addBox(matGlassBronze, tw * 0.92, h - 14, td * 0.90, 0, y0 + 12 + (h - 14) * 0.5, 0, 0, false);
      addBox(matCream, tw * 0.94, h - 14, 1.4, 0, y0 + 12 + (h - 14) * 0.5, -td * 0.46, 0, false);
      // Viền LED dọc góc & ngôi sao phát sáng vàng đặc trưng StarCity
      addBox(matGlowWarm, 0.7, h - 12, 0.7, tw * 0.47, y0 + 12 + (h - 12) * 0.5, td * 0.44, 0, false);
      for (let i = 0; i < 6; i++) {
        addBox(matGlowWarm, 1.4, 1.4, 0.6, (i % 2 ? 4.2 : -3.5), y0 + 36 + i * 5.8, -td * 0.49, 0.78, false);
      }
      addSign('lm_starcity', 0, y0 + h - 2.2, -td * 0.49 - 0.3, Math.PI, 16, 3.4, false);
      addSign('lm_starcity', tw * 0.48 + 0.3, y0 + h - 2.2, 0, Math.PI * 0.5, 16, 3.4, false);
      addLocalBoxCollider(RAPIER, world, cx, y0 + 18, cz, tw, 36, td, yaw);

    } else if (style === 'thecosta') {
      // The Costa Nha Trang (32–34 Trần Phú): tháp lưới trắng/xám trên khối đế đá cát vàng ấm 4 tầng
      const tw = Math.max(24, w * 0.76), td = Math.max(18, d * 0.74);
      addBox(matChampagne, w * 0.94, 15, d * 0.92, 0, y0 + 7.5, 0);
      addBox(matMtGrid, tw, h - 18, td, 0, y0 + 15 + (h - 18) * 0.5, 0, 0, false);
      addBox(matWhite, tw + 2.0, 4.2, td + 2.0, 0, y0 + h - 2.1, 0, 0, false);
      addSign('lm_costa', w * 0.49 + 0.3, y0 + 11.2, 0, Math.PI * 0.5, 14, 3.0, false);
      addSign('lm_costa', 0, y0 + 11.2, d * 0.48 + 0.3, 0, 14, 3.0, false);
      addLocalBoxCollider(RAPIER, world, cx, y0 + 20, cz, w * 0.94, 40, d * 0.92, yaw);

    } else if (style === 'ntlodge') {
      // Nha Trang Lodge Hotel (42 Trần Phú): 14 tầng trắng kem + kính xanh cả 4 mặt + viền mái xanh dương
      const tw = Math.max(20, w * 0.88), td = Math.max(14, d * 0.84);
      addBox(matWhite, tw, 8.2, td, 0, y0 + 4.1, 0);
      addBox(matGlassBlue, tw * 0.98, h - 10.6, td * 0.98, 0, y0 + 8.2 + (h - 10.6) * 0.5, 0, 0, false);
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          addBox(matWhite, 2.2, h - 2.5, 2.2, sx * (tw * 0.47), y0 + (h - 2.5) * 0.5, sz * (td * 0.47), 0, false);
        }
      }
      addBox(matBlueBrand, tw + 1.0, 2.8, td + 1.0, 0, y0 + h - 1.4, 0, 0, false);
      addSign('lm_lodge', tw * 0.52 + 0.3, y0 + h - 1.4, 0, Math.PI * 0.5, 18, 3.2, false);
      addSign('lm_lodge', 0, y0 + h - 1.4, td * 0.52 + 0.3, 0, 18, 3.2, false);
      addLocalBoxCollider(RAPIER, world, cx, y0 + h * 0.5, cz, tw, h, td, yaw);

    } else if (style === 'vincom') {
      // Vincom Plaza Thái Nguyên (4 tầng, trắng + kính + viền đỏ nổi bật)
      addBox(matWhite, w * 0.95, h - 2.5, d * 0.92, 0, y0 + (h - 2.5) * 0.5, 0);
      addBox(matGlassBlue, w * 0.46, h * 0.72, d * 0.94, 0, y0 + h * 0.36, 0, 0, false);
      addBox(matRedBrand, w * 0.97, 3.2, d * 0.94, 0, y0 + h - 1.6, 0, 0, false);
      addSign('lm_vc', 0, y0 + h - 1.6, d * 0.48 + 0.3, 0, 14, 3.2, false);
      addSign('lm_vc', 0, y0 + h - 1.6, -d * 0.48 - 0.3, Math.PI, 14, 3.2, false);
      addLocalBoxCollider(RAPIER, world, cx, y0 + h * 0.5, cz, w * 0.95, h, d * 0.92, yaw);

    } else if (style === 'lottemart') {
      // Lotte Mart Nha Trang (đại siêu thị 2 tầng kem sáng + dải đỏ Lotte + tháp góc)
      addBox(matCream, w * 0.95, h - 2.4, d * 0.92, 0, y0 + (h - 2.4) * 0.5, 0);
      addBox(matRedBrand, w * 0.97, 2.8, d * 0.94, 0, y0 + h - 1.4, 0, 0, false);
      addBox(matRedBrand, 14, h + 4.5, 14, -w * 0.34, y0 + (h + 4.5) * 0.5, -d * 0.30);
      addSign('lm_lm', 0, y0 + h - 1.4, d * 0.48 + 0.3, 0, 16, 3.4, false);
      addSign('lm_lm', 0, y0 + h - 1.4, -d * 0.48 - 0.3, Math.PI, 16, 3.4, false);
      addSign('lm_lm', w * 0.49 + 0.3, y0 + h - 1.4, 0, Math.PI * 0.5, 14, 3.2, false);
      addLocalBoxCollider(RAPIER, world, cx, y0 + h * 0.5, cz, w * 0.95, h, d * 0.92, yaw);
    }
  };

  (data.landmarks || []).forEach(addLM);

  // Cụm công trình biểu tượng bên Tây đường Trần Phú đối diện trực tiếp Tháp Trầm Hương (chuẩn 3 video flycam TikTok!):
  // A) Trung tâm Hội nghị Tỉnh Khánh Hòa (46 Trần Phú): dời gọn vào trong khuôn viên (-106, 52), thêm collider thật
  {
    const hx = -106, hz = 52, hyaw = 0.12;
    const ch = Math.cos(hyaw), sh = Math.sin(hyaw);
    const toH = (lx, lz) => [hx + lx * ch + lz * sh, hz - lx * sh + lz * ch];
    const hBox = (mat, w, h, d, lx, ly, lz) => { const [wx, wz] = toH(lx, lz); B.addBox(mat, w, h, d, wx, ly, wz, hyaw, true); };
    hBox(matColonialWall, 32, 11.5, 24, 0, 5.9, 0);
    hBox(matWhite, 33.4, 1.3, 25.4, 0, 12.1, 0);
    hBox(matTerracotta, 33.8, 0.7, 25.8, 0, 12.9, 0);
    for (let i = -3; i <= 3; i++) {
      hBox(matWhite, 0.9, 10.5, 0.9, 16.5, 5.4, i * 3.3);
      hBox(matGlassBlue, 0.35, 3.4, 2.1, 16.05, 8.2, i * 3.3);
      hBox(matGlassBlue, 0.35, 3.6, 2.1, 16.05, 3.4, i * 3.3);
    }
    B.add(matWhite, new THREE.CylinderGeometry(10.2, 10.8, 2.4, 24), hx, 14.2, hz, 0, 0, 0, 1, 1, 1, true);
    B.add(matWhite, new THREE.SphereGeometry(10.0, 24, 14, 0, Math.PI * 2, 0, Math.PI * 0.5), hx, 15.2, hz, 0, 0, 0, 1, 0.82, 1, true);
    B.add(matGoldTrim, new THREE.CylinderGeometry(0.4, 1.2, 2.0, 10), hx, 24.4, hz, 0, 0, 0, 1, 1, 1, false);
    addLocalBoxCollider(RAPIER, world, hx, 6.0, hz, 32.5, 12.0, 24.5, hyaw);
  }
  // B) Công sở Pháp cổ 3 tầng mái ngói đỏ đất nung góc Lê Thánh Tôn – Trần Phú (thêm collider thật!)
  {
    const cx = -98, cz = -40, cyaw = 0.08;
    const cc = Math.cos(cyaw), sc = Math.sin(cyaw);
    const toC = (lx, lz) => [cx + lx * cc + lz * sc, cz - lx * sc + lz * cc];
    const cBox = (mat, w, h, d, lx, ly, lz) => { const [wx, wz] = toC(lx, lz); B.addBox(mat, w, h, d, wx, ly, wz, cyaw, true); };
    cBox(matColonialWall, 26, 11.2, 18, 0, 5.75, 0);
    cBox(matWhite, 26.8, 0.9, 18.8, 0, 11.5, 0);
    const hip1 = new THREE.ConeGeometry(15.6, 4.6, 4);
    hip1.rotateY(Math.PI * 0.25);
    B.add(matTerracotta, hip1, cx, 14.1, cz, 0, cyaw, 0, 1.24, 1.0, 0.88, true);
    for (let i = -3; i <= 3; i++) {
      cBox(matGlassBlue, 1.8, 2.8, 18.3, i * 3.4, 8.2, 0);
      cBox(matGlassBlue, 1.8, 3.0, 18.3, i * 3.4, 3.6, 0);
    }
    addLocalBoxCollider(RAPIER, world, cx, 6.0, cz, 26.5, 12.0, 18.5, cyaw);
  }
  // C) Khối công sở tân cổ điển 7 tầng mái ngói đỏ phía Tây Bắc Tháp Trầm Hương (tường kem lộ rõ, trụ góc trắng + collider thật!)
  {
    const nx = -150, nz = -42, nyaw = 0.06;
    B.addBox(matColonialWall, 32, 24.5, 20, nx, 12.4, nz, nyaw, true);
    B.addBox(matWhite, 33.4, 1.1, 21.4, nx, 25.0, nz, nyaw, false);
    const hip2 = new THREE.ConeGeometry(19.2, 5.2, 4);
    hip2.rotateY(Math.PI * 0.25);
    B.add(matTerracotta, hip2, nx, 28.0, nz, 0, nyaw, 0, 1.22, 1.0, 0.84, true);
    // Cửa sổ kính & gờ tường ngang không nuốt thân công trình
    B.addBox(matGlassBlue, 32.25, 20.0, 20.25, nx, 12.8, nz, nyaw, false);
    for (let fy = 4.2; fy <= 22.8; fy += 3.6) {
      B.addBox(matColonialWall, 32.65, 1.15, 20.65, nx, fy, nz, nyaw, false);
    }
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const rx = nx + sx * 15.8 * Math.cos(nyaw) + sz * 9.8 * Math.sin(nyaw);
        const rz = nz - sx * 15.8 * Math.sin(nyaw) + sz * 9.8 * Math.cos(nyaw);
        B.addBox(matColonialWall, 2.2, 24.5, 2.2, rx, 12.4, rz, nyaw, false);
      }
    }
    addLocalBoxCollider(RAPIER, world, nx, 12.5, nz, 32.5, 25.0, 20.5, nyaw);
  }

  // Chi tiết đặc trưng từ video TikTok Nha Trang thật:
  // 1) Cổng chào LED đỏ–vàng thanh mảnh bắc ngang Trần Phú (căn giữa đúng tim đường OSM từ nt_city.json!)
  for (const [az, ax, ayaw] of [[190, -24.5, 0.11], [28, -41.8, 0.11]]) {
    const r = 12.6;
    const cxP = Math.cos(ayaw) * r, czP = -Math.sin(ayaw) * r;
    B.addBox(matRedBrand, 0.55, 8.2, 0.55, ax - cxP, 4.1, az - czP, ayaw, false);
    B.addBox(matRedBrand, 0.55, 8.2, 0.55, ax + cxP, 4.1, az + czP, ayaw, false);
    B.add(matGlowRed, new THREE.TorusGeometry(r, 0.28, 6, 26, Math.PI), ax, 8.1, az, 0, ayaw, 0, 1, 0.34, 1, false);
    B.add(matGlowWarm, new THREE.TorusGeometry(r, 0.18, 6, 26, Math.PI), ax, 8.72, az, 0, ayaw, 0, 1, 0.36, 1, false);
    for (let s = 1; s < 10; s++) {
      const ang = (s / 10) * Math.PI;
      const lx = Math.cos(ang) * r, ly = Math.sin(ang) * r * 0.35;
      B.addBox(matGlowWarm, 0.14, 0.62, 0.14, ax + lx * Math.cos(ayaw), 8.40 + ly, az - lx * Math.sin(ayaw), ayaw, false);
    }
  }
  // Bụi cây xén vuông xanh đậm dọc công viên biển Trần Phú (CHỪA TRỐNG mặt tiền Tháp Trầm Hương & Quảng trường 2/4: z = -38..248!)
  for (let i = 0; i < 64; i++) {
    const hz = -420 + i * 16;
    if (hz > -38 && hz < 248) continue;
    const hx = -52 + (hz / 200) * 18 + 25.0;
    B.addBox(matFoliage, 1.4, 0.85, 9.5, hx, 0.58, hz, 0.08, false);
  }
  // Cầu Trần Phú: bổ sung kết cấu dầm hộp bê tông, trụ cầu dưới Sông Cái, lan can thép trắng 2 mép + dải vòm LED mềm ấm ban đêm (bỏ hẳn hình "cây thông Noel"!)
  const brLinePos = [];
  const brDotPos = [];
  const brSX = 175.0, brSZ = -2141.0, brEX = 301.4, brEZ = -2529.0;
  const brDX = brEX - brSX, brDZ = brEZ - brSZ;
  const brLen = Math.hypot(brDX, brDZ);
  const brNx = -brDZ / brLen, brNz = brDX / brLen;
  const brYaw = Math.atan2(brDX, brDZ);
  const bridgeY = (t) => (t < 0.35 ? 0.64 + (t / 0.35) * 5.36 : (t > 0.65 ? 0.64 + ((1 - t) / 0.35) * 5.36 : 6.0));

  // Dầm hộp bê tông 2 mép + lan can thép trắng dọc suốt thân cầu + trụ cầu chữ V cắm xuống Sông Cái
  for (let i = 0; i < 28; i++) {
    const t = (i + 0.5) / 28;
    const bx = brSX + brDX * t;
    const bz = brSZ + brDZ * t;
    const by = bridgeY(t);
    const segL = brLen / 28 + 0.4;
    for (const side of [-1, 1]) {
      const ex = bx + brNx * side * 9.85;
      const ez = bz + brNz * side * 9.85;
      // Dầm bê tông biên cầu & thành hộ lan trắng
      B.addBox(matConcrete, 0.65, 1.45, segL, ex, by - 0.65, ez, brYaw, false);
      B.addBox(matWhite, 0.14, 0.16, segL, ex, by + 1.05, ez, brYaw, false);
      B.addBox(matWhite, 0.10, 0.10, segL, ex, by + 0.58, ez, brYaw, false);
    }
    // Trụ bê tông cầu Trần Phú cứ mỗi 4 nhịp
    if (i % 4 === 2 && i > 2 && i < 25) {
      B.addBox(matConcrete, 18.6, 1.2, 2.8, bx, by - 1.6, bz, brYaw, false);
      B.addBox(matSlate, 2.4, by + 1.5, 3.2, bx - brNx * 5.5, (by - 1.5) * 0.5 - 1.0, bz - brNz * 5.5, brYaw, false);
      B.addBox(matSlate, 2.4, by + 1.5, 3.2, bx + brNx * 5.5, (by - 1.5) * 0.5 - 1.0, bz + brNz * 5.5, brYaw, false);
    }
  }
  // Hàng rào phân cách trắng giữa cầu
  for (let i = 0; i < 42; i++) {
    const t = (i + 0.5) / 42;
    const rx = brSX + brDX * t;
    const rz = brSZ + brDZ * t;
    const ry = bridgeY(t);
    B.addBox(matWhite, 0.12, 0.85, 7.6, rx, ry + 0.48, rz, brYaw, false);
  }
  // Hệ dây LED uốn vòm thanh mảnh dọc lan can cầu + cờ Tổ quốc & vệt phản chiếu ấm trên mặt Sông Cái ban đêm
  const bridgeNightGroup = new THREE.Group();
  bridgeNightGroup.name = 'NT_Bridge_FanLEDs';
  for (let i = 0; i < 10; i++) {
    const t0 = i / 10, t1 = (i + 1) / 10, tm = (i + 0.5) / 10;
    const byM = bridgeY(tm);
    const bxM = brSX + brDX * tm, bzM = brSZ + brDZ * tm;
    for (const side of [-1, 1]) {
      // Cột cờ & đèn trang trí nhẹ
      const px = bxM + brNx * side * 9.75;
      const pz = bzM + brNz * side * 9.75;
      B.addBox(matConcrete, 0.16, 4.8, 0.16, px, byM + 2.4, pz, 0, false);
      if (i % 2 === 0) {
        B.addBox(matRedBrand, 0.08, 0.85, 1.28, px, byM + 4.35, pz, brYaw, false);
        B.addBox(matGlowWarm, 0.10, 0.24, 0.24, px, byM + 4.35, pz, brYaw, false);
      }
      // Dây đèn vòm cong mảnh nối dọc theo thành cầu (thanh lịch như đèn cầu biển thực tế, không còn tháp dây gai!)
      const steps = 12;
      for (let s = 0; s < steps; s++) {
        const u0 = s / steps, u1 = (s + 1) / steps;
        const ta = t0 + (t1 - t0) * u0, tb = t0 + (t1 - t0) * u1;
        const ax = brSX + brDX * ta + brNx * side * 9.75;
        const az = brSZ + brDZ * ta + brNz * side * 9.75;
        const bx = brSX + brDX * tb + brNx * side * 9.75;
        const bz = brSZ + brDZ * tb + brNz * side * 9.75;
        const ay = bridgeY(ta) + 1.15 + Math.sin(u0 * Math.PI) * 2.4;
        const by = bridgeY(tb) + 1.15 + Math.sin(u1 * Math.PI) * 2.4;
        brLinePos.push(ax, ay, az, bx, by, bz);
        if (s % 2 === 0) brDotPos.push(ax, ay, az);
      }
    }
  }
  const brLineGeo = new THREE.BufferGeometry();
  brLineGeo.setAttribute('position', new THREE.Float32BufferAttribute(brLinePos, 3));
  const brLineMat = new THREE.LineBasicMaterial({ color: 0xffd584, transparent: true, opacity: 0.62, blending: THREE.AdditiveBlending, depthWrite: false });
  brLineMat.userData.keepBasic = true;
  bridgeNightGroup.add(new THREE.LineSegments(brLineGeo, brLineMat));
  const brDotGeo = new THREE.BufferGeometry();
  brDotGeo.setAttribute('position', new THREE.Float32BufferAttribute(brDotPos, 3));
  const dotCv = document.createElement('canvas');
  dotCv.width = dotCv.height = 32;
  const dCtx = dotCv.getContext('2d');
  const dGr = dCtx.createRadialGradient(16, 16, 1, 16, 16, 15);
  dGr.addColorStop(0.0, 'rgba(255,248,215,1)');
  dGr.addColorStop(0.45, 'rgba(255,208,118,0.82)');
  dGr.addColorStop(1.0, 'rgba(255,165,45,0)');
  dCtx.fillStyle = dGr;
  dCtx.fillRect(0, 0, 32, 32);
  const brDotTex = new THREE.CanvasTexture(dotCv);
  const brDotMat = new THREE.PointsMaterial({ map: brDotTex, color: 0xffe8b0, size: 0.45, sizeAttenuation: true, transparent: true, opacity: 0.88, blending: THREE.AdditiveBlending, depthWrite: false });
  brDotMat.userData.keepBasic = true;
  bridgeNightGroup.add(new THREE.Points(brDotGeo, brDotMat));
  // Vệt phản chiếu ánh đèn vàng ấm lung linh trên mặt Sông Cái dưới chân cầu Trần Phú ban đêm
  const brRefMat = new THREE.MeshBasicMaterial({ map: brDotTex, color: 0xffb85c, transparent: true, opacity: 0.34, blending: THREE.AdditiveBlending, depthWrite: false });
  brRefMat.userData.keepBasic = true;
  for (let i = 1; i < 9; i++) {
    const t = i / 9;
    const rx = brSX + brDX * t, rz = brSZ + brDZ * t;
    for (const side of [-1, 1]) {
      const rm = new THREE.Mesh(new THREE.PlaneGeometry(18, 28), brRefMat);
      rm.rotation.x = -Math.PI * 0.5;
      rm.position.set(rx + brNx * side * 14, -0.68, rz + brNz * side * 14);
      bridgeNightGroup.add(rm);
    }
  }
  bridgeNightGroup.visible = false;
  group.add(bridgeNightGroup);
  // Hàng cổng đèn vòm công viên biển Trần Phú (đặt ở dải công viên phía Bắc & Nam quảng trường để KHÔNG chắn tầm nhìn Tháp Trầm Hương!)
  const archMats = [matGlowEmerald, matGlowCyan, matGlowViolet, matGlowWarm];
  const parkArchZs = [-360, -325, -290, -255, -220, -185, -150, -115, 290, 328, 366, 404];
  for (let i = 0; i < parkArchZs.length; i++) {
    const z = parkArchZs[i];
    const x = -21.5 + (z / 200) * 18;
    B.add(archMats[i % archMats.length], new THREE.TorusGeometry(4.0, 0.22, 6, 16, Math.PI), x, 0.2, z, 0, Math.PI * 0.5 + 0.08, 0, 1, 1, 1, false);
  }

  // 2) Thuyền đánh cá gỗ xanh–trắng neo trên Sông Cái giữa Cầu Xóm Bóng và Cầu Trần Phú
  for (let i = 0; i < 24; i++) {
    const bx = -55 + (i % 8) * 28 + Math.sin(i * 2.1) * 9;
    const bz = -2525 + Math.floor(i / 8) * 58 + Math.cos(i * 1.7) * 12;
    const byaw = 0.35 + (i % 5) * 0.14;
    B.addBox(matBoatBlue, 2.2, 0.75, 7.6, bx, -0.45, bz, byaw, false);
    B.addBox(matWhite, 1.5, 1.15, 2.6, bx, 0.40, bz, byaw, false);
  }

  // 3) Biểu tượng Hòn Tre / Vinpearl nhìn ra từ Trần Phú ban đêm (fog:false, toneMapped:false để ánh đèn xuyên sương qua vịnh)
  const keepB = (m) => { m.userData.keepBasic = true; return m; };
  const matFarCyan = keepB(new THREE.MeshBasicMaterial({ color: 0x38bdf8, fog: false, toneMapped: false }));
  const matFarViolet = keepB(new THREE.MeshBasicMaterial({ color: 0xc084fc, fog: false, toneMapped: false }));
  const matFarRed = keepB(new THREE.MeshBasicMaterial({ color: 0xfb7185, fog: false, toneMapped: false }));
  const matFarWhite = keepB(new THREE.MeshBasicMaterial({ map: atlas.tex, fog: false, toneMapped: false }));
  const farNightGroup = new THREE.Group();
  farNightGroup.name = 'NT_HonTre_Lights';
  const swMesh = new THREE.Mesh(new THREE.TorusGeometry(58, 7.5, 8, 28), matFarRed);
  swMesh.position.set(4780, 165, 2720);
  swMesh.rotation.y = -Math.PI * 0.35;
  farNightGroup.add(swMesh);
  for (const [px, pz, pm] of [[2780, 3546, matFarCyan], [3820, 2940, matFarViolet]]) {
    const pyl = new THREE.Mesh(new THREE.CylinderGeometry(6.5, 15.0, 125, 4), pm);
    pyl.position.set(px, 62, pz);
    farNightGroup.add(pyl);
  }
  const vpSign = makeSignMeshBuilder(matFarWhite, 'NT_Vinpearl_HillSign');
  vpSign.addPlate(4700, 195, 2320, -1.08, 340, 58, atlas.uvMap.get('lm_vinpearl_hill'), true);
  vpSign.build(farNightGroup);
  farNightGroup.visible = false;
  group.add(farNightGroup);

  // Dựng 420 biển hiệu tên thật từ OSM (chỉ 1 lệnh vẽ!)
  (data.pois || []).forEach((p, i) => {
    const [x, z, yaw, yb, _label, _cat, sw, sh] = p;
    poiSigns.addPlate(x, 0.15 + yb, z, yaw, sw, sh, atlas.uvMap.get(poiKey(i)), true);
  });

  const built = B.build(group, 'NT_Landmarks_Merged');
  const mPoi = poiSigns.build(group);
  const mLm = lmSigns.build(group);

  return {
    group,
    nightMats,
    draws: built.draws + (mPoi ? 1 : 0) + (mLm ? 1 : 0),
    poiCount: (data.pois || []).length,
    landmarkCount: (data.landmarks || []).length,
    setNight(isNight) {
      const k = isNight ? 1 : 0;
      towerNightU.value = k;
      farNightGroup.visible = !!isNight;
      bridgeNightGroup.visible = !!isNight;
      signMat.emissiveIntensity = 0.08 + 0.72 * k;
      matGlowCyan.emissiveIntensity = 0.05 + 1.25 * k;
      matGlowViolet.emissiveIntensity = 0.04 + 1.05 * k;
      matGlowRed.emissiveIntensity = 0.04 + 1.15 * k;
      matGlowEmerald.emissiveIntensity = 0.04 + 1.10 * k;
      matGlowWarm.emissiveIntensity = 0.05 + 1.05 * k;
    },
  };
}
