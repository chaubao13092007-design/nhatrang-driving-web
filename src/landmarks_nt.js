import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { LAYER_MAIN_ONLY } from './city_nt.js?v=20261221p0ktx2';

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

// Atlas 2×2 ảnh nội thất phòng 3D (khách sạn ấm 2700K, văn phòng 5500K, phòng ngủ hổ phách, phòng rèm tối)
let _roomAtlasTex = null;
function getInteriorRoomAtlas() {
  if (_roomAtlasTex) return _roomAtlasTex;
  const S = 512, H = 256;
  const cv = document.createElement('canvas');
  cv.width = cv.height = S;
  const ctx = cv.getContext('2d');
  const drawRoom = (ox, oy, pal) => {
    // Tường sau + trần + sàn
    const wg = ctx.createLinearGradient(ox, oy, ox, oy + H);
    wg.addColorStop(0.0, pal.ceil);
    wg.addColorStop(0.22, pal.wallTop);
    wg.addColorStop(0.76, pal.wallBot);
    wg.addColorStop(1.0, pal.floor);
    ctx.fillStyle = wg;
    ctx.fillRect(ox, oy, H, H);
    // Bóng góc 4 cạnh (AO sâu trong phòng)
    const cg = ctx.createRadialGradient(ox + H * 0.5, oy + H * 0.45, H * 0.14, ox + H * 0.5, oy + H * 0.5, H * 0.72);
    cg.addColorStop(0, 'rgba(0,0,0,0)');
    cg.addColorStop(1, 'rgba(0,0,0,0.48)');
    ctx.fillStyle = cg;
    ctx.fillRect(ox, oy, H, H);
    // Đèn trần sáng
    ctx.fillStyle = pal.lamp;
    if (pal.office) {
      ctx.fillRect(ox + 34, oy + 14, 72, 14);
      ctx.fillRect(ox + 150, oy + 14, 72, 14);
    } else {
      ctx.beginPath(); ctx.ellipse(ox + 128, oy + 24, 34, 10, 0, 0, Math.PI * 2); ctx.fill();
    }
    // Tranh tường / TV hoặc bảng kính
    ctx.fillStyle = pal.art;
    ctx.fillRect(ox + 88, oy + 76, 80, 52);
    ctx.strokeStyle = 'rgba(255,255,255,0.22)';
    ctx.lineWidth = 3;
    ctx.strokeRect(ox + 88, oy + 76, 80, 52);
    // Giường / bàn làm việc / ghế sofa
    ctx.fillStyle = pal.furn;
    ctx.fillRect(ox + 44, oy + 162, 168, 56);
    ctx.fillStyle = pal.accent;
    ctx.fillRect(ox + 58, oy + 152, 140, 18);
    // Rèm cửa 1 bên / 2 bên
    ctx.fillStyle = pal.curtain;
    ctx.fillRect(ox, oy, 38, H);
    if (!pal.office) ctx.fillRect(ox + H - 28, oy, 28, H);
  };
  drawRoom(0, 0, { ceil: '#f5e6cc', wallTop: '#dfc498', wallBot: '#b69468', floor: '#5e4632', lamp: '#fff8e0', art: '#294860', furn: '#efe6d8', accent: '#b45309', curtain: 'rgba(92,74,56,0.78)', office: false });
  drawRoom(H, 0, { ceil: '#e4eef8', wallTop: '#bfd2e4', wallBot: '#8fa4ba', floor: '#475569', lamp: '#f8fdff', art: '#1e293b', furn: '#64748b', accent: '#334155', curtain: 'rgba(51,65,85,0.60)', office: true });
  drawRoom(0, H, { ceil: '#f2d3a2', wallTop: '#d6a464', wallBot: '#996a3a', floor: '#4a3321', lamp: '#ffe9b8', art: '#6b2c20', furn: '#d4b483', accent: '#7c2d12', curtain: 'rgba(66,42,26,0.82)', office: false });
  drawRoom(H, H, { ceil: '#64748b', wallTop: '#475569', wallBot: '#334155', floor: '#1e293b', lamp: '#fde68a', art: '#0f172a', furn: '#3b4a5e', accent: '#94a3b8', curtain: 'rgba(15,23,42,0.86)', office: false });
  _roomAtlasTex = new THREE.CanvasTexture(cv);
  _roomAtlasTex.colorSpace = THREE.SRGBColorSpace;
  _roomAtlasTex.anisotropy = 4;
  return _roomAtlasTex;
}

// Shader kính cao ốc có Parallax Interior Mapping 3D (dùng Atlas 2×2 phòng thật & tiếp tuyến chuẩn cho nhà xoay nghiêng!)
function makeTowerGlassMat(tintHex, emitScale, uNight, frameHex = 0xc2ccd6, mullW = 0.08) {
  const uniforms = {
    uNight: uNight || { value: 0.0 },
    uTint: { value: new THREE.Color(tintHex) },
    uFrame: { value: new THREE.Color(frameHex) },
    uMull: { value: mullW },
    uEmitScale: { value: emitScale },
    uRoomAtlas: { value: getInteriorRoomAtlas() },
  };
  const m = new THREE.MeshStandardMaterial({
    color: tintHex,
    roughness: 0.14,
    metalness: mullW > 0.15 ? 0.18 : 0.56,
  });
  m.userData.towerUniforms = uniforms;
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uNight = uniforms.uNight;
    sh.uniforms.uTint = uniforms.uTint;
    sh.uniforms.uFrame = uniforms.uFrame;
    sh.uniforms.uMull = uniforms.uMull;
    sh.uniforms.uEmitScale = uniforms.uEmitScale;
    sh.uniforms.uRoomAtlas = uniforms.uRoomAtlas;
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
        uniform sampler2D uRoomAtlas;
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
          // Hệ trục tường tiếp tuyến thực tế theo pháp tuyến (chuẩn phối cảnh kể cả nhà xoay nghiêng dọc Trần Phú!)
          vec3 _tU = normalize(cross(vec3(0.0, 1.0, 0.0), _twN));
          vec3 _tV = vec3(0.0, 1.0, 0.0);
          float _tu = dot(vTwWPos, _tU);
          float _tv = vTwWPos.y;
          float _fx = fract(_tu / 3.2);
          float _fy = fract(_tv / 3.4);
          float _mull = clamp(step(_fx, uMull) + step(1.0 - uMull, _fx) + step(_fy, uMull + 0.05) + step(1.0 - (uMull + 0.02), _fy), 0.0, 1.0);
          float _cellId = twHash(vec2(floor(_tu / 3.2), floor(_tv / 3.4) + floor(dot(vTwWPos, _twN) * 0.05) * 31.0));
          // Chiếu tia Parallax vào hộp phòng 3D (sâu D = 0.72) lấy mẫu từ uRoomAtlas 2×2!
          vec3 _rayW = normalize(vTwRPos);
          float _rx = dot(_rayW, _tU);
          float _ry = dot(_rayW, _tV);
          float _rz = max(0.09, dot(_rayW, -_twN));
          float _D = 0.72;
          float _tB = _D / _rz;
          float _tX = (_rx > 0.0 ? (1.0 - _fx) : _fx) / (abs(_rx) + 1e-4);
          float _tY = (_ry > 0.0 ? (1.0 - _fy) : _fy) / (abs(_ry) + 1e-4);
          float _tMin = min(_tB, min(_tX, _tY));
          vec3 _hit = vec3(_fx, _fy, 0.0) + vec3(_rx, _ry, _rz) * _tMin;
          vec2 _rUv = clamp(_hit.xy, 0.02, 0.98);
          float _qIdx = floor(_cellId * 4.0);
          float _qC = mod(_qIdx, 2.0);
          float _qR = floor(_qIdx * 0.5);
          if (fract(_cellId * 17.3) > 0.5) _rUv.x = 1.0 - _rUv.x;
          vec2 _aUv = vec2(_qC * 0.5 + _rUv.x * 0.49 + 0.005, _qR * 0.5 + _rUv.y * 0.49 + 0.005);
          vec3 _roomSample = texture2D(uRoomAtlas, _aUv).rgb;
          float _depthShade = mix(1.0, 0.56, clamp(_hit.z / _D, 0.0, 1.0));
          float _isFloor = step(_tY, min(_tB, _tX)) * step(_ry, 0.0);
          _roomSample *= mix(_depthShade, _depthShade * 0.55, _isFloor);
          float _fres = pow(1.0 - abs(dot(-_rayW, _twN)), 3.0);
          vec3 _dayGlass = mix(_roomSample * 0.48 + uTint * 0.35, vec3(0.46, 0.62, 0.78), clamp(0.18 + _fres * 0.68, 0.0, 0.85) * (1.0 - uNight));
          diffuseColor.rgb = mix(_dayGlass, uFrame, _mull * 0.90 * _twFade);
          float _lit = step(0.62, _cellId) * (1.0 - _mull);
          _twEmit = _roomSample * _lit * uEmitScale * mix(0.38, 1.08, _twFade);
        }`
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        totalEmissiveRadiance += _twEmit * uNight;`
      );
  };
  m.customProgramCacheKey = () => 'ntTowerGlass2';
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
function lmHash2(x, y) {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return s - Math.floor(s);
}

function makeLmCanvasTex(w, h, drawFn, rx = 1, ry = 1) {
  const cv = document.createElement('canvas');
  cv.width = w; cv.height = h;
  drawFn(cv.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  if (rx !== 1 || ry !== 1) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(rx, ry);
  }
  return t;
}

function makeGothicStoneTex() {
  return makeLmCanvasTex(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#8b8378';
    ctx.fillRect(0, 0, w, h);
    const bh = 22;
    for (let row = 0; row < Math.ceil(h / bh); row++) {
      const y = row * bh;
      const off = (row % 2) * 20;
      for (let x = -off; x < w; x += 40) {
        const bw = 34 + lmHash2(row, x) * 10;
        const v = (lmHash2(x * 0.3, row * 0.7) - 0.5) * 32;
        ctx.fillStyle = `rgb(${(148 + v) | 0},${(138 + v * 0.92) | 0},${(122 + v * 0.82) | 0})`;
        ctx.fillRect(x + 1, y + 1, bw - 2, bh - 2);
      }
    }
    ctx.fillStyle = 'rgba(42,36,30,0.22)';
    for (let i = 0; i < 650; i++) ctx.fillRect(lmHash2(i, 2.1) * w, lmHash2(i, 7.3) * h, 2, 2);
  }, 3, 3);
}

function makeCathedralClockTex() {
  return makeLmCanvasTex(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#f4f1ea';
    ctx.beginPath(); ctx.arc(128, 128, 118, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#6c645a'; ctx.lineWidth = 10; ctx.stroke();
    ctx.strokeStyle = '#a09689'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(128, 128, 92, 0, Math.PI * 2); ctx.stroke();
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      ctx.save(); ctx.translate(128, 128); ctx.rotate(a);
      ctx.fillStyle = '#1f2329';
      ctx.fillRect(i % 3 === 0 ? -5 : -3, -108, i % 3 === 0 ? 10 : 6, i % 3 === 0 ? 22 : 14);
      ctx.restore();
    }
    ctx.strokeStyle = '#1f2329'; ctx.lineCap = 'round';
    ctx.lineWidth = 9; ctx.beginPath(); ctx.moveTo(128, 128); ctx.lineTo(128, 66); ctx.stroke();
    ctx.lineWidth = 6; ctx.beginPath(); ctx.moveTo(128, 128); ctx.lineTo(174, 108); ctx.stroke();
    ctx.fillStyle = '#7c2d12'; ctx.beginPath(); ctx.arc(128, 128, 8, 0, Math.PI * 2); ctx.fill();
  });
}

function makeRoseWindowTex() {
  return makeLmCanvasTex(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#26344a';
    ctx.beginPath(); ctx.arc(128, 128, 122, 0, Math.PI * 2); ctx.fill();
    for (let i = 0; i < 12; i++) {
      const a0 = (i / 12) * Math.PI * 2;
      const a1 = ((i + 0.8) / 12) * Math.PI * 2;
      ctx.fillStyle = i % 3 === 0 ? '#b93b3b' : (i % 3 === 1 ? '#2b6cb0' : '#d69e2e');
      ctx.beginPath(); ctx.moveTo(128, 128); ctx.arc(128, 128, 106, a0, a1); ctx.closePath(); ctx.fill();
    }
    ctx.strokeStyle = '#c8c2b8'; ctx.lineWidth = 10;
    ctx.beginPath(); ctx.arc(128, 128, 114, 0, Math.PI * 2); ctx.stroke();
    ctx.lineWidth = 5;
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      ctx.beginPath(); ctx.moveTo(128, 128); ctx.lineTo(128 + Math.cos(a) * 114, 128 + Math.sin(a) * 114); ctx.stroke();
    }
    ctx.fillStyle = '#e5a93c';
    ctx.beginPath(); ctx.arc(128, 128, 28, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#c8c2b8'; ctx.stroke();
  });
}

function makeChamBrickTex() {
  return makeLmCanvasTex(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#a84f32';
    ctx.fillRect(0, 0, w, h);
    const bh = 12;
    for (let row = 0; row < Math.ceil(h / bh); row++) {
      const y = row * bh;
      const off = (row % 2) * 14;
      for (let x = -off; x < w; x += 28) {
        const v = (lmHash2(x * 0.4, row * 0.8) - 0.5) * 28;
        ctx.fillStyle = `rgb(${(176 + v) | 0},${(82 + v * 0.65) | 0},${(50 + v * 0.48) | 0})`;
        ctx.fillRect(x, y, 27, bh - 1);
      }
    }
    for (let i = 0; i < 700; i++) {
      ctx.fillStyle = lmHash2(i, 4.4) > 0.5 ? 'rgba(65,24,14,0.22)' : 'rgba(220,150,110,0.12)';
      ctx.fillRect(lmHash2(i, 1.3) * w, lmHash2(i, 8.2) * h, 2, 2);
    }
  }, 2, 2);
}

function makeStonePaverTex() {
  return makeLmCanvasTex(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#bab6ad';
    ctx.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 32) {
      for (let x = 0; x < w; x += 32) {
        const v = (lmHash2(x * 0.3, y * 0.6) - 0.5) * 18;
        ctx.fillStyle = `rgb(${(190 + v) | 0},${(186 + v) | 0},${(176 + v) | 0})`;
        ctx.fillRect(x + 1, y + 1, 30, 30);
      }
    }
  }, 5, 5);
}

function makeLongSonDrumTex() {
  return makeLmCanvasTex(1024, 256, (ctx, w, h) => {
    ctx.fillStyle = '#efe4c8';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#d9bf77';
    ctx.fillRect(0, h - 38, w, 38);
    ctx.fillStyle = '#a83226';
    ctx.fillRect(0, 0, w, 18);
    const panelW = w / 8;
    for (let i = 0; i < 8; i++) {
      const cx = i * panelW + panelW * 0.5;
      // Khung viền lửa đỏ (red flame-halo relief) bao quanh phù điêu chân dung chư tăng
      ctx.fillStyle = '#b93125';
      ctx.beginPath();
      ctx.moveTo(cx, 28);
      ctx.quadraticCurveTo(cx + 46, 78, cx + 40, 198);
      ctx.lineTo(cx - 40, 198);
      ctx.quadraticCurveTo(cx - 46, 78, cx, 28);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#3b332f';
      ctx.beginPath();
      ctx.moveTo(cx, 44);
      ctx.quadraticCurveTo(cx + 34, 88, cx + 30, 188);
      ctx.lineTo(cx - 30, 188);
      ctx.quadraticCurveTo(cx - 34, 88, cx, 44);
      ctx.closePath();
      ctx.fill();
      // Phù điêu bán thân sư thầy đơn sắc sáng nhẹ
      ctx.fillStyle = '#cfc5b8';
      ctx.beginPath(); ctx.arc(cx, 102, 16, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(cx, 152, 24, 30, 0, Math.PI, 0, true); ctx.lineTo(cx + 24, 184); ctx.lineTo(cx - 24, 184); ctx.closePath(); ctx.fill();
    }
  });
}

function makeChoDamBannerTex() {
  return makeLmCanvasTex(2048, 128, (ctx, w, h) => {
    ctx.fillStyle = '#e5e7eb';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#b82528';
    ctx.fillRect(0, 0, w, 12);
    ctx.fillRect(0, h - 12, w, 12);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '800 50px "Segoe UI", Arial, sans-serif';
    ctx.fillStyle = '#be1f24';
    ctx.fillText('TRUNG TÂM THƯƠNG MẠI NHA TRANG', w * 0.25, h * 0.52);
    ctx.fillText('TRUNG TÂM THƯƠNG MẠI NHA TRANG', w * 0.75, h * 0.52);
  });
}

function makePagodaSignTex(text, bg = '#8a231c', fg = '#f8d262') {
  return makeLmCanvasTex(512, 128, (ctx, w, h) => {
    ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = fg; ctx.lineWidth = 8; ctx.strokeRect(8, 8, w - 16, h - 16);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = fg; ctx.font = '800 58px "Segoe UI", Arial, sans-serif';
    ctx.fillText(text, w * 0.5, h * 0.52);
  });
}

function makeKhanhHoaMedallionTex() {
  return makeLmCanvasTex(256, 256, (ctx) => {
    ctx.fillStyle = '#f8fafc';
    ctx.beginPath(); ctx.arc(128, 128, 122, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#0b4da2'; ctx.lineWidth = 10; ctx.stroke();
    // Sóng biển & núi vịnh Nha Trang biểu trưng
    ctx.fillStyle = '#0b528c';
    ctx.beginPath();
    ctx.moveTo(42, 122);
    ctx.quadraticCurveTo(96, 80, 128, 108);
    ctx.quadraticCurveTo(164, 134, 214, 104);
    ctx.lineTo(214, 130);
    ctx.quadraticCurveTo(160, 152, 128, 128);
    ctx.quadraticCurveTo(92, 104, 42, 136);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#38bdf8';
    ctx.beginPath();
    ctx.moveTo(48, 144);
    ctx.quadraticCurveTo(128, 118, 208, 142);
    ctx.lineTo(208, 156);
    ctx.quadraticCurveTo(128, 136, 48, 158);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#0b4da2';
    ctx.font = '800 32px "Segoe UI", Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('KHÁNH HÒA', 128, 186);
  });
}

export function buildNhaTrangLandmarksAndPois({ RAPIER, world, parent, data, uNight, buddhaRoot = null }) {
  if (!data) return { nightMats: [], draws: 0 };

  const group = new THREE.Group();
  group.name = 'NT_RealLandmarks_And_POIs';
  parent.add(group);

  // Vật liệu kiến trúc thực tế theo từng công trình biểu tượng (đối chiếu ảnh du khách Wikimedia/Bing/YouTube!)
  const towerNightU = uNight || { value: 0.0 };
  const matGothicStone = new THREE.MeshStandardMaterial({ map: makeGothicStoneTex(), roughness: 0.90 }); // đá hộc Nhà thờ Núi
  const matStoneTrim = new THREE.MeshStandardMaterial({ color: 0xbcb5aa, roughness: 0.80 });
  const matWoodDoor = new THREE.MeshStandardMaterial({ color: 0x4b2a1e, roughness: 0.76 });
  const matCypress = new THREE.MeshStandardMaterial({ color: 0x224c22, roughness: 0.90 });
  const matClockFace = new THREE.MeshStandardMaterial({ map: makeCathedralClockTex(), roughness: 0.35, emissive: 0xfff3d0, emissiveMap: makeCathedralClockTex(), emissiveIntensity: 0.0 });
  const matRoseWin = new THREE.MeshStandardMaterial({ map: makeRoseWindowTex(), roughness: 0.25, emissive: 0xffffff, emissiveMap: makeRoseWindowTex(), emissiveIntensity: 0.12 });
  const matStonePaver = new THREE.MeshStandardMaterial({ map: makeStonePaverTex(), roughness: 0.88 });
  const matSlate = new THREE.MeshStandardMaterial({ color: 0x454e59, roughness: 0.80 });
  const matCham = new THREE.MeshStandardMaterial({ map: makeChamBrickTex(), roughness: 0.88 });                 // gạch nung đỏ cam Tháp Bà Po Nagar
  const matChamDark = new THREE.MeshStandardMaterial({ color: 0x7d3a24, roughness: 0.92 });
  const matTempleGold = new THREE.MeshStandardMaterial({ color: 0xe3cf9a, roughness: 0.82 });                     // Chùa Long Sơn
  const matTempleRoof = new THREE.MeshStandardMaterial({ color: 0xb23e28, roughness: 0.78 });
  const matBuddhaWhite = new THREE.MeshStandardMaterial({ color: 0xf6f6f3, roughness: 0.56 });                    // Kim Thân Phật Tổ
  const matBuddhaHair = new THREE.MeshStandardMaterial({ color: 0x3b4048, roughness: 0.72 });
  const matLongSonDrum = new THREE.MeshStandardMaterial({ map: makeLongSonDrumTex(), roughness: 0.78 });
  const matPagodaSign = new THREE.MeshStandardMaterial({ map: makePagodaSignTex('CHÙA LONG SƠN'), roughness: 0.45 });
  const matChoDamSign = new THREE.MeshStandardMaterial({ map: makePagodaSignTex('CHỢ ĐẦM', '#d47a2a', '#24180c'), roughness: 0.48 });
  const matChoDamOrange = new THREE.MeshStandardMaterial({ color: 0xd47a2a, roughness: 0.58 });
  const matChoDamBannerTex = makeChoDamBannerTex();
  matChoDamBannerTex.wrapS = THREE.RepeatWrapping;
  matChoDamBannerTex.wrapT = THREE.ClampToEdgeWrapping;
  matChoDamBannerTex.repeat.set(4, 1);
  const matChoDamBanner = new THREE.MeshStandardMaterial({ map: matChoDamBannerTex, roughness: 0.50, side: THREE.DoubleSide });
  const matChoDamRoof = new THREE.MeshStandardMaterial({ color: 0xb04832, roughness: 0.82, flatShading: true });
  const matChoDamApron = new THREE.MeshStandardMaterial({ color: 0x7aa395, roughness: 0.78 });
  const matChoDamBlue = new THREE.MeshStandardMaterial({ color: 0x1e3a5f, roughness: 0.65 });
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
  // Thẻ lá botanical alpha-cutout dùng chung cho cây quanh Tháp Bà Po Nagar (đồng bộ phong cách cây phố!)
  const makeLmLeafTex = () => makeLmCanvasTex(256, 256, (ctx) => {
    ctx.clearRect(0, 0, 256, 256);
    const cols = ['#1f4f20', '#2b6a27', '#3a802d', '#4c9436'];
    for (let i = 0; i < 42; i++) {
      const a = i * 2.39996;
      const r = Math.sqrt((i + 0.5) / 42) * 88;
      const lx = 128 + Math.cos(a) * r, ly = 128 + Math.sin(a) * r;
      ctx.save(); ctx.translate(lx, ly); ctx.rotate(a + 0.4);
      ctx.fillStyle = cols[i % 4];
      ctx.beginPath(); ctx.ellipse(0, 0, 28, 13, 0, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }
  });
  const matLeafCards = new THREE.MeshStandardMaterial({ map: makeLmLeafTex(), alphaTest: 0.42, side: THREE.DoubleSide, roughness: 0.80 });
  const matTrunk = new THREE.MeshStandardMaterial({ color: 0x4c3626, roughness: 0.95 });
  const matBoatBlue = new THREE.MeshStandardMaterial({ color: 0x1e5c8c, roughness: 0.78 });
  const khTex = makeKhanhHoaMedallionTex();
  const matKhanhHoa = new THREE.MeshStandardMaterial({ map: khTex, roughness: 0.35, emissive: 0xbae6fd, emissiveMap: khTex, emissiveIntensity: 0.22 });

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
      // Nhà thờ Đá / Nhà thờ Núi (chuẩn ảnh du khách & final_step_22.png):
      // Đồi tròn lát đá xám + tường chắn có lỗ châu mai + 10 tượng thánh trắng + 3 vòm Gothic mặt tiền + cửa hoa hồng + tháp đồng hồ 3 tầng!
      const hY = y0 + 2.8;
      // Nền đồi tròn lát đá + tường đá kè xung quanh
      addM(matGothicStone, new THREE.CylinderGeometry(25.4, 26.8, 2.8, 32), 0, y0 + 1.4, 0, 0, 0, 0, 1, 1, 1, false);
      addM(matStonePaver, new THREE.CylinderGeometry(24.8, 24.8, 0.16, 32), 0, hY + 0.04, 0, 0, 0, 0, 1, 1, 1, false);
      for (let i = 0; i < 20; i++) {
        const a = (i / 20) * Math.PI * 2;
        if (Math.abs(Math.atan2(Math.sin(a - Math.PI), Math.cos(a - Math.PI))) < 0.24) continue; // chừa lối cầu thang chính (-X)
        const sx = Math.cos(a) * 24.6, sz = Math.sin(a) * 24.6;
        addBox(matGothicStone, 0.95, 1.38, 8.0, sx, hY + 0.69, sz, -a, true);
        addBox(matStoneTrim, 1.12, 0.24, 8.2, sx, hY + 1.44, sz, -a, false);
        if (i % 2 === 0) {
          // 10 tượng thánh đá trắng dọc lan can vòng cung
          addBox(matStoneTrim, 0.85, 0.9, 0.85, sx * 0.985, hY + 1.55, sz * 0.985, 0, false);
          addM(matWhite, new THREE.CylinderGeometry(0.24, 0.30, 1.85, 7), sx * 0.985, hY + 2.9, sz * 0.985, 0, 0, 0, 1, 1, 1, false);
          addM(matWhite, new THREE.SphereGeometry(0.22, 8, 6), sx * 0.985, hY + 4.02, sz * 0.985, 0, 0, 0, 1, 1, 1, false);
        }
      }
      // Cầu thang đá rộng phía mặt tiền (-X)
      for (let st = 0; st < 6; st++) {
        addBox(matStoneTrim, 1.1, 0.48, 8.6, -24.5 - st * 0.9, y0 + 2.5 - st * 0.42, 0, 0, false);
      }

      const naveW = 32.0, naveD = 14.8, frontX = -15.6;
      // Thân chính nhà thờ + mái ngói xám tối hai dốc chạy dọc trục X (chuẩn kiến trúc Gothic)
      addBox(matGothicStone, naveW, 11.8, naveD, 0.4, hY + 5.9, 0);
      addBox(matStoneTrim, naveW + 0.6, 0.55, naveD + 0.6, 0.4, hY + 11.9, 0, 0, false);
      const naveRoofShape = new THREE.Shape();
      naveRoofShape.moveTo(-naveD * 0.52, 0);
      naveRoofShape.lineTo(naveD * 0.52, 0);
      naveRoofShape.lineTo(0, 4.2);
      naveRoofShape.closePath();
      const roofGeo = new THREE.ExtrudeGeometry(naveRoofShape, { depth: naveW - 1.2, bevelEnabled: false });
      roofGeo.rotateY(Math.PI * 0.5);
      addM(matSlate, roofGeo, frontX + 1.8, hY + 12.1, 0, 0, 0, 0, 1, 1, 1, true);

      // 7 khoang hành lang vòm nhọn bên ngoài 2 bên hông (side arcade + clerestory lancets)
      for (const side of [-1, 1]) {
        const arcZ = side * (naveD * 0.5 + 1.35);
        addBox(matGothicStone, naveW - 1.5, 5.8, 2.2, 1.0, hY + 2.9, arcZ);
        addBox(matStoneTrim, naveW - 1.2, 0.65, 2.5, 1.0, hY + 6.0, arcZ, 0, false);
        for (let b = -3; b <= 3; b++) {
          const bx = 1.0 + b * 4.2;
          addBox(matStoneTrim, 0.62, 12.2, 0.65, bx + 2.1, hY + 6.1, side * (naveD * 0.5 + 0.15), 0, false);
          addBox(matGlassBlue, 1.45, 3.8, 0.30, bx, hY + 2.5, side * (naveD * 0.5 + 2.42), 0, false); // cửa vòm dưới
          addBox(matGlassBlue, 1.15, 3.4, 0.26, bx, hY + 9.0, side * (naveD * 0.5 + 0.18), 0, false); // cửa sổ clerestory trên
          // Răng cưa châu mai dọc mái hiên hành lang
          addBox(matStoneTrim, 1.3, 0.72, 0.45, bx, hY + 6.6, side * (naveD * 0.5 + 2.25), 0, false);
        }
      }

      // Mặt tiền Gothic đối xứng 3 vòm lớn (2 cánh portico mở 2 bên + cổng chính giữa!)
      for (const side of [-1, 1]) {
        // Cánh portico vòm ngoài tạo mặt tiền 3 vòm đặc trưng
        addBox(matGothicStone, 4.2, 9.6, 4.6, frontX + 1.4, hY + 4.8, side * 9.8);
        addBox(matStoneTrim, 4.6, 0.7, 5.0, frontX + 1.4, hY + 9.8, side * 9.8, 0, false);
        addBox(matGlassBlue, 0.4, 5.8, 2.5, frontX - 0.68, hY + 3.4, side * 9.8, 0, false);
        addBox(matStoneTrim, 0.55, 0.85, 1.2, frontX - 0.6, hY + 10.4, side * (9.8 - 1.4), 0, false);
        addBox(matStoneTrim, 0.55, 0.85, 1.2, frontX - 0.6, hY + 10.4, side * (9.8 + 1.4), 0, false);
        // Cửa kính nhọn cánh bên + 2 cây trắc bách diệp hình nón trong chậu đất nung đỏ trước cửa!
        addBox(matGlassBlue, 0.32, 4.8, 1.9, frontX - 0.12, hY + 7.2, side * 5.2, 0, false);
        addM(matCham, new THREE.CylinderGeometry(0.68, 0.52, 1.05, 8), frontX - 4.2, hY + 0.52, side * 3.8, 0, 0, 0, 1, 1, 1, false);
        addM(matCypress, new THREE.ConeGeometry(1.18, 2.0, 10), frontX - 4.2, hY + 1.95, side * 3.8, 0, 0, 0, 1, 1, 1, true);
        addM(matCypress, new THREE.ConeGeometry(0.95, 1.9, 10), frontX - 4.2, hY + 3.05, side * 3.8, 0, 0.35, 0, 1, 1, 1, true);
        addM(matCypress, new THREE.ConeGeometry(0.65, 1.6, 10), frontX - 4.2, hY + 4.10, side * 3.8, 0, 0.7, 0, 1, 1, 1, true);
      }

      // Tháp chuông/đồng hồ vuông 3 tầng kiểu Pháp (38 m, KHÔNG có kim nhọn dài, đỉnh bằng châu mai + 4 chóp góc + thánh giá!)
      const tx = frontX + 2.8;
      const portalX = tx - 3.82; // đặt cổng chính, 3 cửa lancet & cửa hoa hồng NGAY TRÊN MẶT TRƯỚC (-X) của tháp chuông!
      // Cổng chính gỗ nâu đỏ + bậc đá + hồi tam giác nhọn + 3 cửa kính lancet + cửa hoa hồng!
      addBox(matStoneTrim, 2.4, 0.48, 5.6, portalX - 1.0, hY + 0.24, 0, 0, false);
      addBox(matWoodDoor, 0.45, 4.8, 3.4, portalX - 0.18, hY + 2.8, 0, 0, false);
      addBox(matStoneTrim, 0.55, 5.2, 0.45, portalX - 0.28, hY + 2.8, -1.85, 0, false);
      addBox(matStoneTrim, 0.55, 5.2, 0.45, portalX - 0.28, hY + 2.8, 1.85, 0, false);
      // Hồi tam giác trên cửa chính
      const gable = new THREE.ConeGeometry(2.6, 2.4, 4);
      gable.rotateY(Math.PI * 0.25);
      addM(matStoneTrim, gable, portalX - 0.28, hY + 6.4, 0, 0, 0, 0, 0.28, 1.0, 1.25, false);
      // 3 cửa sổ kính màu mảnh (lancets) & cửa hoa hồng tròn phía trên!
      for (const lz of [-1.05, 0, 1.05]) {
        addBox(matGlassBlue, 0.30, 4.2, 0.65, portalX - 0.16, hY + 9.2, lz, 0, false);
      }
      addM(matRoseWin, new THREE.CylinderGeometry(1.75, 1.75, 0.28, 20), portalX - 0.20, hY + 13.6, 0, 0, 0, Math.PI * 0.5, 1, 1, 1, false);

      addBox(matGothicStone, 7.6, 17.5, 7.6, tx, hY + 8.75, 0);
      addBox(matStoneTrim, 8.2, 0.65, 8.2, tx, hY + 17.6, 0, 0, false);
      addBox(matGothicStone, 6.4, 10.2, 6.4, tx, hY + 22.8, 0);
      addBox(matStoneTrim, 7.0, 0.55, 7.0, tx, hY + 27.9, 0, 0, false);
      addBox(matGothicStone, 6.8, 3.6, 6.8, tx, hY + 29.8, 0); // tầng đồng hồ
      addBox(matStoneTrim, 7.4, 0.65, 7.4, tx, hY + 31.8, 0, 0, false); // phào mái tháp
      // 3 khe chuông lá sách dọc trên cả 4 mặt tầng chuông
      for (const off of [-1.4, 0, 1.4]) {
        addBox(matSlate, 6.62, 6.2, 0.65, tx, hY + 22.8, off, 0, false);
        addBox(matSlate, 0.65, 6.2, 6.62, tx + off, hY + 22.8, 0, 0, false);
      }
      // Mặt đồng hồ trắng tròn trên 3 mặt (mặt tiền -X & 2 hông ±Z)
      addM(matClockFace, new THREE.CylinderGeometry(1.55, 1.55, 0.24, 20), tx - 3.45, hY + 29.8, 0, 0, 0, Math.PI * 0.5, 1, 1, 1, false);
      addM(matClockFace, new THREE.CylinderGeometry(1.45, 1.45, 0.24, 20), tx, hY + 29.8, 3.45, Math.PI * 0.5, 0, 0, 1, 1, 1, false);
      addM(matClockFace, new THREE.CylinderGeometry(1.45, 1.45, 0.24, 20), tx, hY + 29.8, -3.45, Math.PI * 0.5, 0, 0, 1, 1, 1, false);
      // 4 chóp đá góc nhỏ + bệ bậc & thánh giá đá/vàng trên đỉnh tháp chuông!
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          addM(matStoneTrim, new THREE.ConeGeometry(0.55, 1.6, 4), tx + sx * 3.15, hY + 32.9, sz * 3.15, 0, Math.PI * 0.25, 0, 1, 1, 1, false);
        }
      }
      addBox(matStoneTrim, 2.2, 1.1, 2.2, tx, hY + 32.6, 0, 0, false);
      addBox(matGoldTrim, 0.42, 4.4, 0.42, tx, hY + 35.1, 0, 0, false);
      addBox(matGoldTrim, 2.1, 0.40, 0.40, tx, hY + 35.7, 0, 0, false);
      addLocalBoxCollider(RAPIER, world, cx, y0 + 10, cz, naveW + 6, 20, naveD + 6, yaw);

    } else if (style === 'ponagar') {
      // Tháp Bà Po Nagar (chuẩn ảnh du khách):
      // Đồi cây xanh nhiều tán + sân thượng lát đá xám + tiền đình Mandapa 10 cột bát giác gạch + cầu thang dốc chính giữa + 4 tháp Chăm khác dáng!
      addBox(matParkLawn, 72, 1.4, 58, 0, y0 + 0.7, 0, 0, false);
      // Bệ sân thượng lát đá xám vuông & tường kè gạch Chăm
      addBox(matChamDark, 39, 2.6, 30, -3.5, y0 + 2.0, 0);
      addBox(matStonePaver, 37.5, 0.18, 28.5, -3.5, y0 + 3.35, 0, 0, false);
      // Tiền đình Mandapa phía Đông (+X): nền lát đá + 2 hàng 5 cột gạch bát giác cao có đầu cột xoè + 2 hàng cột thấp ngoài!
      addBox(matStonePaver, 16.5, 1.1, 22.0, 21.5, y0 + 1.05, 0, 0, false);
      for (let iz = -2; iz <= 2; iz++) {
        for (const sx of [-1, 1]) {
          // 10 cột bát giác chính
          const colX = 21.5 + sx * 3.1, colZ = iz * 3.8;
          addM(matCham, new THREE.CylinderGeometry(0.56, 0.62, 5.4, 8), colX, y0 + 1.6 + 2.7, colZ, 0, 0, 0, 1, 1, 1, true);
          addBox(matChamDark, 1.55, 0.45, 1.55, colX, y0 + 7.1, colZ, 0, false);
          // Hàng cột ngắn phía ngoài
          addM(matCham, new THREE.CylinderGeometry(0.42, 0.46, 3.2, 8), 21.5 + sx * 6.8, y0 + 1.6 + 1.6, colZ, 0, 0, 0, 1, 1, 1, false);
        }
      }
      // Cầu thang dốc chính giữa nối Mandapa lên sân thượng tháp
      for (let st = 0; st < 7; st++) {
        addBox(matStonePaver, 1.2, 0.36, 4.8, 12.2 + st * 0.85, y0 + 3.2 - st * 0.28, 0, 0, false);
      }
      addBox(matChamDark, 6.2, 1.6, 0.55, 14.8, y0 + 2.4, -2.6, 0, false);
      addBox(matChamDark, 6.2, 1.6, 0.55, 14.8, y0 + 2.4, 2.6, 0, false);

      // Helper dựng tháp Chăm có trụ góc, tiền sảnh vòm nhọn hướng Đông & mái giật cấp gắn tháp góc
      const addChamTower = (tx, tz, bw, th, withTurrets = true, smoothPyramid = false) => {
        const baseY = y0 + 3.4;
        const bodyH = th * 0.52;
        addBox(matCham, bw, bodyH, bw, tx, baseY + bodyH * 0.5, tz);
        // Trụ bổ tường dọc thân tháp
        for (const sx of [-1, 1]) {
          for (const sz of [-1, 1]) {
            addBox(matChamDark, bw * 0.16, bodyH, bw * 0.16, tx + sx * bw * 0.46, baseY + bodyH * 0.5, tz + sz * bw * 0.46, 0, false);
          }
        }
        // Tiền sảnh vòm cửa nhọn hướng Đông (+X)
        addBox(matCham, bw * 0.42, bodyH * 0.72, bw * 0.58, tx + bw * 0.62, baseY + bodyH * 0.36, tz);
        const porchGable = new THREE.ConeGeometry(bw * 0.38, bw * 0.48, 4);
        porchGable.rotateY(Math.PI * 0.25);
        addM(matChamDark, porchGable, tx + bw * 0.62, baseY + bodyH * 0.88, tz, 0, 0, 0, 0.75, 1.0, 1.0, false);
        addBox(matSlate, 0.4, bodyH * 0.48, bw * 0.24, tx + bw * 0.84, baseY + bodyH * 0.24, tz, 0, false);
        // Mái tháp
        if (smoothPyramid) {
          const pyr = new THREE.ConeGeometry(bw * 0.72, th * 0.48, 4);
          pyr.rotateY(Math.PI * 0.25);
          addM(matCham, pyr, tx, baseY + bodyH + th * 0.24, tz, 0, 0, 0, 1, 1, 1, true);
        } else {
          let curY = baseY + bodyH;
          const tiers = 4;
          for (let ti = 0; ti < tiers; ti++) {
            const sc = 1.0 - ti * 0.20;
            const tH = (th * 0.42) / tiers;
            addBox(matChamDark, bw * sc + 0.35, 0.45, bw * sc + 0.35, tx, curY + 0.2, tz, 0, false);
            addBox(matCham, bw * sc * 0.88, tH, bw * sc * 0.88, tx, curY + 0.45 + tH * 0.5, tz);
            if (withTurrets && ti < 3) {
              for (const sx of [-1, 1]) {
                for (const sz of [-1, 1]) {
                  const tPos = bw * sc * 0.44;
                  addM(matChamDark, new THREE.ConeGeometry(bw * sc * 0.11, tH * 0.95, 4), tx + sx * tPos, curY + 0.45 + tH * 0.82, tz + sz * tPos, 0, Math.PI * 0.25, 0, 1, 1, 1, false);
                }
              }
            }
            curY += 0.45 + tH;
          }
          addM(matChamDark, new THREE.SphereGeometry(bw * 0.14, 10, 8), tx, curY + bw * 0.12, tz, 0, 0, 0, 1, 1.35, 1, false);
        }
      };
      addChamTower(-5.0, -2.5, 9.2, 23.0, true, false);  // Tháp Chính Po Nagar Kalan
      addChamTower(-4.5, 9.5, 6.4, 14.5, false, true);   // Tháp Nam mái chóp nhọn trơn
      addChamTower(-13.0, -10.5, 5.8, 12.6, true, false);// Tháp Tây Bắc
      addChamTower(3.8, -9.8, 4.4, 9.5, false, false);   // Miếu Đông Nam nhỏ

      // Vành cây xanh tán đa tầng bao quanh đồi tháp (bỏ Dodecahedron khối đá thô!)
      for (let i = 0; i < 24; i++) {
        const a = (i / 24) * Math.PI * 2;
        const rr = 26.0 + (i % 3) * 4.5;
        const tx = Math.cos(a) * rr * 1.12, tz = Math.sin(a) * rr * 0.86;
        if (Math.abs(a) < 0.35 && tx > 20) continue; // chừa thoáng mặt trước Mandapa
        const sc = 0.88 + (i % 4) * 0.16;
        addM(matTrunk, new THREE.CylinderGeometry(0.24, 0.38, 4.0 * sc, 7), tx, y0 + 1.4 + 2.0 * sc, tz, 0, 0, 0, 1, 1, 1, false);
        for (let ci = 0; ci < 12; ci++) {
          const phi = ci * 2.39996 + i;
          const ct = (ci + 0.5) / 12;
          const cr = Math.pow(ct, 0.55) * 2.4 * sc;
          const cxCard = tx + Math.cos(phi) * cr;
          const czCard = tz + Math.sin(phi) * cr;
          const cyCard = y0 + 1.4 + (4.2 + (1 - ct * 0.45) * 1.9) * sc;
          const cSz = (2.6 + (ci % 3) * 0.4) * sc;
          addM(matLeafCards, new THREE.PlaneGeometry(cSz, cSz * 0.88), cxCard, cyCard, czCard, (ci % 2 ? 0.55 : -0.45), phi, 0.25, 1, 1, 1, false);
        }
      }
      addLocalBoxCollider(RAPIER, world, cx, y0 + 6, cz, 34, 12, 26, yaw);

    } else if (style === 'longson') {
      // Chùa Long Sơn (Tam quan mái cong đỏ + chữ vàng CHÙA LONG SƠN) & Kim Thân Phật Tổ điêu khắc chi tiết!
      // 1) Cổng Tam Quan & Chánh Điện phía trước
      addBox(matTempleGold, 22, 6.2, 14, 0, y0 + 3.1, 0);
      addBox(matTempleRoof, 26, 1.4, 18, 0, y0 + 6.7, 0);
      addBox(matTempleRoof, 19.5, 1.8, 12.5, 0, y0 + 8.3, 0);
      // Góc mái cong hếch & Bánh xe Pháp luân vàng
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          addM(matTempleRoof, new THREE.ConeGeometry(1.4, 2.2, 4), sx * 12.8, y0 + 7.5, sz * 8.8, sx * 0.25, Math.PI * 0.25, -sz * 0.25, 1, 1, 1, false);
        }
      }
      addM(matGoldTrim, new THREE.TorusGeometry(1.25, 0.16, 8, 16), 0, y0 + 10.6, 0, 0, 0, 0, 1, 1, 1, false);
      addBox(matGoldTrim, 17.5, 0.42, 0.55, 0, y0 + 9.4, 0, 0, false);
      addM(matPagodaSign, new THREE.PlaneGeometry(7.6, 1.9), 0, y0 + 5.2, 7.12, 0, 0, 0, 1, 1, 1, false);
      addM(matPagodaSign, new THREE.PlaneGeometry(7.6, 1.9), 0, y0 + 5.2, -7.12, 0, Math.PI, 0, 1, 1, 1, false);
      // Lồng đèn đỏ treo trước cửa tam quan
      for (const lx of [-5.5, 0, 5.5]) {
        addM(matRedBrand, new THREE.SphereGeometry(0.45, 10, 8), lx, y0 + 5.6, 8.2, 0, 0, 0, 1, 1.25, 1, false);
      }

      // 2) Tượng Kim Thân Phật Tổ (24 m) điêu khắc thật trên đồi Trại Thủy
      const bx = 0, bz = -36, by = y0 + 6.5;
      addBox(matConcrete, 26, 6.5, 26, bx, y0 + 3.25, bz);
      // Sân lan can trắng & cờ Phật giáo ngũ sắc quanh sân tượng
      for (let i = 0; i < 4; i++) {
        const a = i * Math.PI * 0.5;
        addBox(matWhite, 25.0, 1.15, 0.6, bx + Math.sin(a) * 12.2, by + 0.58, bz + Math.cos(a) * 12.2, a, false);
      }
      const flagCols = [matBlueBrand, matGoldTrim, matRedBrand, matWhite, matTempleRoof];
      for (let f = 0; f < 10; f++) {
        const fx = bx - 10.8 + f * 2.4;
        addM(matSlate, new THREE.CylinderGeometry(0.035, 0.045, 2.5, 5), fx - 0.44, by + 1.85, bz + 12.2, 0, 0, 0, 1, 1, 1, false);
        addBox(flagCols[f % 5], 0.9, 1.15, 0.06, fx, by + 2.55, bz + 12.2, 0, false);
      }
      // Bệ đá xám bát giác 2 bậc + Trống bát giác gắn phù điêu lửa đỏ chư tăng (makeLongSonDrumTex!)
      addM(matSlate, new THREE.CylinderGeometry(7.8, 8.4, 0.9, 8), bx, by + 0.45, bz);
      addM(matConcrete, new THREE.CylinderGeometry(6.8, 7.2, 0.85, 8), bx, by + 1.32, bz);
      addM(matLongSonDrum, new THREE.CylinderGeometry(6.2, 6.4, 4.4, 8, 1, false), bx, by + 3.95, bz);
      if (buddhaRoot) {
        // Dùng mô hình Kim Thân Phật Tổ điêu khắc Blender (longson_buddha.glb) đặt khít mặt trống bát giác!
        const bInst = buddhaRoot.clone(true);
        const [bwx, bwz] = toW(bx, bz);
        bInst.position.set(bwx, by + 6.15, bwz);
        bInst.rotation.y = yaw;
        bInst.traverse((o) => {
          if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; }
        });
        group.add(bInst);
      } else {
        // Fallback nếu chưa nạp được GLB
        addM(matBuddhaWhite, new THREE.CylinderGeometry(6.6, 5.4, 1.4, 16), bx, by + 6.85, bz);
        addM(matBuddhaWhite, new THREE.CylinderGeometry(2.65, 3.85, 7.6, 14), bx, by + 13.1, bz - 0.1);
        addM(matBuddhaWhite, new THREE.SphereGeometry(2.02, 14, 12), bx, by + 19.65, bz);
      }
      addLocalBoxCollider(RAPIER, world, cx, y0 + 4, cz, 22, 8, 15, yaw);

    } else if (style === 'chodam') {
      // Chợ Đầm Nha Trang (chuẩn ảnh thực tế final_step_61.png!):
      // Chợ Đầm Tròn mái sen xếp ly đỏ gạch + vòng răng cưa bê tông trắng + mái che xanh ngọc + bảng đỏ cong
      // + Toà nhà Chợ Đầm mới (2021+) mái xanh dương phía sau + Cổng chào cam 3 nhịp phía trước!
      const rad = Math.min(31, Math.max(24, Math.min(w, d) * 0.28));
      addM(matConcrete, new THREE.CylinderGeometry(rad * 0.84, rad * 0.88, 7.6, 28), 0, y0 + 3.8, 0);
      // Hàng cột tròn trắng đỡ vành mái hiên xanh ngọc bên ngoài
      for (let c = 0; c < 18; c++) {
        const a = (c / 18) * Math.PI * 2;
        addM(matWhite, new THREE.CylinderGeometry(0.45, 0.52, 7.6, 8), Math.sin(a) * rad * 1.07, y0 + 3.8, Math.cos(a) * rad * 1.07, 0, 0, 0, 1, 1, 1, false);
      }
      // Vành mái hiên dưới xanh ngọc nhạt xoè rộng (pale teal cantilevered lower apron)
      addM(matChoDamApron, new THREE.CylinderGeometry(rad * 1.18, rad * 1.16, 0.85, 32), 0, y0 + 7.9, 0, 0, 0, 0, 1, 1, 1, false);
      // Dải băng rôn cong chữ đỏ "TRUNG TÂM THƯƠNG MẠI NHA TRANG"
      addM(matChoDamBanner, new THREE.CylinderGeometry(rad * 1.175, rad * 1.175, 1.45, 36, 1, true), 0, y0 + 9.0, 0, 0, 0, 0, 1, 1, 1, false);
      // Vòng clerestory răng cưa bê tông trắng (18 mặt gập chữ V với khe gió tối)
      addM(matSlate, new THREE.CylinderGeometry(rad * 0.80, rad * 0.82, 2.8, 28), 0, y0 + 10.6, 0, 0, 0, 0, 1, 1, 1, false);
      for (let i = 0; i < 18; i++) {
        const a = (i / 18) * Math.PI * 2;
        addM(matWhite, new THREE.ConeGeometry(rad * 0.19, 3.1, 3), Math.sin(a) * rad * 0.83, y0 + 10.9, Math.cos(a) * rad * 0.83, 0, a, 0, 1.0, 1.0, 0.72, false);
      }
      // Mái hoa sen xếp ly ĐỎ GẠCH đặc trưng Chợ Đầm Tròn + 18 gân múi nghiêng ôm sát độ dốc mái + giếng trời trung tâm!
      addM(matChoDamRoof, new THREE.CylinderGeometry(rad * 0.24, rad * 0.88, 3.8, 24), 0, y0 + 13.7, 0);
      for (let i = 0; i < 18; i++) {
        const a = (i / 18) * Math.PI * 2;
        const ribGeo = new THREE.BoxGeometry(0.42, 0.48, rad * 0.61);
        ribGeo.rotateX(Math.atan2(3.8, rad * 0.64));
        addM(matWhite, ribGeo, Math.sin(a) * rad * 0.54, y0 + 13.72, Math.cos(a) * rad * 0.54, 0, a, 0, 1, 1, 1, false);
      }
      addM(matWhite, new THREE.CylinderGeometry(rad * 0.22, rad * 0.24, 2.0, 18), 0, y0 + 16.0, 0, 0, 0, 0, 1, 1, 1, false);
      // Cờ đuôi nheo nhiều màu trên nóc vành băng rôn
      const penCols = [matRedBrand, matGoldTrim, matBlueBrand, matGlowEmerald];
      for (let p = 0; p < 16; p++) {
        const a = (p / 16) * Math.PI * 2;
        addBox(penCols[p % 4], 0.12, 2.4, 0.75, Math.sin(a) * rad * 1.15, y0 + 11.4, Math.cos(a) * rad * 1.15, a, false);
      }

      // Toà nhà Chợ Đầm MỚI (2021+) chữ U trắng kem 3 tầng mái xanh dương sẫm — cách Chợ Đầm Tròn 6 m sân đi bộ!
      const rearZ = -rad - 24.5;
      addBox(matCream, 66.0, 12.8, 16.0, 0, y0 + 6.4, rearZ);
      addBox(matChoDamBlue, 68.0, 3.4, 18.0, 0, y0 + 14.3, rearZ);
      addBox(matWhite, 16.0, 15.2, 18.2, 0, y0 + 7.6, rearZ + 1.5); // sảnh chính giữa
      addM(matChoDamBlue, new THREE.ConeGeometry(12.2, 4.6, 4), 0, y0 + 17.5, rearZ + 1.5, 0, Math.PI * 0.25, 0, 1.15, 1, 1.25, false);
      for (let b = -4; b <= 4; b++) {
        addBox(matGlassBlue, 4.2, 5.2, 16.3, b * 6.8, y0 + 3.4, rearZ, 0, false);
        addBox(matGlassBlue, 4.2, 3.8, 16.3, b * 6.8, y0 + 9.2, rearZ, 0, false);
      }
      for (const sx of [-1, 1]) {
        addBox(matCream, 14.0, 11.8, 20.0, sx * 29.0, y0 + 5.9, rearZ + 11.0);
        addBox(matChoDamBlue, 15.4, 3.0, 21.2, sx * 29.0, y0 + 13.2, rearZ + 11.0);
      }

      // Cổng chào 3 nhịp MÀU CAM "CHỢ ĐẦM" phía trước đường (có chân đế đá trắng & gờ mái phào!)
      const gateZ = rad + 12.5;
      addBox(matChoDamOrange, 16.8, 2.2, 1.25, 0, y0 + 7.2, gateZ);
      addBox(matWhite, 17.6, 0.36, 1.65, 0, y0 + 8.48, gateZ, 0, false);
      for (const gx of [-7.5, -2.5, 2.5, 7.5]) {
        addBox(matWhite, 1.5, 0.55, 1.65, gx, y0 + 0.275, gateZ, 0, false);
        addBox(matChoDamOrange, 1.1, 6.5, 1.2, gx, y0 + 3.55, gateZ);
      }
      addM(matChoDamSign, new THREE.PlaneGeometry(11.0, 1.95), 0, y0 + 7.2, gateZ + 0.66, 0, 0, 0, 1, 1, 1, false);
      addM(matChoDamSign, new THREE.PlaneGeometry(11.0, 1.95), 0, y0 + 7.2, gateZ - 0.66, 0, Math.PI, 0, 1, 1, 1, false);

      addLocalBoxCollider(RAPIER, world, cx, y0 + 6, cz, rad * 1.65, 12, rad * 1.65, yaw);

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
      // Nha Trang Lodge Hotel (42 Trần Phú): mở rộng nhẹ bao khối (+5%) bọc trọn khối OSM bên trong → xoá triệt để Z-fighting mặt Đông!
      const tw = Math.max(21.6, w * 1.05), td = Math.max(15.6, d * 1.05);
      addBox(matWhite, tw, 8.2, td, 0, y0 + 4.1, 0);
      addBox(matGlassBlue, tw * 0.96, h - 10.6, td * 0.96, 0, y0 + 8.2 + (h - 10.6) * 0.5, 0, 0, false);
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          addBox(matWhite, 2.1, h - 2.5, 2.1, sx * (tw * 0.495), y0 + (h - 2.5) * 0.5, sz * (td * 0.495), 0, false);
        }
      }
      addBox(matBlueBrand, tw + 1.2, 2.8, td + 1.2, 0, y0 + h - 1.4, 0, 0, false);
      addSign('lm_lodge', tw * 0.53 + 0.35, y0 + h - 1.4, 0, Math.PI * 0.5, 18, 3.2, false);
      addSign('lm_lodge', 0, y0 + h - 1.4, td * 0.53 + 0.35, 0, 18, 3.2, false);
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

  // Chi tiết đặc trưng từ ảnh thực tế đường Trần Phú (baokhanhhoa.vn & dashcam 2024–2025):
  // 1) Khung cổng chào LED giàn thép trắng bắc ngang Trần Phú (biểu tượng "KHÁNH HÒA" + hoa mai vàng + chim én xanh!)
  for (const [az, ax, ayaw] of [[190, -24.5, 0.11], [28, -41.8, 0.11], [-240, -54.6, 0.08]]) {
    const halfSpan = 12.8;
    const ca = Math.cos(ayaw), sa = Math.sin(ayaw);
    const trussW = (lx, ly, lz) => [ax + lx * ca + lz * sa, ly, az - lx * sa + lz * ca];
    // 2 trụ giàn thép trắng đứng trên 2 mép vỉa hè (chừa thông thoáng toàn bộ lòng đường 25 m!)
    for (const side of [-1, 1]) {
      const px = side * halfSpan;
      for (const lz of [-0.34, 0.34]) {
        const [wx, wy, wz] = trussW(px, 4.35, lz);
        B.addBox(matWhite, 0.24, 8.7, 0.24, wx, wy, wz, ayaw, false);
      }
      for (let h = 1.4; h <= 7.8; h += 1.6) {
        const [wx, wy, wz] = trussW(px, h, 0);
        B.addBox(matWhite, 0.16, 0.14, 0.72, wx, wy, wz, ayaw, false);
      }
    }
    // Dầm giàn thép ngang 2 thanh song song (y = 7.25 m và 8.65 m) + thanh giằng chéo chữ X/Z
    for (const by of [7.25, 8.65]) {
      for (const lz of [-0.28, 0.28]) {
        const [wx, wy, wz] = trussW(0, by, lz);
        B.addBox(matWhite, halfSpan * 2 + 0.6, 0.18, 0.18, wx, wy, wz, ayaw, false);
      }
    }
    for (let sx = -11.4; sx <= 11.4; sx += 2.28) {
      const [wx, wy, wz] = trussW(sx, 7.95, 0);
      B.addBox(matWhite, 0.12, 1.42, 0.56, wx, wy, wz, ayaw, false);
      const [dx, dy, dz] = trussW(sx + 1.14, 7.95, 0.26);
      B.add(matWhite, new THREE.BoxGeometry(0.10, 2.15, 0.10), dx, dy, dz, 0, ayaw, sx >= 0 ? -0.98 : 0.98, 1, 1, 1, false);
    }
    // Huy hiệu tròn trung tâm "KHÁNH HÒA" 2 mặt
    const [mx, my, mz] = trussW(0, 7.95, 0);
    B.add(matWhite, new THREE.CylinderGeometry(1.55, 1.55, 0.22, 20), mx, my, mz, Math.PI * 0.5, ayaw, 0, 1, 1, 1, false);
    const [mfX, mfY, mfZ] = trussW(0, 7.95, 0.14);
    const [mbX, mbY, mbZ] = trussW(0, 7.95, -0.14);
    B.add(matKhanhHoa, new THREE.CircleGeometry(1.42, 20), mfX, mfY, mfZ, 0, ayaw, 0, 1, 1, 1, false);
    B.add(matKhanhHoa, new THREE.CircleGeometry(1.42, 20), mbX, mbY, mbZ, 0, ayaw + Math.PI, 0, 1, 1, 1, false);
    // Hoa mai vàng & dải cánh chim én xanh ngọc trang trí 2 bên giàn thép
    for (const side of [-1, 1]) {
      const [fx, fy, fz] = trussW(side * 5.8, 7.95, 0);
      B.add(matGlowWarm, new THREE.CylinderGeometry(1.05, 1.05, 0.22, 5), fx, fy, fz, Math.PI * 0.5, ayaw, 0.3, 1, 1, 1, false);
      const [bx1, by1, bz1] = trussW(side * 3.5, 8.22, 0.36);
      B.add(matGlowEmerald, new THREE.BoxGeometry(2.1, 0.42, 0.14), bx1, by1, bz1, 0, ayaw, side * 0.18, 1, 1, 1, false);
      const [bx2, by2, bz2] = trussW(side * 8.6, 7.72, 0.36);
      B.add(matGlowEmerald, new THREE.BoxGeometry(2.3, 0.38, 0.14), bx2, by2, bz2, 0, ayaw, side * -0.15, 1, 1, 1, false);
      const [fx2, fy2, fz2] = trussW(side * 10.6, 8.05, 0.34);
      B.add(matGlowWarm, new THREE.CylinderGeometry(0.68, 0.68, 0.18, 5), fx2, fy2, fz2, Math.PI * 0.5, ayaw, 0, 1, 1, 1, false);
    }
  }

  // 1b) Đảo vòng xoay Ngã 6 Nhà Thờ Núi (tâm OSM thực tế: -845.8, -734.5, bán kính trong an toàn 11.8 m)
  {
    const nx = -845.8, nz = -734.5;
    B.add(matWhite, new THREE.CylinderGeometry(11.8, 12.0, 0.42, 32), nx, 0.36, nz, 0, 0, 0, 1, 1, 1, false);
    B.add(matParkLawn, new THREE.CylinderGeometry(11.2, 11.2, 0.52, 32), nx, 0.44, nz, 0, 0, 0, 1, 1, 1, false);
    // Ngôi sao 5 cánh luống hoa đỏ–vàng giữa vòng xoay
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      const sx = nx + Math.sin(a) * 4.9, sz = nz + Math.cos(a) * 4.9;
      B.addBox(matRedBrand, 2.2, 0.24, 7.8, sx, 0.78, sz, a, false);
      B.addBox(matGoldTrim, 0.85, 0.30, 6.2, sx, 0.86, sz, a, false);
    }
    // Vòng bụi cây xanh cắt tỉa quanh mép đảo vòng xoay
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      B.add(matFoliage, new THREE.CylinderGeometry(0.95, 1.1, 0.65, 8), nx + Math.sin(a) * 9.5, 0.92, nz + Math.cos(a) * 9.5, 0, 0, 0, 1, 1, 1, false);
    }
    // Bệ tượng đài bát giác trắng trung tâm cao 5.4 m
    B.add(matWhite, new THREE.CylinderGeometry(2.6, 3.0, 1.0, 8), nx, 1.15, nz, 0, 0, 0, 1, 1, 1, true);
    B.add(matWhite, new THREE.CylinderGeometry(1.45, 1.85, 3.4, 8), nx, 3.25, nz, 0, 0, 0, 1, 1, 1, true);
    B.add(matGoldTrim, new THREE.OctahedronGeometry(0.75, 0), nx, 5.45, nz, 0, 0, 0, 1, 1.35, 1, false);
    world.createCollider(
      RAPIER.ColliderDesc.cylinder(1.5, 11.8).setTranslation(nx, 1.5, nz).setFriction(0.8)
    );
  }
  // (Đã bỏ dải bụi cây hộp chữ nhật cũ đặt theo đường thẳng gần đúng vì lấn xuống làn phải Trần Phú phía Bắc;
  // cây bụi dải phân cách giữa đã được dựng bám chính xác tim đường OSM trong street_life.js!)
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
