import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createWaterShaderMaterial } from './textures.js?v=20261221aaa4';

function toNIWC(g) {
  const r = g.index ? g.toNonIndexed() : g.clone();
  if (!r.attributes.normal) r.computeVertexNormals();
  if (!r.attributes.uv) r.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(r.attributes.position.count * 2), 2));
  g.dispose();
  return r;
}

function makePineBranchTex() {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 256;
  const ctx = cv.getContext('2d');
  ctx.clearRect(0, 0, 256, 256);
  // Cành gỗ trung tâm mảnh
  ctx.strokeStyle = '#4a3525';
  ctx.lineWidth = 6;
  ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(128, 248); ctx.lineTo(128, 22); ctx.stroke();
  // Hàng trăm chùm lá kim thông Đà Lạt mọc tủa sang 2 bên với nhiều sắc độ xanh rừng tự nhiên
  const tones = ['#183920', '#214b27', '#2a5a2e', '#1c4223', '#336734'];
  for (let i = 0; i < 420; i++) {
    const t = i / 420;
    const cy = 238 - t * 214;
    const span = (1.0 - Math.pow(t, 1.35)) * 106 + 14;
    const side = (i % 2 === 0 ? 1 : -1);
    const r1 = Math.abs(Math.sin(i * 12.9898) * 43758.5453) % 1;
    const r2 = Math.abs(Math.sin(i * 78.233) * 19341.231) % 1;
    const bx = 128 + side * r1 * span * 0.85;
    const by = cy + (r2 - 0.5) * 18;
    const len = 18 + (1 - t * 0.4) * 26 * (0.6 + r2 * 0.6);
    const ang = -Math.PI * 0.5 + side * (0.45 + r1 * 0.72);
    ctx.strokeStyle = tones[i % tones.length];
    ctx.lineWidth = 2.6 + r2 * 1.8;
    ctx.beginPath();
    ctx.moveTo(bx, by);
    ctx.lineTo(bx + Math.cos(ang) * len, by + Math.sin(ang) * len);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function makeBarkNormalTex() {
  const w = 128, h = 256;
  const cv = document.createElement('canvas');
  cv.width = w; cv.height = h;
  const ctx = cv.getContext('2d');
  const img = ctx.createImageData(w, h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const f1 = Math.sin(x * 0.42 + Math.sin(y * 0.08) * 1.4);
      const f2 = Math.sin(x * 1.15 - y * 0.14) * 0.5;
      const nx = Math.max(-1, Math.min(1, (f1 * 0.55 + f2 * 0.35)));
      const ny = Math.max(-1, Math.min(1, Math.cos(y * 0.25 + x * 0.06) * 0.25));
      const k = (y * w + x) * 4;
      img.data[k + 0] = Math.round((nx * 0.5 + 0.5) * 255);
      img.data[k + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      img.data[k + 2] = 240;
      img.data[k + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(cv);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(2, 4);
  return t;
}

function makeMountainSkirtMaterial() {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.94, metalness: 0.02, side: THREE.DoubleSide });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vSkWPos;\nvarying vec3 vSkRPos;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvec4 _skW = modelMatrix * vec4(transformed, 1.0);\nvSkWPos = _skW.xyz;\nvSkRPos = _skW.xyz - cameraPosition;');
    sh.fragmentShader = sh.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vSkWPos;
        varying vec3 vSkRPos;
        float skHash(vec2 p) {
          vec3 p3 = fract(vec3(p.xyx) * 0.1031);
          p3 += dot(p3, p3.yzx + 33.33);
          return fract((p3.x + p3.y) * p3.z);
        }
        float skNoise(vec2 p) {
          vec2 i = floor(p); vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(skHash(i), skHash(i + vec2(1.0, 0.0)), u.x),
            mix(skHash(i + vec2(0.0, 1.0)), skHash(i + vec2(1.0, 1.0)), u.x), u.y
          );
        }
        float skFbm(vec2 p) {
          float v = 0.0; float a = 0.52;
          mat2 r = mat2(0.80, -0.60, 0.60, 0.80);
          for (int i = 0; i < 4; i++) { v += a * skNoise(p); p = r * p * 2.04; a *= 0.48; }
          return v;
        }`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        vec3 _sCr = cross(dFdx(vSkRPos), dFdy(vSkRPos));
        vec3 _sN = dot(_sCr, _sCr) > 1e-10 ? normalize(_sCr) : vec3(0.0, 1.0, 0.0);
        float _slope = 1.0 - abs(_sN.y);
        // Triplanar không sọc ngang: đá granite/basalt sắc nét trên vách dốc (>32%), cỏ rừng + đất đỏ trên sườn thoải
        vec2 _triUv = abs(_sN.x) > abs(_sN.z) ? vSkWPos.zy : vSkWPos.xy;
        float _rMacro = skFbm(_triUv * 0.22 + vec2(0.0, _triUv.x * 0.04));
        float _rDetail = skFbm(_triUv * 0.85 + vec2(2.4, -1.7));
        float _rCrack = abs(skNoise(_triUv * 0.55 + vec2(_rMacro * 2.4, _rDetail * 0.8)) - 0.5);
        float _rFine = skNoise(_triUv * 2.8);
        float _moss = smoothstep(0.54, 0.76, skFbm(vec2(_triUv.x * 0.28, _triUv.y * 0.11))) * smoothstep(0.75, 0.26, _slope);
        vec3 _rockCol = mix(vec3(0.14, 0.14, 0.13), vec3(0.40, 0.38, 0.34), _rMacro * 0.65 + _rDetail * 0.35) * (0.72 + 0.48 * smoothstep(0.025, 0.20, _rCrack)) * (0.86 + 0.26 * _rFine);
        _rockCol = mix(_rockCol, vec3(0.14, 0.26, 0.11), _moss * 0.78);
        // Sườn cỏ rừng Trường Sơn nhiều tầng FBM + dải đất đỏ ba-zan tự nhiên
        float _g1 = skFbm(vSkWPos.xz * 0.055);
        float _g2 = skNoise(vSkWPos.xz * 0.34);
        float _g3 = skNoise(vSkWPos.xz * 1.65);
        vec3 _grassCol = mix(vec3(0.13, 0.25, 0.10), vec3(0.24, 0.37, 0.16), _g1) * (0.84 + 0.24 * _g2 + 0.10 * _g3);
        _grassCol = mix(_grassCol, vec3(0.26, 0.20, 0.14), smoothstep(0.66, 0.85, skNoise(vSkWPos.xz * 0.14 + 5.1)) * 0.45);
        float _rockMask = smoothstep(0.26, 0.42, _slope);
        vec3 _terr = mix(_grassCol, _rockCol, _rockMask);
        // Sương mù chỉ nằm sâu dưới đáy thung lũng xa (hết mảng trắng nhạt trên cỏ gần!)
        float _vDist = length(vSkRPos);
        float _vMist = smoothstep(6.0, -5.0, vSkWPos.y) * smoothstep(68.0, 260.0, _vDist) * 0.45;
        diffuseColor.rgb = mix(_terr, vec3(0.64, 0.73, 0.80), _vMist);`
      );
  };
  m.customProgramCacheKey = () => 'ntMountainSkirt2';
  return m;
}

function makePassRoadMaterial(baseMat) {
  const m = baseMat ? baseMat.clone() : new THREE.MeshStandardMaterial({ color: 0x242830, roughness: 0.85 });
  m.side = THREE.DoubleSide;
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vPrWPos;\nvarying vec2 vPrUv;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvPrWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvPrUv = uv;');
    sh.fragmentShader = sh.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vPrWPos;
        varying vec2 vPrUv;
        float prHash(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
        float prNoise(vec2 p) { vec2 i = floor(p); vec2 f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f); return mix(mix(prHash(i), prHash(i + vec2(1.0, 0.0)), u.x), mix(prHash(i + vec2(0.0, 1.0)), prHash(i + vec2(1.0, 1.0)), u.x), u.y); }`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        float _uNorm = clamp(vPrUv.x / 1.5, 0.0, 1.0);
        float _edgeDirt = smoothstep(0.14, 0.0, min(_uNorm, 1.0 - _uNorm));
        float _wTrack = smoothstep(0.16, 0.04, abs(_uNorm - 0.28)) + smoothstep(0.16, 0.04, abs(_uNorm - 0.72));
        float _patch = smoothstep(0.66, 0.74, prNoise(vPrWPos.xz * 0.08 + 2.3)) * 0.22;
        vec3 _roadBase = mix(diffuseColor.rgb, vec3(0.135, 0.142, 0.152), 0.56) * (1.0 - _wTrack * 0.12 - _patch);
        diffuseColor.rgb = mix(_roadBase, vec3(0.28, 0.25, 0.20) * (0.85 + 0.3 * prNoise(vPrWPos.xz * 1.4)), _edgeDirt * 0.72);`
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        roughnessFactor = mix(0.84, 0.62, clamp(smoothstep(0.16, 0.04, abs(clamp(vPrUv.x / 1.5, 0.0, 1.0) - 0.28)) + smoothstep(0.16, 0.04, abs(clamp(vPrUv.x / 1.5, 0.0, 1.0) - 0.72)), 0.0, 1.0));`
      );
  };
  m.customProgramCacheKey = () => 'ntPassRoad1';
  return m;
}

// Shared Canvas Sign Texture generator (crisp high-DPI Vietnamese highway & landmark signs)
export function makeSignTexture(lines, opts = {}) {
  const w = opts.width || 512;
  const h = opts.height || 192;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = opts.bg || '#0b4f9c';
  ctx.fillRect(0, 0, w, h);

  if (opts.border !== false) {
    ctx.strokeStyle = opts.borderColor || '#ffffff';
    ctx.lineWidth = Math.max(4, Math.round(h * 0.035));
    ctx.strokeRect(8, 8, w - 16, h - 16);
  }

  ctx.fillStyle = opts.color || '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const fontSize = opts.fontSize || Math.round(h / (lines.length + 1.15));
  ctx.font = `bold ${fontSize}px "Segoe UI", Arial, sans-serif`;

  const step = h / (lines.length + 1);
  lines.forEach((line, i) => {
    ctx.fillText(line, w / 2, step * (i + 1));
  });

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

export function addTrimeshCollider(RAPIER, world, geometry, matrixWorld = null) {
  const posAttr = geometry.attributes.position;
  if (!posAttr || posAttr.count < 3) return null;

  const verts = new Float32Array(posAttr.count * 3);
  const v = new THREE.Vector3();
  for (let i = 0; i < posAttr.count; i++) {
    v.fromBufferAttribute(posAttr, i);
    if (matrixWorld) v.applyMatrix4(matrixWorld);
    verts[i * 3] = v.x;
    verts[i * 3 + 1] = v.y;
    verts[i * 3 + 2] = v.z;
  }

  let indices;
  if (geometry.index) {
    indices = new Uint32Array(geometry.index.array);
  } else {
    indices = new Uint32Array(posAttr.count);
    for (let i = 0; i < posAttr.count; i++) indices[i] = i;
  }

  const desc = RAPIER.ColliderDesc.trimesh(verts, indices).setFriction(0.95).setRestitution(0.02);
  return world.createCollider(desc);
}

export function addBoxCollider(RAPIER, world, cx, cy, cz, sx, sy, sz, yawRad = 0) {
  const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yawRad);
  const desc = RAPIER.ColliderDesc.cuboid(sx * 0.5, sy * 0.5, sz * 0.5)
    .setTranslation(cx, cy, cz)
    .setRotation({ x: q.x, y: q.y, z: q.z, w: q.w })
    .setFriction(0.9);
  return world.createCollider(desc);
}

// Smooth 3D Spline Highway + Continuous Terrain Skirt + Guardrails + Rapier TriMesh Collider
export function buildSplineRoad(RAPIER, world, parent, controlPts, opts = {}) {
  const width = opts.width || 14.0;
  const closed = !!opts.closed;
  const stepM = opts.stepM || 3.5;
  const asphaltMat = opts.asphaltMat;
  const withSkirt = !!opts.mountainSkirt;
  const cliffSide = opts.cliffSide || 0; // -1 left, +1 right, 0 none
  const guardrailSide = opts.guardrailSide || 0;
  // [SỬA] minY: không cho mặt đường lún xuống dưới độ cao này (đường cong Catmull-Rom hay "võng" xuống dưới cỏ)
  const minY = typeof opts.minY === 'number' ? opts.minY : -Infinity;
  // [SỬA] Bỏ qua va chạm lan can/vách đá ở mấy mét đầu và cuối (chỗ nối vào phố) để không chặn đường
  const edgeSkipM = typeof opts.edgeSkipM === 'number' ? opts.edgeSkipM : 30;

  const curve = new THREE.CatmullRomCurve3(
    controlPts.map((p) => new THREE.Vector3(p[0], p[1], p[2])),
    closed,
    'centripetal',
    0.45
  );
  const totalLen = curve.getLength();
  const divs = Math.max(12, Math.ceil(totalLen / stepM));

  const roadPos = [];
  const roadUV = [];
  const roadIdx = [];

  const markPos = [];
  const markIdx = [];

  const curbPos = [];
  const curbIdx = [];

  const skirtPos = [];
  const skirtCol = [];
  const skirtIdx = [];

  const samples = [];
  const up = new THREE.Vector3(0, 1, 0);

  for (let i = 0; i <= divs; i++) {
    const u = i / divs;
    const pt = curve.getPointAt(u);
    if (pt.y < minY) pt.y = minY;
    const tan = curve.getTangentAt(u).normalize();
    const horizRight = new THREE.Vector3().crossVectors(tan, up).normalize();
    const dist = u * totalLen;
    samples.push({ pt, tan, right: horizRight, dist });

    const hw = width * 0.5;
    const pL = pt.clone().addScaledVector(horizRight, -hw);
    const pR = pt.clone().addScaledVector(horizRight, +hw);

    roadPos.push(pL.x, pL.y, pL.z, pR.x, pR.y, pR.z);
    roadUV.push(0, dist * 0.12, width * 0.12, dist * 0.12);

    // Sidewalks / shoulders (+0.08m curb)
    const sw = opts.sidewalkWidth || 1.8;
    const cL0 = pL.clone().add(new THREE.Vector3(0, 0.08, 0));
    const cL1 = pL.clone().addScaledVector(horizRight, -sw).add(new THREE.Vector3(0, 0.08, 0));
    const cR0 = pR.clone().add(new THREE.Vector3(0, 0.08, 0));
    const cR1 = pR.clone().addScaledVector(horizRight, +sw).add(new THREE.Vector3(0, 0.08, 0));
    curbPos.push(
      cL1.x, cL1.y, cL1.z, cL0.x, cL0.y, cL0.z,
      cR0.x, cR0.y, cR0.z, cR1.x, cR1.y, cR1.z
    );

    // Center yellow line
    const mL = pt.clone().addScaledVector(horizRight, -0.11).add(new THREE.Vector3(0, 0.018, 0));
    const mR = pt.clone().addScaledVector(horizRight, +0.11).add(new THREE.Vector3(0, 0.018, 0));
    markPos.push(mL.x, mL.y, mL.z, mR.x, mR.y, mR.z);

    // Continuous mountain embankment & SOLID closed rock cliff ridge (5 vertices/ring: back-slope closes ridge cleanly!)
    if (withSkirt) {
      const cliffH = 10.5 + Math.sin(dist * 0.045) * 2.8;
      const leftOuter = cliffSide === -1
        ? cL1.clone().addScaledVector(horizRight, -7.2).add(new THREE.Vector3(0, cliffH, 0))
        : cL1.clone().addScaledVector(horizRight, -42.0).setY(-2.0);
      const rightOuter = cliffSide === 1
        ? cR1.clone().addScaledVector(horizRight, +7.2).add(new THREE.Vector3(0, cliffH, 0))
        : cR1.clone().addScaledVector(horizRight, +42.0).setY(-2.0);
      const ridgeBack = cliffSide === 1
        ? rightOuter.clone().addScaledVector(horizRight, +26.0).setY(-2.0)
        : (cliffSide === -1 ? leftOuter.clone().addScaledVector(horizRight, -26.0).setY(-2.0) : rightOuter.clone());

      skirtPos.push(
        leftOuter.x, leftOuter.y, leftOuter.z,
        cL1.x, cL1.y - 0.12, cL1.z,
        cR1.x, cR1.y - 0.12, cR1.z,
        rightOuter.x, rightOuter.y, rightOuter.z,
        ridgeBack.x, ridgeBack.y, ridgeBack.z
      );
      const cCliff = [0.46, 0.45, 0.43];
      const cGrass = [0.26, 0.43, 0.21];
      const colL = cliffSide === -1 ? cCliff : cGrass;
      const colR = cliffSide === 1 ? cCliff : cGrass;
      skirtCol.push(...colL, ...colL, ...colR, ...colR, ...cGrass);
    }

    if (i < divs) {
      const a = i * 2;
      roadIdx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      markIdx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);

      const c = i * 4;
      curbIdx.push(c, c + 1, c + 4, c + 1, c + 5, c + 4);
      curbIdx.push(c + 2, c + 3, c + 6, c + 3, c + 7, c + 6);

      if (withSkirt) {
        const s = i * 5;
        skirtIdx.push(s, s + 1, s + 5, s + 1, s + 6, s + 5);
        skirtIdx.push(s + 1, s + 2, s + 6, s + 2, s + 7, s + 6);
        skirtIdx.push(s + 2, s + 3, s + 7, s + 3, s + 8, s + 7);
        if (cliffSide === 1) {
          skirtIdx.push(s + 3, s + 4, s + 8, s + 4, s + 9, s + 8);
        } else if (cliffSide === -1) {
          skirtIdx.push(s + 4, s, s + 9, s, s + 5, s + 9);
        }
      }
    }
  }

  const buildGeo = (pos, idx, uv = null, col = null) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    if (uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    if (col) g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  };

  const roadGeo = buildGeo(roadPos, roadIdx, roadUV);
  const roadMat = withSkirt
    ? makePassRoadMaterial(asphaltMat)
    : (asphaltMat ? asphaltMat.clone() : new THREE.MeshStandardMaterial({ color: 0x242830, roughness: 0.85 }));
  roadMat.side = THREE.DoubleSide;
  const roadMesh = new THREE.Mesh(roadGeo, roadMat);
  roadMesh.receiveShadow = true;
  parent.add(roadMesh);
  addTrimeshCollider(RAPIER, world, roadGeo);

  const curbGeo = buildGeo(curbPos, curbIdx);
  const curbMesh = new THREE.Mesh(
    curbGeo,
    new THREE.MeshStandardMaterial({ color: opts.curbColor || (withSkirt ? 0x6f6c64 : 0x9ca3af), roughness: 0.90, side: THREE.DoubleSide })
  );
  curbMesh.receiveShadow = true;
  parent.add(curbMesh);
  addTrimeshCollider(RAPIER, world, curbGeo);

  const markGeo = buildGeo(markPos, markIdx);
  const markMesh = new THREE.Mesh(
    markGeo,
    new THREE.MeshStandardMaterial({ color: opts.centerLineColor || 0xd9a82b, roughness: 0.72, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2 })
  );
  parent.add(markMesh);

  if (withSkirt) {
    const skirtGeo = buildGeo(skirtPos, skirtIdx, null, skirtCol);
    const skirtMesh = new THREE.Mesh(skirtGeo, makeMountainSkirtMaterial());
    skirtMesh.receiveShadow = true;
    parent.add(skirtMesh);

    // [SỬA] Vách đá phía núi trước đây chỉ là hình vẽ, xe chạy xuyên qua rồi rơi xuống.
    // Thêm va chạm cho riêng dải vách đá (không thêm cho sườn cỏ phía vực).
    if (cliffSide !== 0) {
      const cliffPos = [];
      const cliffIdx = [];
      let n = 0;
      for (let i = 0; i < samples.length; i++) {
        const sp = samples[i];
        if (sp.dist < edgeSkipM || sp.dist > totalLen - edgeSkipM || sp.pt.y < 3) continue;
        const base = i * 15;
        // cliffSide = 1: điểm cR1 (vị trí 2) và rightOuter (vị trí 3); cliffSide = -1: leftOuter (0) và cL1 (1)
        const a = cliffSide === 1 ? 2 : 0;
        const b = cliffSide === 1 ? 3 : 1;
        cliffPos.push(
          skirtPos[base + a * 3], skirtPos[base + a * 3 + 1], skirtPos[base + a * 3 + 2],
          skirtPos[base + b * 3], skirtPos[base + b * 3 + 1], skirtPos[base + b * 3 + 2]
        );
        sp._cliffIndex = n;
        n++;
      }
      // Nối các cặp điểm liên tiếp thành dải tam giác
      for (let i = 1; i < samples.length; i++) {
        const prev = samples[i - 1];
        const cur = samples[i];
        if (prev._cliffIndex === undefined || cur._cliffIndex === undefined) continue;
        const a0 = prev._cliffIndex * 2;
        const b0 = cur._cliffIndex * 2;
        cliffIdx.push(a0, a0 + 1, b0, a0 + 1, b0 + 1, b0);
      }
      samples.forEach((sp) => { delete sp._cliffIndex; });
      if (cliffIdx.length) addTrimeshCollider(RAPIER, world, buildGeo(cliffPos, cliffIdx));
    }
  }

  // Valley steel W-beam guardrail posts, corrugated W-profile rail & red/white reflector tabs
  if (guardrailSide !== 0) {
    const postCount = Math.floor(samples.length / 2);
    const postGeo = new THREE.BoxGeometry(0.11, 0.82, 0.14);
    const postMat = new THREE.MeshStandardMaterial({ color: 0x9aa3ad, metalness: 0.58, roughness: 0.44 });
    const refGeo = new THREE.BoxGeometry(0.06, 0.14, 0.16);
    const refMat = new THREE.MeshStandardMaterial({ color: 0xfef2f2, emissive: 0xff3b30, emissiveIntensity: 0.95, roughness: 0.25 });
    const inst = new THREE.InstancedMesh(postGeo, postMat, postCount);
    const refInst = new THREE.InstancedMesh(refGeo, refMat, Math.ceil(postCount / 2));
    const dummy = new THREE.Object3D();
    let k = 0, rk = 0;
    for (let i = 0; i < samples.length && k < postCount; i += 2) {
      const s = samples[i];
      const p = s.pt.clone().addScaledVector(s.right, guardrailSide * (width * 0.5 + 0.42));
      const yaw = Math.atan2(s.tan.x, s.tan.z);
      dummy.position.set(p.x, p.y + 0.42, p.z);
      dummy.rotation.set(0, yaw, 0);
      dummy.updateMatrix();
      inst.setMatrixAt(k, dummy.matrix);
      if (k % 2 === 0 && rk < refInst.count) {
        dummy.position.set(p.x - s.right.x * guardrailSide * 0.09, p.y + 0.86, p.z - s.right.z * guardrailSide * 0.09);
        dummy.updateMatrix();
        refInst.setMatrixAt(rk++, dummy.matrix);
      }
      k++;
    }
    inst.count = k;
    refInst.count = rk;
    parent.add(inst, refInst);

    // Thanh ray sóng W-beam 4 đỉnh (lồi trên/dưới, rãnh lõm đổ bóng giữa)
    const railOff = guardrailSide * (width * 0.5 + 0.34);
    const railPos = [];
    const railIdx = [];
    const prof = [[0.46, 0.04], [0.56, -0.05], [0.66, 0.04], [0.78, -0.04]];
    for (let i = 0; i < samples.length; i++) {
      const s = samples[i];
      const p = s.pt.clone().addScaledVector(s.right, railOff);
      for (let j = 0; j < 4; j++) {
        const offIn = prof[j][1] * guardrailSide;
        railPos.push(p.x + s.right.x * offIn, p.y + prof[j][0], p.z + s.right.z * offIn);
      }
      if (i < samples.length - 1) {
        const a = i * 4, b = (i + 1) * 4;
        for (let j = 0; j < 3; j++) {
          railIdx.push(a + j, a + j + 1, b + j, a + j + 1, b + j + 1, b + j);
        }
      }
    }
    const railMesh = new THREE.Mesh(
      buildGeo(railPos, railIdx),
      new THREE.MeshStandardMaterial({ color: 0xc2c8d0, metalness: 0.68, roughness: 0.34, side: THREE.DoubleSide })
    );
    railMesh.castShadow = true;
    parent.add(railMesh);

    if (opts.guardrailCollider !== false) {
      for (let i = 0; i < samples.length - 1; i++) {
        const s0 = samples[i];
        const s1 = samples[i + 1];
        if (s0.dist < edgeSkipM || s1.dist > totalLen - edgeSkipM) continue;
        // guardrailColliderMinY: chỉ chắn ở đoạn đường cao (ví dụ trên cầu), đoạn sát mặt đất để trống
        if (typeof opts.guardrailColliderMinY === 'number' && Math.min(s0.pt.y, s1.pt.y) < opts.guardrailColliderMinY) continue;
        const p0 = s0.pt.clone().addScaledVector(s0.right, railOff);
        const p1 = s1.pt.clone().addScaledVector(s1.right, railOff);
        const dx = p1.x - p0.x;
        const dz = p1.z - p0.z;
        const len = Math.hypot(dx, dz);
        if (len < 0.05) continue;
        const yaw = Math.atan2(dx, dz);
        // Hộp dài theo trục z cục bộ: rộng 0,3 m, cao 1,0 m, nối liền 2 điểm (thêm 0,3 m để không hở khe)
        addBoxCollider(
          RAPIER, world,
          (p0.x + p1.x) * 0.5, (p0.y + p1.y) * 0.5 + 0.45, (p0.z + p1.z) * 0.5,
          0.3, 1.0, len + 0.3,
          yaw
        );
      }
    }
  }

  return { curve, samples, totalLen };
}

// High-FPS Multi-Tier Alpha-Cutout Ponderosa Pine Forest (2 draw calls total, zero 3-cone look!)
export function populateInstancedPines(parent, placements) {
  if (!placements.length) return;
  const trunkGeo = new THREE.CylinderGeometry(0.11, 0.28, 8.8, 7, 3);
  trunkGeo.translate(0, 4.4, 0);

  // 24 tấm cành lá kim xếp xoắn ốc dày dặn theo 6 tầng + 2 tấm đứng lõi giữa (tán thông Đà Lạt đầy đặn!)
  const cardParts = [];
  const tiers = [
    { y: 2.3, r: 2.85, h: 2.35, n: 5, tilt: 0.46, ao: 0.72 },
    { y: 3.9, r: 2.55, h: 2.25, n: 5, tilt: 0.44, ao: 0.80 },
    { y: 5.5, r: 2.15, h: 2.10, n: 4, tilt: 0.40, ao: 0.88 },
    { y: 7.0, r: 1.65, h: 1.95, n: 4, tilt: 0.34, ao: 0.94 },
    { y: 8.5, r: 1.15, h: 1.85, n: 3, tilt: 0.24, ao: 1.00 },
    { y: 9.8, r: 0.65, h: 1.75, n: 3, tilt: 0.12, ao: 1.06 },
  ];
  let idxAcc = 0;
  for (const ti of tiers) {
    for (let j = 0; j < ti.n; j++) {
      const ang = (j / ti.n) * Math.PI * 2 + idxAcc * 0.73;
      const card = new THREE.PlaneGeometry(ti.r * 1.24, ti.h);
      card.rotateX(-ti.tilt);
      card.translate(0, ti.h * 0.22, ti.r * 0.36);
      card.rotateY(ang);
      card.translate(0, ti.y, 0);
      const ni = toNIWC(card);
      const cnt = ni.attributes.position.count;
      const cols = new Float32Array(cnt * 3);
      for (let v = 0; v < cnt; v++) {
        cols[v * 3] = ti.ao;
        cols[v * 3 + 1] = ti.ao;
        cols[v * 3 + 2] = ti.ao;
      }
      ni.setAttribute('color', new THREE.BufferAttribute(cols, 3));
      cardParts.push(ni);
      idxAcc++;
    }
  }
  // 2 tấm lá kim đứng chéo chữ X bên trong lõi để tán thông đặc khít không hở trục thân
  for (const ry of [0, Math.PI * 0.5]) {
    const core = new THREE.PlaneGeometry(3.4, 8.6);
    core.rotateY(ry);
    core.translate(0, 6.6, 0);
    const ni = toNIWC(core);
    const cnt = ni.attributes.position.count;
    const cols = new Float32Array(cnt * 3);
    for (let v = 0; v < cnt; v++) { cols[v * 3] = 0.64; cols[v * 3 + 1] = 0.68; cols[v * 3 + 2] = 0.62; }
    ni.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    cardParts.push(ni);
  }
  const canopyGeo = mergeGeometries(cardParts, false);
  cardParts.forEach((g) => g.dispose());

  const barkNormal = makeBarkNormalTex();
  const branchTex = makePineBranchTex();
  const trunkMat = new THREE.MeshStandardMaterial({
    color: 0x4b3525,
    normalMap: barkNormal,
    normalScale: new THREE.Vector2(1.1, 1.1),
    roughness: 0.94,
  });
  const canopyMat = new THREE.MeshStandardMaterial({
    map: branchTex,
    alphaTest: 0.38,
    side: THREE.DoubleSide,
    vertexColors: true,
    roughness: 0.84,
  });

  const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, placements.length);
  const canopies = new THREE.InstancedMesh(canopyGeo, canopyMat, placements.length);
  trunks.castShadow = true;
  canopies.castShadow = true;
  trunks.receiveShadow = true;
  canopies.receiveShadow = true;

  const palette = [
    new THREE.Color(0x95b890),
    new THREE.Color(0x88ab82),
    new THREE.Color(0xa2c298),
    new THREE.Color(0x7c9e78),
  ];
  const dummy = new THREE.Object3D();
  placements.forEach((p, i) => {
    const s = (p.scale || 1.0) * (0.82 + ((i * 37) % 10) * 0.052);
    const hScale = s * (0.88 + (i % 5) * 0.075);
    const leanX = (((i * 19) % 11) - 5) * 0.011;
    const leanZ = (((i * 23) % 11) - 5) * 0.011;
    dummy.position.set(p.x, p.y, p.z);
    dummy.rotation.set(leanX, p.rot || (i * 1.7), leanZ);
    dummy.scale.set(s, hScale, s);
    dummy.updateMatrix();
    trunks.setMatrixAt(i, dummy.matrix);
    canopies.setMatrixAt(i, dummy.matrix);
    canopies.setColorAt(i, palette[i % palette.length]);
  });
  trunks.instanceMatrix.needsUpdate = true;
  canopies.instanceMatrix.needsUpdate = true;
  canopies.instanceColor.needsUpdate = true;
  parent.add(trunks, canopies);
}

// Realistic Multi-Cluster Mai Anh Đào (Đà Lạt Cherry Blossoms)
export function populateCherryBlossoms(parent, placements) {
  if (!placements.length) return;
  const trunkGeo = new THREE.CylinderGeometry(0.11, 0.21, 3.0, 7);
  trunkGeo.translate(0, 1.5, 0);
  const puffA = new THREE.DodecahedronGeometry(1.65, 1);
  puffA.translate(0, 3.8, 0);
  const puffB = new THREE.DodecahedronGeometry(1.35, 1);
  puffB.translate(1.1, 3.3, 0.7);
  const puffC = new THREE.DodecahedronGeometry(1.3, 1);
  puffC.translate(-1.0, 3.4, -0.6);

  const trunks = new THREE.InstancedMesh(
    trunkGeo,
    new THREE.MeshStandardMaterial({ color: 0x4f3324, roughness: 0.92 }),
    placements.length
  );
  const mA = new THREE.InstancedMesh(puffA, new THREE.MeshStandardMaterial({ color: 0xf6a6c1, roughness: 0.78 }), placements.length);
  const mB = new THREE.InstancedMesh(puffB, new THREE.MeshStandardMaterial({ color: 0xf9bfd4, roughness: 0.76 }), placements.length);
  const mC = new THREE.InstancedMesh(puffC, new THREE.MeshStandardMaterial({ color: 0xf194b4, roughness: 0.8 }), placements.length);
  mA.castShadow = true;

  const dummy = new THREE.Object3D();
  placements.forEach((p, i) => {
    const s = p.scale || 1.0;
    dummy.position.set(p.x, p.y, p.z);
    dummy.rotation.set(0, i * 1.35, 0);
    dummy.scale.set(s, s * 0.92, s);
    dummy.updateMatrix();
    trunks.setMatrixAt(i, dummy.matrix);
    mA.setMatrixAt(i, dummy.matrix);
    mB.setMatrixAt(i, dummy.matrix);
    mC.setMatrixAt(i, dummy.matrix);
  });
  parent.add(trunks, mA, mB, mC);
}

// Build Thành Phố Đà Lạt (Crescent Hồ Xuân Hương, Lâm Viên, Cầu Ông Đạo, Chợ Đà Lạt, Nhà thờ Con Gà on Hill, Villas on East Slopes)
export function buildDaLatCity(RAPIER, world, parent, asphaltMat, pbr = {}, waterMaterials = [], sunDir = null) {
  const g = new THREE.Group();
  g.name = 'City_DaLat';
  parent.add(g);

  const Y = 46.0; // Highland elevation +46m
  const CX = -960;
  const CZ = -170;

  // Natural Highland Bowl Terrain with rich PBR grass texture
  const bowlGeo = new THREE.CylinderGeometry(420, 520, 48, 36);
  const bowlMat = new THREE.MeshStandardMaterial({
    map: pbr.grassColor || null,
    color: pbr.grassColor ? 0xcfdcc6 : 0x3b6636,
    roughness: 0.94,
  });
  const bowl = new THREE.Mesh(bowlGeo, bowlMat);
  bowl.position.set(CX, Y - 24.05, CZ);
  bowl.receiveShadow = true;
  g.add(bowl);
  addBoxCollider(RAPIER, world, CX, Y - 1.0, CZ, 780, 2.0, 720);

  // Rolling Langbiang & Đồi Cù green hills surrounding Đà Lạt
  const hills = [
    [CX - 40, Y + 34, CZ - 260, 220, 75, 130], // North Đồi Cù / Langbiang backdrop
    [CX - 280, Y + 28, CZ, 120, 62, 360],      // West ridge behind Chợ Đà Lạt
    [CX + 30, Y + 26, CZ + 250, 240, 58, 120], // South pine hills behind Nhà thờ Con Gà
    [CX + 210, Y + 22, CZ - 180, 140, 50, 180],
  ];
  const hillMat = new THREE.MeshStandardMaterial({
    map: pbr.grassColor || null,
    color: 0x8fb084,
    roughness: 0.95,
  });
  hills.forEach(([hx, hy, hz, sx, sy, sz]) => {
    const hMesh = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 14), hillMat);
    hMesh.position.set(hx, hy - sy * 0.45, hz);
    hMesh.scale.set(sx * 0.65, sy * 0.65, sz * 0.65);
    g.add(hMesh);
  });

  // Crescent-shaped Hồ Xuân Hương with animated Fresnel sky-reflecting water shader!
  const lakeShape = new THREE.Shape();
  const lakePts = [
    [125, -25], [105, -75], [35, -95], [-55, -82], [-128, -42],
    [-145, 5], [-122, 52], [-45, 62], [35, 42], [95, 32], [128, 12],
  ];
  lakeShape.moveTo(lakePts[0][0], lakePts[0][1]);
  for (let i = 1; i < lakePts.length; i++) {
    lakeShape.lineTo(lakePts[i][0], lakePts[i][1]);
  }
  lakeShape.closePath();

  const lakeGeo = new THREE.ShapeGeometry(lakeShape, 24);
  lakeGeo.rotateX(-Math.PI / 2);
  const lakeMat = createWaterShaderMaterial({
    shallow: 0x1b7a99,
    deep: 0x0f4c6e,
    skyTint: 0xdbeafe,
    waveAmp: 0.04,
    sunDir,
  });
  waterMaterials.push(lakeMat);
  const lake = new THREE.Mesh(lakeGeo, lakeMat);
  lake.position.set(CX, Y + 0.06, CZ);
  lake.userData.ignoreGTAO = true;
  g.add(lake);

  // Suối Cam Ly outlet stream flowing West under Cầu Ông Đạo!
  const stream = new THREE.Mesh(
    new THREE.PlaneGeometry(55, 16),
    lakeMat
  );
  stream.rotation.x = -Math.PI / 2;
  stream.position.set(CX - 155, Y + 0.05, CZ + 4);
  stream.userData.ignoreGTAO = true;
  g.add(stream);

  // Curved Lakeside Ring Road (Đường Trần Quốc Toản + Cầu Ông Đạo)
  const ringPts = [
    [CX + 148, Y + 0.10, CZ],        // East Gate / Lâm Viên entry
    [CX + 125, Y + 0.10, CZ - 92],   // NE curve
    [CX + 35,  Y + 0.10, CZ - 115],  // North Đồi Cù shore
    [CX - 65,  Y + 0.10, CZ - 102],  // NW curve
    [CX - 148, Y + 0.10, CZ - 52],   // Approach Cầu Ông Đạo
    [CX - 162, Y + 1.15, CZ + 4],    // REAL Arched Cầu Ông Đạo over stream!
    [CX - 142, Y + 0.10, CZ + 66],   // SW turn
    [CX - 45,  Y + 0.10, CZ + 84],   // South shore (Nhà thờ Con Gà access)
    [CX + 45,  Y + 0.10, CZ + 64],   // SE Lâm Viên Plaza front
    [CX + 122, Y + 0.10, CZ + 46],
  ];
  buildSplineRoad(RAPIER, world, g, ringPts, {
    width: 13.5,
    closed: true,
    stepM: 4.0,
    asphaltMat,
    curbColor: 0xb8b2a6,
  });

  // Cầu Ông Đạo white stone balustrades
  for (const dz of [-14, 14]) {
    const rail = new THREE.Mesh(
      new THREE.BoxGeometry(1.1, 1.1, 22),
      new THREE.MeshStandardMaterial({ color: 0xede9df, roughness: 0.6 })
    );
    rail.position.set(CX - 162 + (dz > 0 ? 7.5 : -7.5), Y + 1.65, CZ + 4);
    g.add(rail);
  }

  // Cổng chào Đà Lạt at East Entrance (X = CX + 162 = -798, Z = -170)
  const gateX = CX + 166;
  const pillarMat = new THREE.MeshStandardMaterial({ color: 0x854d27, roughness: 0.7 });
  for (const dz of [-9.5, 9.5]) {
    const pil = new THREE.Mesh(new THREE.BoxGeometry(1.6, 8.5, 1.6), pillarMat);
    pil.position.set(gateX, Y + 4.25, CZ + dz);
    pil.castShadow = true;
    g.add(pil);
    addBoxCollider(RAPIER, world, gateX, Y + 4.25, CZ + dz, 1.6, 8.5, 1.6);
  }
  const gateSign = new THREE.Mesh(
    new THREE.BoxGeometry(0.7, 2.2, 21.5),
    new THREE.MeshStandardMaterial({
      map: makeSignTexture(['CHÀO MỪNG ĐẾN THÀNH PHỐ ĐÀ LẠT', 'THÀNH PHỐ NGÀN HOA • ĐỘ CAO 1.500m'], {
        bg: '#14532d',
        borderColor: '#fde047',
        color: '#fef9c3',
      }),
    })
  );
  gateSign.position.set(gateX, Y + 7.9, CZ);
  g.add(gateSign);

  // Quảng trường Lâm Viên (SE shore: Nụ Atiso + Hoa Dã Quỳ overlooking Hồ Xuân Hương)
  const plaza = new THREE.Mesh(
    new THREE.BoxGeometry(58, 0.25, 42),
    new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.75 })
  );
  plaza.position.set(CX + 72, Y + 0.12, CZ + 24);
  plaza.receiveShadow = true;
  g.add(plaza);

  // Nụ Atiso (Faceted Emerald Glass Artichoke Bud)
  const atisoGroup = new THREE.Group();
  atisoGroup.position.set(CX + 86, Y + 0.25, CZ + 18);
  const atisoMat = new THREE.MeshPhysicalMaterial({
    color: 0x10b981,
    roughness: 0.15,
    metalness: 0.1,
    transmission: 0.55,
    transparent: true,
    opacity: 0.85,
  });
  for (let tier = 0; tier < 5; tier++) {
    const r = 7.2 - tier * 1.15;
    const cone = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.72, r, 3.2, 10), atisoMat);
    cone.position.y = 1.6 + tier * 2.6;
    cone.rotation.y = tier * 0.32;
    cone.castShadow = true;
    atisoGroup.add(cone);
  }
  g.add(atisoGroup);
  addBoxCollider(RAPIER, world, CX + 86, Y + 6, CZ + 18, 12, 12, 12);

  // Hoa Dã Quỳ (Golden Wild Sunflower Dome)
  const daQuyGroup = new THREE.Group();
  daQuyGroup.position.set(CX + 56, Y + 0.25, CZ + 28);
  const dqDome = new THREE.Mesh(
    new THREE.SphereGeometry(7.5, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.55),
    new THREE.MeshPhysicalMaterial({ color: 0x15803d, roughness: 0.25 })
  );
  const dqPetals = new THREE.Mesh(
    new THREE.CylinderGeometry(6.8, 7.2, 0.7, 16),
    new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.35 })
  );
  dqPetals.position.set(0, 5.2, -1.2);
  dqPetals.rotation.x = 0.42;
  daQuyGroup.add(dqDome, dqPetals);
  g.add(daQuyGroup);
  addBoxCollider(RAPIER, world, CX + 56, Y + 4, CZ + 28, 13, 8, 13);

  // Chợ Đà Lạt (West of Cầu Ông Đạo, facing East +X with multi-tier market facade texture & front stalls!)
  const choX = CX - 196;
  const choBody = new THREE.Mesh(
    new THREE.BoxGeometry(22, 13, 48),
    new THREE.MeshStandardMaterial({
      map: pbr.marketFacade || null,
      color: 0xffffff,
      roughness: 0.72,
    })
  );
  choBody.position.set(choX, Y + 6.5, CZ + 4);
  choBody.castShadow = true;
  g.add(choBody);
  addBoxCollider(RAPIER, world, choX, Y + 6.5, CZ + 4, 22, 13, 48);

  const choTower = new THREE.Mesh(
    new THREE.BoxGeometry(12, 18, 14),
    new THREE.MeshStandardMaterial({ color: 0xefe2c4, roughness: 0.75 })
  );
  choTower.position.set(choX + 2, Y + 9.0, CZ + 4);
  g.add(choTower);

  const choSign = new THREE.Mesh(
    new THREE.PlaneGeometry(20, 2.6),
    new THREE.MeshBasicMaterial({
      map: makeSignTexture(['CHỢ ĐÀ LẠT'], { bg: '#b91c1c', color: '#fef08a', border: true }),
    })
  );
  choSign.rotation.y = Math.PI / 2; // Facing East (+X) toward Hồ Xuân Hương!
  choSign.position.set(choX + 11.15, Y + 14.2, CZ + 4);
  g.add(choSign);

  // Front stairs & colorful outdoor market umbrellas IN FRONT of Chợ Đà Lạt (East side!)
  const umbrellaColors = [0xef4444, 0xf59e0b, 0x3b82f6, 0x10b981];
  for (let i = -3; i <= 3; i++) {
    if (i === 0) continue;
    const ux = choX + 16.5;
    const uz = CZ + 4 + i * 6.2;
    const stall = new THREE.Mesh(
      new THREE.BoxGeometry(2.2, 1.0, 3.2),
      new THREE.MeshStandardMaterial({ color: 0x92400e })
    );
    stall.position.set(ux, Y + 0.5, uz);
    const umb = new THREE.Mesh(
      new THREE.ConeGeometry(2.3, 1.1, 8),
      new THREE.MeshStandardMaterial({ color: umbrellaColors[Math.abs(i) % 4] })
    );
    umb.position.set(ux, Y + 2.5, uz);
    g.add(stall, umb);
  }

  // Nhà thờ Con Gà perched on a gentle Southern Hill (Y + 3.5m) with visible front portal & steps!
  // [SỬA] Đồi cũ (tâm CZ+124, chân rộng 42 m) đè lên đường vành đai hồ, và va chạm là một khối hộp
  // cao 3,6 m — tức là một bức TƯỜNG thẳng đứng, xe không leo lên được nên không tới được cửa nhà thờ.
  // Nay: dời đồi lùi về phía Nam 12 m, chân đồi 40 m, đỉnh 22 m, và va chạm đúng theo hình con dốc (~11°).
  const chX = CX - 45;
  const chZ = CZ + 136;
  const chHillGeo = new THREE.CylinderGeometry(22, 40, 3.6, 32);
  const chHill = new THREE.Mesh(
    chHillGeo,
    new THREE.MeshStandardMaterial({ color: 0x45733e, roughness: 0.92 })
  );
  chHill.position.set(chX, Y + 1.8, chZ);
  chHill.receiveShadow = true;
  g.add(chHill);
  addTrimeshCollider(RAPIER, world, chHillGeo, new THREE.Matrix4().makeTranslation(chX, Y + 1.8, chZ));

  const chY = Y + 3.6;
  const nave = new THREE.Mesh(
    new THREE.BoxGeometry(14, 12, 32),
    new THREE.MeshStandardMaterial({ color: 0xf2a990, roughness: 0.72 })
  );
  nave.position.set(chX, chY + 6, chZ + 4);
  nave.castShadow = true;
  const belfry = new THREE.Mesh(
    new THREE.BoxGeometry(7.5, 23, 7.5),
    new THREE.MeshStandardMaterial({ color: 0xee9b7e, roughness: 0.7 })
  );
  belfry.position.set(chX, chY + 11.5, chZ - 12);
  belfry.castShadow = true;
  // [SỬA] Thân nhà thờ và tháp chuông trước đây không có va chạm (xe chạy xuyên qua tường)
  addBoxCollider(RAPIER, world, chX, chY + 6, chZ + 4, 14, 12, 32);
  addBoxCollider(RAPIER, world, chX, chY + 11.5, chZ - 12, 7.5, 23, 7.5);
  // Visible Gothic Wooden Portal PROUD on North face of belfry!
  const portal = new THREE.Mesh(
    new THREE.BoxGeometry(3.2, 5.2, 0.4),
    new THREE.MeshStandardMaterial({ color: 0x4a2816, roughness: 0.8 })
  );
  portal.position.set(chX, chY + 2.6, chZ - 15.85);
  const roseWin = new THREE.Mesh(
    new THREE.CircleGeometry(1.7, 16),
    new THREE.MeshBasicMaterial({ color: 0xfde047 })
  );
  roseWin.rotation.y = Math.PI;
  roseWin.position.set(chX, chY + 9.2, chZ - 15.85);
  const spire = new THREE.Mesh(
    new THREE.ConeGeometry(4.2, 8.5, 4),
    new THREE.MeshStandardMaterial({ color: 0x475569 })
  );
  spire.position.set(chX, chY + 27.2, chZ - 12);
  spire.rotation.y = Math.PI / 4;
  const rooster = new THREE.Mesh(
    new THREE.BoxGeometry(0.25, 0.8, 1.1),
    new THREE.MeshStandardMaterial({ color: 0xfacc15, metalness: 0.8, roughness: 0.2 })
  );
  rooster.position.set(chX, chY + 32.0, chZ - 12);
  // [SỬA] Lối lên bằng đá chạy theo sườn dốc phía Bắc, từ đường ven hồ tới sân trước cửa nhà thờ
  // (trước đây là một khối hộp đứng không có va chạm). Phần xe chạy được là sườn đồi ở trên.
  const slopeRun = 40 - 22;
  const slopeLen = Math.hypot(slopeRun, 3.6);
  const slopeAng = Math.atan2(3.6, slopeRun);
  const chSteps = new THREE.Mesh(
    new THREE.BoxGeometry(8.5, 0.1, slopeLen),
    new THREE.MeshStandardMaterial({ color: 0x9ca3af, roughness: 0.8 })
  );
  chSteps.rotation.x = -slopeAng;
  chSteps.position.set(chX, Y + 1.8 + 0.08, chZ - (22 + slopeRun / 2));
  chSteps.receiveShadow = true;
  g.add(nave, belfry, portal, roseWin, spire, rooster, chSteps);

  // French Colonial Villas scattered naturally on East/SE pine slopes (Trần Hưng Đạo area)
  const villaCoords = [
    [CX + 155, Y + 2.0, CZ + 78, 0xfef3c7],
    [CX + 128, Y + 3.2, CZ + 108, 0xffedd5],
    [CX + 92,  Y + 2.5, CZ + 122, 0xf3e8ff],
    [CX + 168, Y + 3.5, CZ - 65, 0xfef9c3],
    [CX + 145, Y + 2.2, CZ - 128, 0xe0f2fe],
  ];
  villaCoords.forEach(([vx, vy, vz, col], idx) => {
    const mound = new THREE.Mesh(
      new THREE.CylinderGeometry(14, 20, vy - Y + 0.5, 12),
      new THREE.MeshStandardMaterial({ color: 0x3f6a38 })
    );
    mound.position.set(vx, (Y + vy) * 0.5, vz);
    const vBody = new THREE.Mesh(
      new THREE.BoxGeometry(12, 7.5, 9.5),
      new THREE.MeshStandardMaterial({ color: col, roughness: 0.75 })
    );
    vBody.position.set(vx, vy + 3.75, vz);
    vBody.rotation.y = idx * 0.45;
    vBody.castShadow = true;
    const vRoof = new THREE.Mesh(
      new THREE.ConeGeometry(9.2, 4.2, 4),
      new THREE.MeshStandardMaterial({ color: 0x9a3412, roughness: 0.8 })
    );
    vRoof.position.set(vx, vy + 9.6, vz);
    vRoof.rotation.y = idx * 0.45 + Math.PI / 4;
    g.add(mound, vBody, vRoof);
  });

  // Instanced Pines & Mai Anh Đào Blossoms around Đà Lạt (100% clear of road & walkways!)
  const dlPines = [];
  const blossoms = [];
  for (let a = 0; a < 48; a++) {
    const ang = (a / 48) * Math.PI * 2;
    const rad = 205 + (a % 4) * 28;
    dlPines.push({ x: CX + Math.cos(ang) * rad, y: Y, z: CZ + Math.sin(ang) * rad * 0.85, scale: 1.0 + (a % 3) * 0.2 });
  }
  // North Đồi Cù pines & lakeside Mai Anh Đào
  for (let i = 0; i < 18; i++) {
    const ang = (i / 18) * Math.PI * 2;
    blossoms.push({
      x: CX + Math.cos(ang) * 112,
      y: Y,
      z: CZ + Math.sin(ang) * 70,
      scale: 0.95,
    });
  }
  populateInstancedPines(g, dlPines);
  populateCherryBlossoms(g, blossoms);
}

// Build Thủ Đô Hà Nội (Oval Hồ Hoàn Kiếm, Đền Ngọc Sơn, Bưu Điện, North 2x3 Phố Cổ Grid, West-NW Ba Đình & Lăng Bác Facing East!)
export function buildHaNoiCity(RAPIER, world, parent, asphaltMat, pbr = {}, waterMaterials = [], sunDir = null) {
  const g = new THREE.Group();
  g.name = 'City_HaNoi';
  parent.add(g);

  const CX = -53.26;
  const CZ = -960;

  // Lush Inland Red River Delta Plains with PBR grass texture
  const plain = new THREE.Mesh(
    new THREE.PlaneGeometry(1800, 1400),
    new THREE.MeshStandardMaterial({
      map: pbr.grassColor || null,
      color: pbr.grassColor ? 0xc8dab8 : 0x456e3a,
      roughness: 0.94,
    })
  );
  plain.rotation.x = -Math.PI / 2;
  plain.position.set(CX - 60, -0.02, CZ - 60);
  plain.receiveShadow = true;
  g.add(plain);
  addBoxCollider(RAPIER, world, CX - 60, -0.52, CZ - 60, 1800, 1.0, 1400);

  // Urban terracotta brick ground apron for Hoàn Kiếm + Phố Cổ + Ba Đình
  const urbanApron = new THREE.Mesh(
    new THREE.PlaneGeometry(540, 480),
    new THREE.MeshStandardMaterial({
      map: pbr.brickColor || null,
      color: pbr.brickColor ? 0xd8c8be : 0x8b7e74,
      roughness: 0.86,
    })
  );
  urbanApron.rotation.x = -Math.PI / 2;
  urbanApron.position.set(CX - 85, 0.01, CZ - 75);
  urbanApron.receiveShadow = true;
  g.add(urbanApron);

  // Organic Oval Hồ Hoàn Kiếm with emerald reflective ripple shader!
  const ovalShape = new THREE.Shape();
  ovalShape.absellipse(0, 0, 56, 94, 0, Math.PI * 2, false, 0);
  const lakeGeo = new THREE.ShapeGeometry(ovalShape, 36);
  lakeGeo.rotateX(-Math.PI / 2);
  const hoGuomMat = createWaterShaderMaterial({
    shallow: 0x1a7a62,
    deep: 0x0e4f42,
    skyTint: 0xd1fae5,
    waveAmp: 0.03,
    sunDir,
  });
  waterMaterials.push(hoGuomMat);
  const hoGuom = new THREE.Mesh(lakeGeo, hoGuomMat);
  hoGuom.position.set(CX, 0.05, CZ);
  hoGuom.userData.ignoreGTAO = true;
  g.add(hoGuom);

  // Smooth Oval Lakeside Ring Road (Hàng Khay S, Đinh Tiên Hoàng E, Lê Thái Tổ W, Cầu Gỗ N)
  const lakeLoop = [];
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    lakeLoop.push([CX + Math.cos(a) * 74, 0.09, CZ + Math.sin(a) * 112]);
  }
  buildSplineRoad(RAPIER, world, g, lakeLoop, {
    width: 13.0,
    closed: true,
    stepM: 3.5,
    asphaltMat,
    curbColor: 0xb45309,
  });

  // Tháp Rùa on Southern Islet
  const goRua = new THREE.Mesh(
    new THREE.CylinderGeometry(8, 10, 0.6, 16),
    new THREE.MeshStandardMaterial({ color: 0x3f6a34 })
  );
  goRua.position.set(CX, 0.3, CZ + 44);
  const thapRuaMat = new THREE.MeshStandardMaterial({ color: 0xd6c7a1, roughness: 0.8 });
  for (let t = 0; t < 3; t++) {
    const tier = new THREE.Mesh(new THREE.BoxGeometry(5.2 - t * 1.1, 2.3, 3.8 - t * 0.8), thapRuaMat);
    tier.position.set(CX, 1.6 + t * 2.2, CZ + 44);
    tier.castShadow = true;
    g.add(tier);
  }
  g.add(goRua);

  // Đảo Ngọc + Đền Ngọc Sơn + Open Tam Quan + Curved Red Cầu Thê Húc (NE of lake!)
  const ngocX = CX + 18;
  const ngocZ = CZ - 46;
  const daoNgoc = new THREE.Mesh(
    new THREE.CylinderGeometry(13, 15, 0.7, 18),
    new THREE.MeshStandardMaterial({ color: 0x3b6632 })
  );
  daoNgoc.position.set(ngocX, 0.35, ngocZ);
  const denHall = new THREE.Mesh(
    new THREE.BoxGeometry(9, 5.2, 8),
    new THREE.MeshStandardMaterial({ color: 0xfef08a })
  );
  denHall.position.set(ngocX - 2, 3.1, ngocZ);
  const denRoof = new THREE.Mesh(
    new THREE.ConeGeometry(7.8, 2.8, 4),
    new THREE.MeshStandardMaterial({ color: 0x991b1b })
  );
  denRoof.position.set(ngocX - 2, 7.1, ngocZ);
  denRoof.rotation.y = Math.PI / 4;
  g.add(daoNgoc, denHall, denRoof);

  // Open 3-bay Tam Quan Gate & Curved Vermilion Cầu Thê Húc from East Shore (X = CX + 56) to Đảo Ngọc (X = ngocX + 11)
  const redMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.45 });
  for (let s = 0; s <= 10; s++) {
    const f = s / 10;
    const bx = THREE.MathUtils.lerp(CX + 56, ngocX + 11, f);
    const by = 0.65 + Math.sin(f * Math.PI) * 1.15;
    const deck = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.22, 2.2), redMat);
    deck.position.set(bx, by, ngocZ);
    g.add(deck);
  }
  for (const dz of [-1.6, 1.6]) {
    const col = new THREE.Mesh(new THREE.BoxGeometry(0.7, 4.2, 0.7), thapRuaMat);
    col.position.set(ngocX + 10.5, 2.4, ngocZ + dz);
    g.add(col);
  }
  const tamRoof = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.9, 5.2), new THREE.MeshStandardMaterial({ color: 0x991b1b }));
  tamRoof.position.set(ngocX + 10.5, 4.7, ngocZ);
  g.add(tamRoof);

  // Bưu Điện Hà Nội standing freely on East Shore with Colonial Window Facade & 3D Clock!
  const bdX = CX + 96;
  const bdBody = new THREE.Mesh(
    new THREE.BoxGeometry(14, 12, 34),
    new THREE.MeshStandardMaterial({
      map: pbr.colonialFacade || null,
      color: 0xffffff,
      roughness: 0.72,
    })
  );
  bdBody.position.set(bdX, 6.0, CZ);
  bdBody.castShadow = true;
  const bdTower = new THREE.Mesh(
    new THREE.BoxGeometry(10, 17, 11),
    new THREE.MeshStandardMaterial({ color: 0xf6e6b4, roughness: 0.72 })
  );
  bdTower.position.set(bdX - 2.5, 8.5, CZ);
  const clockFace = new THREE.Mesh(
    new THREE.CylinderGeometry(2.3, 2.3, 0.3, 24),
    new THREE.MeshBasicMaterial({ color: 0xffffff })
  );
  clockFace.rotation.z = Math.PI / 2;
  clockFace.position.set(bdX - 7.6, 13.5, CZ);
  const hand1 = new THREE.Mesh(new THREE.BoxGeometry(0.15, 1.4, 0.16), new THREE.MeshBasicMaterial({ color: 0x111827 }));
  hand1.position.set(bdX - 7.8, 13.9, CZ - 0.3);
  hand1.rotation.x = 0.5;
  const bdSign = new THREE.Mesh(
    new THREE.PlaneGeometry(10.5, 1.5),
    new THREE.MeshBasicMaterial({
      map: makeSignTexture(['BƯU ĐIỆN HÀ NỘI'], { bg: '#991b1b', color: '#fde047' }),
    })
  );
  bdSign.rotation.y = -Math.PI / 2;
  bdSign.position.set(bdX - 7.62, 10.2, CZ);
  g.add(bdBody, bdTower, clockFace, hand1, bdSign);
  addBoxCollider(RAPIER, world, bdX, 6.0, CZ, 14, 12, 34);

  // Kem Tràng Tiền at SE corner of Hồ Gươm!
  const ttBody = new THREE.Mesh(
    new THREE.BoxGeometry(14, 8.5, 18),
    new THREE.MeshStandardMaterial({ color: 0xfef3c7 })
  );
  ttBody.position.set(CX + 78, 4.25, CZ + 88);
  const ttSign = new THREE.Mesh(
    new THREE.PlaneGeometry(11, 1.6),
    new THREE.MeshBasicMaterial({
      map: makeSignTexture(['KEM TRÀNG TIỀN'], { bg: '#15803d', color: '#ffffff' }),
    })
  );
  ttSign.rotation.y = -Math.PI * 0.72;
  ttSign.position.set(CX + 70.5, 6.8, CZ + 81);
  g.add(ttBody, ttSign);

  // KHU PHỐ CỔ (36 Phố Phường) — Real 2x3 Drivable Street Grid NORTH of Hồ Gươm!
  const pcNorthZ1 = CZ - 148;
  const pcNorthZ2 = CZ - 196;
  // North-South streets (Hàng Đào & Hàng Ngang) + East-West cross streets (Hàng Bạc & Tạ Hiện)
  for (const sx of [CX - 34, CX + 34]) {
    buildSplineRoad(RAPIER, world, g, [[sx, 0.09, CZ - 106], [sx, 0.09, CZ - 215]], {
      width: 9.5, asphaltMat, sidewalkWidth: 1.4,
    });
  }
  for (const sz of [pcNorthZ1, pcNorthZ2]) {
    buildSplineRoad(RAPIER, world, g, [[CX - 82, 0.09, sz], [CX + 82, 0.09, sz]], {
      width: 9.5, asphaltMat, sidewalkWidth: 1.4,
    });
  }

  const phoCoPalette = [0xeab308, 0xf59e0b, 0xfef08a, 0xfdba74, 0xe7e5e4];
  const shopNames = ['PHỐ HÀNG ĐÀO', 'PHỞ BÁT ĐÀN', 'CÀ PHÊ GIẢNG', 'PHỐ HÀNG BẠC', 'PHỐ TẠ HIỆN', 'CHẢ CÁ LÃ VỌNG'];
  let sIdx = 0;
  for (const bx of [CX - 58, CX - 14, CX + 14, CX + 58]) {
    for (const bz of [CZ - 127, CZ - 172]) {
      const h = 8.5 + ((sIdx * 3) % 5) * 1.6;
      const house = new THREE.Mesh(
        new THREE.BoxGeometry(15, h, 18),
        new THREE.MeshStandardMaterial({
          map: pbr.colonialFacade || null,
          color: phoCoPalette[sIdx % phoCoPalette.length],
          roughness: 0.76,
        })
      );
      house.position.set(bx, h * 0.5, bz);
      house.castShadow = true;
      const roof = new THREE.Mesh(
        new THREE.BoxGeometry(15.6, 0.8, 18.6),
        new THREE.MeshStandardMaterial({ color: 0x9a3412 })
      );
      roof.position.set(bx, h + 0.4, bz);
      const door = new THREE.Mesh(
        new THREE.BoxGeometry(5.5, 3.2, 18.3),
        new THREE.MeshStandardMaterial({ color: 0x5c341e })
      );
      door.position.set(bx, 1.6, bz);
      const sign = new THREE.Mesh(
        new THREE.PlaneGeometry(7.5, 1.2),
        new THREE.MeshBasicMaterial({
          map: makeSignTexture([shopNames[sIdx % shopNames.length]], { bg: '#7c2d12', color: '#fde047' }),
        })
      );
      sign.position.set(bx, 4.1, bz + 9.2);
      g.add(house, roof, door, sign);
      addBoxCollider(RAPIER, world, bx, h * 0.5, bz, 15, h, 18);
      sIdx++;
    }
  }

  // QUẢNG TRƯỜNG BA ĐÌNH & LĂNG CHỦ TỊCH HỒ CHÍ MINH — Accurately West-Northwest of Hồ Gươm, Facing EAST (+X)!
  const bdPlazaX = CX - 185; // ~185m West of Hồ Gươm
  const bdPlazaZ = CZ - 95;  // Northwest

  // Điện Biên Phủ Avenue connecting West shore of Hồ Gươm -> Hùng Vương Boulevard (in front of Lăng Bác)
  buildSplineRoad(RAPIER, world, g, [
    [CX - 74, 0.09, CZ - 10],
    [CX - 125, 0.09, CZ - 48],
    [bdPlazaX + 26, 0.09, bdPlazaZ + 58],
    [bdPlazaX + 26, 0.09, bdPlazaZ - 68],
  ], { width: 15.0, asphaltMat, curbColor: 0xd1d5db });

  // Return loop north of Ba Đình back into Phố Cổ
  buildSplineRoad(RAPIER, world, g, [
    [bdPlazaX + 26, 0.09, bdPlazaZ - 68],
    [CX - 82, 0.09, pcNorthZ1],
  ], { width: 12.0, asphaltMat });

  // 27 Green Grass Parcels of Ba Đình Square (East of Lăng Bác!)
  const grassParcelMat = new THREE.MeshStandardMaterial({ color: 0x228b22, roughness: 0.85 });
  for (let gx = 0; gx < 3; gx++) {
    for (let gz = -4; gz <= 4; gz++) {
      const parcel = new THREE.Mesh(new THREE.BoxGeometry(7.5, 0.12, 9.5), grassParcelMat);
      parcel.position.set(bdPlazaX - 2 + gx * 9.0, 0.07, bdPlazaZ + gz * 11.2);
      g.add(parcel);
    }
  }

  // Stone Flagstaff Pedestal cleanly on the stone ceremonial terrace (NOT overlapping grass!)
  const flagX = bdPlazaX - 14;
  const flagPed = new THREE.Mesh(
    new THREE.BoxGeometry(4.2, 1.2, 4.2),
    new THREE.MeshStandardMaterial({ color: 0x64748b })
  );
  flagPed.position.set(flagX, 0.6, bdPlazaZ);
  const flagPole = new THREE.Mesh(
    new THREE.CylinderGeometry(0.14, 0.22, 22, 10),
    new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.7 })
  );
  flagPole.position.set(flagX, 11.6, bdPlazaZ);
  const vnFlag = new THREE.Mesh(
    new THREE.PlaneGeometry(5.4, 3.6),
    new THREE.MeshBasicMaterial({
      map: makeSignTexture(['★'], { bg: '#da251d', color: '#ffff00', border: false, fontSize: 115 }),
      side: THREE.DoubleSide,
    })
  );
  vnFlag.position.set(flagX + 2.7, 20.6, bdPlazaZ);
  g.add(flagPed, flagPole, vnFlag);

  // Lăng Chủ tịch Hồ Chí Minh on the WEST side (bdPlazaX - 44), FACING EAST (+X)!
  const langX = bdPlazaX - 44;
  const graniteDark = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.55 });
  const graniteMid = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.5 });
  const base1 = new THREE.Mesh(new THREE.BoxGeometry(32, 2.4, 42), graniteDark);
  base1.position.set(langX, 1.2, bdPlazaZ);
  const colonnade = new THREE.Mesh(new THREE.BoxGeometry(24, 11.5, 32), new THREE.MeshStandardMaterial({ color: 0x7f1d1d }));
  colonnade.position.set(langX, 8.1, bdPlazaZ);
  colonnade.castShadow = true;
  // Granite columns along East front facade
  for (let cz = -14; cz <= 14; cz += 4) {
    const col = new THREE.Mesh(new THREE.BoxGeometry(1.5, 11.6, 1.5), graniteMid);
    col.position.set(langX + 12.1, 8.1, bdPlazaZ + cz);
    g.add(col);
  }
  const attic = new THREE.Mesh(new THREE.BoxGeometry(27, 3.2, 35), graniteMid);
  attic.position.set(langX, 15.4, bdPlazaZ);
  const langTitle = new THREE.Mesh(
    new THREE.PlaneGeometry(20, 1.8),
    new THREE.MeshBasicMaterial({
      map: makeSignTexture(['CHỦ TỊCH HỒ CHÍ MINH'], { bg: '#64748b', color: '#991b1b', border: false }),
    })
  );
  langTitle.rotation.y = Math.PI / 2; // Facing EAST (+X) across Ba Đình Square!
  langTitle.position.set(langX + 13.55, 15.4, bdPlazaZ);
  g.add(base1, colonnade, attic, langTitle);
  addBoxCollider(RAPIER, world, langX, 8.0, bdPlazaZ, 32, 16, 42);
}
