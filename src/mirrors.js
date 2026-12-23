import * as THREE from 'three';
import { LAYER_MIRROR } from './core/layers.js';

// =====================================================================================
// GƯƠNG THẬT GẮN TRÊN XE (gương chiếu hậu trong + 2 gương cửa)
// -------------------------------------------------------------------------------------
// Không còn 3 khung gương nổi trên màn hình. Hình phản chiếu được vẽ thẳng lên mặt kính
// của 3 chiếc gương có sẵn trong mô hình Vios, giống hệt gương thật:
//  - Mỗi gương là một mặt phẳng. Lấy mắt người xem (camera đang dùng) đối xứng qua mặt
//    phẳng đó được "mắt ảo" phía sau gương. Từ mắt ảo dựng một khung nhìn lệch trục
//    khớp đúng 4 góc mặt kính -> ảnh nhìn qua khung này chính là ảnh trong gương.
//    Mặt phẳng cắt gần đặt đúng tại mặt kính nên vỏ gương / cửa xe phía sau kính không
//    lọt vào ảnh.
//  - Quay đầu (chuột phải, phím , .) hay đổi góc nhìn thì ảnh trong gương đổi theo,
//    vì nó luôn tính từ vị trí mắt hiện tại.
//  - Ảnh được dán lên kính theo toạ độ của chính chiếc xe, nên khi xe chạy nhanh ảnh
//    không bị trượt khỏi kính dù gương chỉ vẽ lại 15–60 lần/giây.
//  - Gương cửa bên phụ hơi lồi (nhìn rộng hơn, vật trông nhỏ hơn) như đa số xe;
//    gương bên lái lồi rất nhẹ; gương trong xe phẳng.
//  - Gương được chỉnh sẵn cho tư thế ngồi lái: gương trong xe xoay về phía người lái
//    (~22°) cho thấy trọn kính hậu; gương cửa thấy một dải thân xe ở mép trong.
// =====================================================================================

const GLASS_UV = [0.9375, 0.0625]; // ô màu "mặt kính gương" trong ảnh atlas của mô hình
const UV_TOL = 0.004;

// Toạ độ mô hình GLB: +Z phía trước, +X bên trái (bên lái, xe tay lái thuận), +Y lên trên.
const MIRROR_SPECS = [
  {
    name: 'left', // gương cửa bên lái
    meshName: 'Vios_Exterior_Trim',
    box: [[0.76, 0.93, 0.58], [0.98, 1.10, 0.72]],
    aimDir: [0.08, -0.03, -1], // nhìn ra sau, chếch ra ngoài ~4,6° (thấy một dải thân xe)
    widen: 1.1,
    rtWidth: 320,
  },
  {
    name: 'right', // gương cửa bên phụ (hơi lồi)
    meshName: 'Vios_Exterior_Trim',
    box: [[-0.98, 0.93, 0.58], [-0.76, 1.10, 0.72]],
    aimDir: [-0.06, -0.03, -1],
    widen: 1.4,
    rtWidth: 320,
  },
  {
    name: 'center', // gương chiếu hậu trong xe
    meshName: 'Vios_Interior_Dash',
    box: [[-0.14, 1.20, 0.39], [0.14, 1.30, 0.43]],
    aimDir: [0, -0.05, -1], // ngắm giữa kính hậu
    widen: 1.0,
    rtWidth: 512,
    // vỏ gương trong xe xoay cùng mặt kính quanh chân gương
    housing: { uv: [0.184, 0.25, 0.059, 0.125], box: [[-0.15, 1.20, 0.395], [0.15, 1.30, 0.48]] },
    pivot: [0, 1.285, 0.45],
  },
];

const inBox = (p, box, pad = 0) =>
  p.x >= box[0][0] - pad && p.x <= box[1][0] + pad &&
  p.y >= box[0][1] - pad && p.y <= box[1][1] + pad &&
  p.z >= box[0][2] - pad && p.z <= box[1][2] + pad;

// Tách các tam giác thoả điều kiện ra khỏi lưới (mesh); trả về chúng trong toạ độ modelWrap.
function takeTriangles(mesh, toModel, test) {
  const g = mesh.geometry;
  const pos = g.attributes.position;
  const uv = g.attributes.uv;
  const nor = g.attributes.normal;
  if (!pos || !uv) return [];
  if (g.groups && g.groups.length > 1) return [];
  const idx = g.index ? g.index.array : null;
  const triCount = idx ? idx.length / 3 : pos.count / 3;
  const nMat = new THREE.Matrix3().getNormalMatrix(toModel);
  const keep = [];
  const taken = [];
  const P = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const U = [new THREE.Vector2(), new THREE.Vector2(), new THREE.Vector2()];
  for (let t = 0; t < triCount; t++) {
    const ii = idx ? [idx[t * 3], idx[t * 3 + 1], idx[t * 3 + 2]] : [t * 3, t * 3 + 1, t * 3 + 2];
    for (let k = 0; k < 3; k++) {
      P[k].fromBufferAttribute(pos, ii[k]).applyMatrix4(toModel);
      U[k].fromBufferAttribute(uv, ii[k]);
    }
    if (test(P, U)) {
      taken.push({
        p: P.map((v) => v.clone()),
        uv: U.map((v) => v.clone()),
        n: ii.map((i) => (nor ? new THREE.Vector3().fromBufferAttribute(nor, i).applyMatrix3(nMat).normalize() : new THREE.Vector3(0, 0, -1))),
      });
    } else {
      keep.push(ii[0], ii[1], ii[2]);
    }
  }
  if (taken.length) {
    const newGeo = g.clone();
    newGeo.setIndex(pos.count > 65535 ? new THREE.Uint32BufferAttribute(keep, 1) : new THREE.Uint16BufferAttribute(keep, 1));
    newGeo.clearGroups();
    mesh.geometry = newGeo;
  }
  return taken;
}

// Mọi tam giác của một nhóm lưới, trong toạ độ modelWrap (mô hình đã tách sẵn mặt kính gương thành nút riêng)
function allTriangles(object, wrapInv) {
  const out = [];
  object.traverse((mesh) => {
    if (!mesh.isMesh) return;
    const M = new THREE.Matrix4().multiplyMatrices(wrapInv, mesh.matrixWorld);
    const g = mesh.geometry, pos = g.attributes.position, idx = g.index;
    const n = idx ? idx.count : pos.count;
    for (let t = 0; t < n; t += 3) {
      out.push({ p: [0, 1, 2].map((k) => new THREE.Vector3().fromBufferAttribute(pos, idx ? idx.getX(t + k) : t + k).applyMatrix4(M)) });
    }
  });
  return out;
}

const triArea = (t) => new THREE.Vector3().subVectors(t.p[1], t.p[0]).cross(new THREE.Vector3().subVectors(t.p[2], t.p[0])).length() * 0.5;

const VERT = /* glsl */ `
uniform mat4 textureMatrix;
varying vec4 vMirrorUv;
void main() {
  vMirrorUv = textureMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const FRAG = /* glsl */ `
uniform sampler2D tMirror;
uniform float reflectance;
uniform vec3 tint;
varying vec4 vMirrorUv;
void main() {
  vec2 uv = vMirrorUv.xy / vMirrorUv.w;
  vec3 col = texture2D(tMirror, clamp(uv, 0.002, 0.998)).rgb;
  // mép kính hơi tối (viền vát của mặt gương thật)
  vec2 e = smoothstep(0.0, 0.035, uv) * smoothstep(0.0, 0.035, 1.0 - uv);
  col *= reflectance * tint * mix(0.72, 1.0, e.x * e.y);
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

// Gương cầu lồi nhỏ dán góc dưới phía ngoài gương cửa (xoá điểm mù): góc nhìn ~94°, ảnh thu nhỏ và cong
const SPOT_R = 0.021, SPOT_HALF = 0.82; // bán kính (m), nửa góc nhìn (rad)
const SPOT_VERT = 'varying vec2 vQ; void main() { vQ = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';
const SPOT_FRAG = /* glsl */ `
uniform sampler2D tMirror; varying vec2 vQ;
void main() {
  float r = length(vQ), rim = smoothstep(0.86, 0.92, r);
  float a = min(r / 0.9, 1.0) * ${SPOT_HALF.toFixed(2)};
  vec2 q = r > 1e-4 ? vQ / r * tan(a) / tan(${SPOT_HALF.toFixed(2)}) : vec2(0.0);
  vec3 col = texture2D(tMirror, q * 0.5 + 0.5).rgb * vec3(0.80, 0.82, 0.84) * (1.0 - 0.35 * smoothstep(0.6, 0.9, r));
  col = mix(col, vec3(0.012), rim);
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

// Tìm chỗ dán: sát góc dưới phía ngoài nhưng nằm trọn trong mặt kính. Trả về [r, u] trên mặt gương.
function spotPlace(glassPos, c, vr, vu, out) {
  const d = new THREE.Vector3(), Q = [];
  for (let i = 0; i < glassPos.length; i += 3) { d.set(glassPos[i], glassPos[i + 1], glassPos[i + 2]).sub(c); Q.push([d.dot(vr), d.dot(vu)]); }
  const side = (p, a, b) => (p[0] - b[0]) * (a[1] - b[1]) - (a[0] - b[0]) * (p[1] - b[1]);
  const inside = (p) => {
    for (let i = 0; i < Q.length; i += 3) { const s = [side(p, Q[i], Q[i + 1]), side(p, Q[i + 1], Q[i + 2]), side(p, Q[i + 2], Q[i])]; if (s.every((v) => v >= 0) || s.every((v) => v <= 0)) return true; }
    return false;
  };
  const x1 = out > 0 ? Math.max(...Q.map((q) => q[0])) : Math.min(...Q.map((q) => q[0])), y0 = Math.min(...Q.map((q) => q[1]));
  for (let k = 0; k < 1; k += 0.02) {
    const p = [(x1 - out * SPOT_R) * (1 - k), (y0 + SPOT_R) * (1 - k)];
    let ok = true;
    for (let a = 0; a < 12 && ok; a++) ok = inside([p[0] + Math.cos(a * Math.PI / 6) * SPOT_R * 1.06, p[1] + Math.sin(a * Math.PI / 6) * SPOT_R * 1.06]);
    if (ok) return p;
  }
  return null;
}

export class RealMirrorSystem {
  /**
   * @param renderer  WebGLRenderer
   * @param scene     Scene
   * @param car       ViosVehicle (cần car.modelWrap, car.interiorGroup sau attachGLB)
   * @param opts      { eyeModel: Vector3 } vị trí mắt người lái trong toạ độ mô hình
   *                  { glass: {left,right,center}, window } xe khác Vios: đưa thẳng lưới mặt gương / kính cửa
   *                  { clip: {center: m} } gương kiểu camera: bỏ qua mọi thứ gần hơn m mét sau mặt gương (xe không có kính hậu)
   */
  constructor(renderer, scene, car, opts = {}) {
    this.renderer = renderer;
    this.scene = scene;
    this.car = car;
    this.enabled = true;
    this.live = true; // false = ngoài khoang lái: không vẽ, kính tối
    this.renderCount = 0;
    this.ready = false;
    this.mirrors = [];
    this.spots = [];          // gương cầu lồi nhỏ (chỉ Vios)
    this.spotsOn = true;
    this._spotTurn = 0;
    this.frame = 0;
    this._lastT = 0;
    this._avgDt = 1 / 60;
    this.glassObjects = opts.glass || null;
    this.windowObject = opts.window || null;
    this.eyeModel = opts.eyeModel ? opts.eyeModel.clone() : new THREE.Vector3(0.34, 1.19, 0.08);
    // [HIỆU NĂNG] theo chế độ đồ họa (setQuality): tầm nhìn trong gương (m), số gương vẽ tối đa mỗi khung,
    // tỉ lệ độ phân giải ảnh gương, số mẫu khử răng cưa. Mặc định = chế độ Vừa.
    this.far = 220;
    this.maxBudget = 2;
    this.rtScale = 1;
    this.samples = 4;

    const ext = renderer.extensions;
    this.rtType = ext && (ext.has('EXT_color_buffer_half_float') || ext.has('EXT_color_buffer_float')) ? THREE.HalfFloatType : THREE.UnsignedByteType;

    // Camera ảo dùng chung cho cả 3 gương (ma trận đặt tay mỗi lần vẽ)
    this.vCam = new THREE.PerspectiveCamera();
    this.vCam.matrixAutoUpdate = false;
    this.vCam.layers.enable(LAYER_MIRROR);
    this.vCam.matrixWorldAutoUpdate = false;

    // Khi tắt phản chiếu: mặt kính chỉ còn phản chiếu bầu trời mờ (không vẽ thêm gì)
    this.fallbackMat = new THREE.MeshStandardMaterial({ color: 0xdfe5ea, metalness: 1.0, roughness: 0.03, envMapIntensity: 1.0, side: THREE.DoubleSide });
    // Trong lúc vẽ ảnh gương: kính cửa sổ dùng vật liệu trong suốt đơn giản (kính "transmission"
    // thật sẽ bắt máy vẽ thêm cả một lượt toàn màn hình cho mỗi gương -> rất nặng)
    this.cheapWindowMat = new THREE.MeshStandardMaterial({
      color: 0x1b2a36, metalness: 0.1, roughness: 0.06, transparent: true, opacity: 0.38, depthWrite: false, side: THREE.DoubleSide,
    });

    this._tmp = {
      E: new THREE.Vector3(), Ep: new THREE.Vector3(), dE: new THREE.Vector3(), c: new THREE.Vector3(), n: new THREE.Vector3(),
      vr: new THREE.Vector3(), vu: new THREE.Vector3(), vn: new THREE.Vector3(),
      pa: new THREE.Vector3(), pb: new THREE.Vector3(), pc: new THREE.Vector3(),
      va: new THREE.Vector3(), vb: new THREE.Vector3(), vc: new THREE.Vector3(),
      m3: new THREE.Matrix3(), m4: new THREE.Matrix4(), pFlat: new THREE.Matrix4(),
      frustum: new THREE.Frustum(), projScreen: new THREE.Matrix4(), sphere: new THREE.Sphere(),
    };
    this._bias = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);

    try {
      this._build(opts);
    } catch (err) {
      console.warn('[Gương] Không dựng được gương trên xe:', err);
    }
  }

  _build(opts) {
    const wrap = this.car.modelWrap;
    if (!wrap) throw new Error('Thiếu car.modelWrap (chưa gọi attachGLB?)');
    wrap.updateWorldMatrix(true, true);
    const wrapInv = new THREE.Matrix4().copy(wrap.matrixWorld).invert();

    const meshes = {};
    wrap.traverse((o) => {
      if (o.isMesh) meshes[o.name] = o;
    });
    this.windowMesh = this.glassObjects ? this.windowObject : meshes['Vios_Glass'] || null;
    const specs = this.glassObjects
      ? MIRROR_SPECS.filter((s) => this.glassObjects[s.name]).map((s) => ({ name: s.name, object: this.glassObjects[s.name], aimDir: s.aimDir, widen: s.widen, rtWidth: s.rtWidth }))
      : MIRROR_SPECS;

    for (const spec of specs) {
      const src = spec.object || meshes[spec.meshName];
      if (!src) { console.warn('[Gương] Không thấy lưới', spec.meshName); continue; }
      const toModel = new THREE.Matrix4().multiplyMatrices(wrapInv, src.matrixWorld);

      const glassTris = spec.object ? allTriangles(src, wrapInv) : takeTriangles(src, toModel, (P, U) => {
        for (let k = 0; k < 3; k++) {
          if (Math.abs(U[k].x - GLASS_UV[0]) > UV_TOL || Math.abs(U[k].y - GLASS_UV[1]) > UV_TOL) return false;
        }
        const cx = (P[0].x + P[1].x + P[2].x) / 3, cy = (P[0].y + P[1].y + P[2].y) / 3, cz = (P[0].z + P[1].z + P[2].z) / 3;
        return inBox({ x: cx, y: cy, z: cz }, spec.box, 0.005);
      });
      if (glassTris.length < 2) { console.warn('[Gương] Không tìm thấy mặt kính gương', spec.name); continue; }

      let housingTris = [];
      if (spec.housing) {
        const h = spec.housing;
        housingTris = takeTriangles(src, toModel, (P, U) => {
          for (let k = 0; k < 3; k++) {
            if (U[k].x < h.uv[0] || U[k].x > h.uv[1] || U[k].y < h.uv[2] || U[k].y > h.uv[3]) return false;
            if (!inBox(P[k], h.box)) return false;
          }
          return true;
        });
      }

      // ---- mặt phẳng gốc của kính ----
      let area = 0;
      const c0 = new THREE.Vector3();
      const n0 = new THREE.Vector3();
      for (const t of glassTris) {
        const a = triArea(t);
        area += a;
        c0.addScaledVector(t.p[0], a / 3).addScaledVector(t.p[1], a / 3).addScaledVector(t.p[2], a / 3);
        const fn = new THREE.Vector3().subVectors(t.p[1], t.p[0]).cross(new THREE.Vector3().subVectors(t.p[2], t.p[0]));
        if (fn.dot(new THREE.Vector3(0, 0, -1)) < 0) fn.negate(); // mặt kính luôn nhìn về phía sau xe
        n0.add(fn);
      }
      c0.divideScalar(area);
      n0.normalize();
      if (n0.dot(new THREE.Vector3().subVectors(this.eyeModel, c0)) < 0) n0.negate();

      // ---- chỉnh gương cho tư thế ngồi lái ----
      const pivot = spec.pivot ? new THREE.Vector3(...spec.pivot) : c0.clone();
      const D = new THREE.Vector3(...spec.aimDir).normalize();
      const q = new THREE.Quaternion();
      const c = c0.clone();
      const nDes = n0.clone();
      for (let it = 0; it < 4; it++) {
        const v = new THREE.Vector3().subVectors(c, this.eyeModel).normalize();
        nDes.subVectors(D, v).normalize();
        q.setFromUnitVectors(n0, nDes);
        c.copy(c0).sub(pivot).applyQuaternion(q).add(pivot);
      }
      const rot = (p) => p.clone().sub(pivot).applyQuaternion(q).add(pivot);
      // kính gương cửa nằm lọt trong vỏ: thu nhỏ 3% để mép kính không chồi ra khỏi vỏ sau khi chỉnh
      const shrink = spec.pivot ? 1.0 : 0.97;
      const glassPos = [];
      for (const t of glassTris) {
        for (const p of t.p) {
          const r = rot(p).sub(c).multiplyScalar(shrink).add(c).addScaledVector(nDes, 0.0008);
          glassPos.push(r.x, r.y, r.z);
        }
      }

      // ---- khung mặt kính (để dựng khung nhìn lệch trục) ----
      const Y = new THREE.Vector3(0, 1, 0);
      const vu0 = Y.clone().addScaledVector(nDes, -Y.dot(nDes)).normalize();
      const vr0 = new THREE.Vector3().crossVectors(vu0, nDes.clone().negate()).normalize();
      let rmin = Infinity, rmax = -Infinity, umin = Infinity, umax = -Infinity;
      for (let i = 0; i < glassPos.length; i += 3) {
        const d = new THREE.Vector3(glassPos[i], glassPos[i + 1], glassPos[i + 2]).sub(c);
        const r = d.dot(vr0), u = d.dot(vu0);
        rmin = Math.min(rmin, r); rmax = Math.max(rmax, r);
        umin = Math.min(umin, u); umax = Math.max(umax, u);
      }
      const wM = rmax - rmin, hM = umax - umin;

      const rt = this._makeRT(spec.rtWidth, hM / wM);

      const mat = new THREE.ShaderMaterial({
        uniforms: {
          tMirror: { value: rt.texture },
          textureMatrix: { value: new THREE.Matrix4() },
          reflectance: { value: spec.name === 'center' ? 0.86 : 0.82 },
          tint: { value: new THREE.Color(0.96, 0.98, 1.0) },
        },
        vertexShader: VERT,
        fragmentShader: FRAG,
        side: THREE.DoubleSide,
      });
      mat.toneMapped = true;

      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(glassPos, 3));
      geo.computeBoundingSphere();
      const glass = new THREE.Mesh(geo, mat);
      glass.name = `MirrorGlass_${spec.name}`;
      glass.castShadow = false;
      glass.receiveShadow = false;
      const parent = spec.meshName?.includes('Interior') && this.car.interiorGroup ? this.car.interiorGroup : wrap;
      if (spec.object) spec.object.visible = false; // mặt gương thật thay cho mặt gương của mô hình
      parent.add(glass);

      let spot = null;
      if (!spec.object && spec.name !== 'center') {
        const at = spotPlace(glassPos, c, vr0, vu0, Math.sign(vr0.x * c.x) || 1);
        if (at) {
          const srt = new THREE.WebGLRenderTarget(160, 160, { type: this.rtType, samples: 0, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false });
          const smat = new THREE.ShaderMaterial({ uniforms: { tMirror: { value: srt.texture } }, vertexShader: SPOT_VERT, fragmentShader: SPOT_FRAG, side: THREE.DoubleSide });
          const sg = new THREE.CircleGeometry(SPOT_R, 40), sp = sg.attributes.position, o = c.clone().addScaledVector(vr0, at[0]).addScaledVector(vu0, at[1]).addScaledVector(nDes, 0.0016);
          for (let i = 0; i < sp.count; i++) { const x = sp.getX(i), y = sp.getY(i), v = o.clone().addScaledVector(vr0, x).addScaledVector(vu0, y).addScaledVector(nDes, 0.0012 * (1 - (x * x + y * y) / (SPOT_R * SPOT_R))); sp.setXYZ(i, v.x, v.y, v.z); }
          sg.computeBoundingSphere();
          const disc = new THREE.Mesh(sg, smat);
          disc.name = `GuongCauLoi_${spec.name}`; disc.castShadow = disc.receiveShadow = false;
          glass.add(disc); // xoay theo kính khi chỉnh gương
          spot = { rt: srt, mat: smat, disc, at: o, age: 0 };
        }
      }

      let housingMesh = null;
      if (housingTris.length) {
        const hp = [], hn = [], hu = [];
        for (const t of housingTris) {
          for (let k = 0; k < 3; k++) {
            const r = rot(t.p[k]);
            hp.push(r.x, r.y, r.z);
            const nn = t.n[k].clone().applyQuaternion(q);
            hn.push(nn.x, nn.y, nn.z);
            hu.push(t.uv[k].x, t.uv[k].y);
          }
        }
        const hg = new THREE.BufferGeometry();
        hg.setAttribute('position', new THREE.Float32BufferAttribute(hp, 3));
        hg.setAttribute('normal', new THREE.Float32BufferAttribute(hn, 3));
        hg.setAttribute('uv', new THREE.Float32BufferAttribute(hu, 2));
        const housing = new THREE.Mesh(hg, src.material);
        housing.name = `MirrorHousing_${spec.name}`;
        housing.castShadow = true;
        housing.receiveShadow = true;
        parent.add(housing);
        housingMesh = housing;
      }

      this.mirrors.push({
        name: spec.name,
        widen: spec.widen,
        clip: opts.clip?.[spec.name] ?? 0,
        baseW: spec.rtWidth,
        aspect: hM / wM,
        rt,
        mat,
        glass,
        housing: housingMesh,
        spot,
        base: { c: c.clone(), n: nDes.clone(), vr: vr0.clone(), vu: vu0.clone() },
        pivot, hasPivot: !!spec.pivot,
        cM: c.clone(), nM: nDes.clone(), vrM: vr0, vuM: vu0,
        rmin, rmax, umin, umax,
        radius: Math.hypot(wM, hM) * 0.5,
        age: 1000,
        aimDeg: THREE.MathUtils.radToDeg(n0.angleTo(nDes)),
      });
    }

    this.spots = this.mirrors.filter((m) => m.spot);
    this.ready = this.mirrors.length > 0;
    if (this.ready) {
      console.info('[Gương] Đã dựng gương trên xe:', this.mirrors.map((m) => `${m.name} (chỉnh ${m.aimDeg.toFixed(1)}°, ${m.rt.width}x${m.rt.height})`).join(', '));
    }
  }

  _makeRT(baseW, aspect) {
    const rtW = Math.max(96, Math.round((baseW * this.rtScale) / 8) * 8);
    const rtH = Math.max(48, Math.round((rtW * aspect) / 8) * 8);
    return new THREE.WebGLRenderTarget(rtW, rtH, {
      type: this.rtType,
      samples: this.samples,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      generateMipmaps: false,
      depthBuffer: true,
    });
  }

  // [HIỆU NĂNG] Chế độ đồ họa. Gương vẫn là gương phẳng/lồi thật (cùng phép dựng mắt ảo), chỉ đổi tầm nhìn xa,
  // độ phân giải và nhịp vẽ lại.
  setQuality({ far, maxBudget, rtScale, samples }) {
    if (far) this.far = far;
    if (maxBudget) { this.maxBudget = maxBudget; this._applyMaterials(); }
    const scale = rtScale || this.rtScale, smp = samples ?? this.samples;
    if (scale !== this.rtScale || smp !== this.samples) {
      this.rtScale = scale;
      this.samples = smp;
      for (const m of this.mirrors) {
        m.rt.dispose();
        m.rt = this._makeRT(m.baseW, m.aspect);
        m.mat.uniforms.tMirror.value = m.rt.texture;
        m.age = 1000;
      }
    }
  }

  setEnabled(on) {
    this.enabled = !!on;
    this._applyMaterials();
  }

  _applyMaterials() {
    const real = this.enabled && this.live;
    for (const m of this.mirrors) {
      m.glass.material = real ? m.mat : this.fallbackMat;
      if (m.spot) m.spot.disc.visible = real && this.spotsOn && this.maxBudget > 1;
      m.age = 1000;
    }
  }

  // Người lái chỉnh gương (độ): pitchDeg > 0 = nhìn cao hơn, yawDeg > 0 = nhìn lệch sang phải.
  setAim(name, pitchDeg = 0, yawDeg = 0) {
    const m = this.mirrors.find((x) => x.name === name);
    if (!m) return;
    const Y = new THREE.Vector3(0, 1, 0);
    const pitch = THREE.MathUtils.degToRad(pitchDeg), yaw = THREE.MathUtils.degToRad(yawDeg);
    const right = new THREE.Vector3().crossVectors(m.base.n, Y).normalize();
    const q = new THREE.Quaternion().setFromAxisAngle(Y, yaw).multiply(new THREE.Quaternion().setFromAxisAngle(right, pitch));
    // gương cửa: kính đẩy ra một chút để mép không lún vào vỏ
    const out = m.hasPivot ? 0 : Math.abs(Math.sin(yaw)) * (m.rmax - m.rmin) / 2 + Math.abs(Math.sin(pitch)) * (m.umax - m.umin) / 2;
    const push = m.base.n.clone().multiplyScalar(out);
    const pos = m.pivot.clone().sub(m.pivot.clone().applyQuaternion(q)).add(push);
    for (const o of [m.glass, m.housing]) {
      if (!o) continue;
      o.quaternion.copy(q);
      o.position.copy(pos);
      o.updateMatrix();
    }
    m.cM.copy(m.base.c).sub(m.pivot).applyQuaternion(q).add(m.pivot).add(push);
    m.nM.copy(m.base.n).applyQuaternion(q);
    m.vrM.copy(m.base.vr).applyQuaternion(q);
    m.vuM.copy(m.base.vu).applyQuaternion(q);
    m.age = 1000;
  }

  /** Gọi mỗi khung hình, TRƯỚC renderer.render(scene, camera). */
  update(camera, live = true) {
    if (live !== this.live) { this.live = live; this._applyMaterials(); }
    if (!this.ready || !this.enabled || !live) return;
    const now = performance.now();
    if (this._lastT) this._avgDt += (Math.min(0.1, (now - this._lastT) / 1000) - this._avgDt) * 0.05;
    this._lastT = now;
    this.frame++;

    const T = this._tmp;
    const wrap = this.car.modelWrap;
    this.scene.updateMatrixWorld();
    camera.updateMatrixWorld();
    T.E.setFromMatrixPosition(camera.matrixWorld);
    T.projScreen.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    T.frustum.setFromProjectionMatrix(T.projScreen);
    T.m3.setFromMatrix4(wrap.matrixWorld);
    // [HIỆU NĂNG] số điểm ảnh màn hình trên 1 m ở khoảng cách 1 m (để biết gương hiện to hay nhỏ trên màn hình)
    const pxPerRad = this.renderer.domElement.height / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov || 60) / 2));

    // Chọn gương cần vẽ: gương đang lọt vào khung hình, mặt kính quay về phía mắt, lâu chưa vẽ nhất trước
    const cands = [];
    for (const m of this.mirrors) {
      m.age++;
      T.c.copy(m.cM).applyMatrix4(wrap.matrixWorld);
      T.n.copy(m.nM).applyMatrix3(T.m3).normalize();
      const facing = T.dE.copy(T.E).sub(T.c).dot(T.n);
      if (facing < 0.01) continue;
      T.sphere.center.copy(T.c);
      T.sphere.radius = m.radius;
      if (!T.frustum.intersectsSphere(T.sphere)) continue;
      // [HIỆU NĂNG] gương chỉ còn vài chục điểm ảnh trên màn hình (camera đuổi sau xe): vẽ lại thưa hơn (mỗi 4 khung)
      const px = (m.radius / Math.max(0.05, T.E.distanceTo(T.c))) * pxPerRad;
      if (px < 18 && m.age < 4) continue;
      cands.push(m);
    }
    if (!cands.length) return;
    // máy khoẻ (>55 khung/giây): vẽ cả 3 gương mỗi khung; vừa: 2; yếu: 1 (luân phiên)
    // [HIỆU NĂNG] chế độ Vừa/Thấp: tối đa 2 gương/khung → gương giữa mỗi khung, 2 gương cửa luân phiên
    const budget = Math.min(this.maxBudget, this._avgDt < 1 / 57 ? 3 : this._avgDt < 1 / 47 ? 2 : 1);
    cands.sort((a, b) => b.age * (b.name === 'center' ? 1.3 : 1) - a.age * (a.name === 'center' ? 1.3 : 1));

    const r = this.renderer;
    const prevTarget = r.getRenderTarget();
    const prevShadow = r.shadowMap.autoUpdate;
    const prevAuto = this.scene.matrixWorldAutoUpdate;
    r.shadowMap.autoUpdate = false;
    this.scene.matrixWorldAutoUpdate = false;
    // ẩn mặt kính gương (tránh tự soi vào chính nó) và đổi kính cửa sổ sang loại nhẹ
    const glassVis = this.mirrors.map((m) => m.glass.visible);
    for (const m of this.mirrors) m.glass.visible = false;
    const winMat = this.windowMesh ? this.windowMesh.material : null;
    if (this.windowMesh) this.windowMesh.material = this.cheapWindowMat;

    try {
      for (let i = 0; i < Math.min(budget, cands.length); i++) this._renderMirror(cands[i], T.E);
      // gương cầu lồi vẽ thưa: mỗi 3 khung một cái, luân phiên (ảnh nhỏ, nhìn lướt)
      if (this.spots.length && this.spotsOn && this.maxBudget > 1 && this.frame % 3 === 0) {
        const m = this.spots[this._spotTurn++ % this.spots.length];
        if (cands.includes(m)) this._renderSpot(m, T.E);
      }
    } finally {
      if (this.windowMesh) this.windowMesh.material = winMat;
      this.mirrors.forEach((m, i) => { m.glass.visible = glassVis[i]; });
      this.scene.matrixWorldAutoUpdate = prevAuto;
      r.shadowMap.autoUpdate = prevShadow;
      r.setRenderTarget(prevTarget);
    }
  }

  setSpots(on) { this.spotsOn = !!on; this._applyMaterials(); }

  // Gương cầu lồi: camera đặt ngay mặt gương, nhìn theo tia phản xạ từ mắt, góc rất rộng
  _renderSpot(m, eyeWorld) {
    const T = this._tmp, s = m.spot, cam = this.vCam, r = this.renderer;
    T.c.copy(s.at).applyMatrix4(m.glass.matrix).applyMatrix4(this.car.modelWrap.matrixWorld);
    T.n.copy(m.nM).applyMatrix3(T.m3).normalize();
    T.va.copy(T.c).sub(eyeWorld).normalize().reflect(T.n);             // hướng nhìn
    T.vn.copy(T.va).negate();
    T.vu.copy(m.vuM).applyMatrix3(T.m3).normalize();
    T.vr.crossVectors(T.vu, T.vn).normalize();
    T.vu.crossVectors(T.vn, T.vr);
    const near = 0.06, h = near * Math.tan(SPOT_HALF);
    cam.near = near; cam.far = Math.min(this.far, 110);
    cam.projectionMatrix.makePerspective(-h, h, h, -h, near, cam.far);
    cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
    cam.matrixWorld.makeBasis(T.vr, T.vu, T.vn).setPosition(T.c);
    cam.matrixWorldInverse.copy(cam.matrixWorld).invert();
    cam.matrix.copy(cam.matrixWorld);
    r.setRenderTarget(s.rt);
    r.clear();
    r.render(this.scene, cam);
    this.renderCount++;
  }

  _renderMirror(m, eyeWorld) {
    const T = this._tmp;
    const wrap = this.car.modelWrap;
    const mw = wrap.matrixWorld;
    T.c.copy(m.cM).applyMatrix4(mw);
    T.n.copy(m.nM).applyMatrix3(T.m3).normalize();
    T.vr.copy(m.vrM).applyMatrix3(T.m3).normalize();
    T.vu.copy(m.vuM).applyMatrix3(T.m3).normalize();
    T.vn.copy(T.n).negate(); // pháp tuyến khung nhìn hướng về mắt ảo (phía sau gương)

    // [SỬA] trước đây dùng chính T.E (= eyeWorld) làm biến tạm nên vị trí mắt bị ghi đè thành (mắt − tâm gương): gần gốc
    // toạ độ thì gần đúng, nhưng thành phố 1:1 đặt xe cách gốc hàng trăm mét → mắt ảo sai, gương vẽ sai hoặc không vẽ
    const d = T.dE.copy(eyeWorld).sub(T.c).dot(T.n);
    if (d < 0.01) return;
    T.Ep.copy(eyeWorld).addScaledVector(T.n, -2 * d); // mắt ảo = mắt đối xứng qua mặt gương

    T.pa.copy(T.c).addScaledVector(T.vr, m.rmin).addScaledVector(T.vu, m.umin);
    T.pb.copy(T.c).addScaledVector(T.vr, m.rmax).addScaledVector(T.vu, m.umin);
    T.pc.copy(T.c).addScaledVector(T.vr, m.rmin).addScaledVector(T.vu, m.umax);
    T.va.subVectors(T.pa, T.Ep);
    T.vb.subVectors(T.pb, T.Ep);
    T.vc.subVectors(T.pc, T.Ep);
    const dist = -T.va.dot(T.vn);
    if (dist < 0.01) return;
    const near = dist + m.clip; // cắt đúng tại mặt kính: không thấy vỏ gương, cửa xe sau kính
    const far = Math.max(near + 1, this.far); // [HIỆU NĂNG] tầm nhìn trong gương theo chế độ đồ họa (trước 1500 m)
    const k = near / dist; // khung nhìn ở mặt cắt gần (đẩy xa hơn mặt kính khi có clip)
    const l = T.vr.dot(T.va) * k, rr = T.vr.dot(T.vb) * k, b = T.vu.dot(T.va) * k, t = T.vu.dot(T.vc) * k;

    // ma trận chiếu để dán ảnh lên kính (gương phẳng khớp đúng 4 góc)
    T.pFlat.makePerspective(l, rr, t, b, near, far);
    // ma trận chiếu để vẽ: gương lồi nhìn rộng hơn quanh tâm
    const cx = (l + rr) / 2, cy = (b + t) / 2, hw = ((rr - l) / 2) * m.widen, hh = ((t - b) / 2) * m.widen;
    const cam = this.vCam;
    cam.near = near;
    cam.far = far;
    cam.projectionMatrix.makePerspective(cx - hw, cx + hw, cy + hh, cy - hh, near, far);
    cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
    cam.matrixWorld.makeBasis(T.vr, T.vu, T.vn).setPosition(T.Ep);
    cam.matrixWorldInverse.copy(cam.matrixWorld).invert();
    cam.matrix.copy(cam.matrixWorld);

    // textureMatrix tính theo toạ độ của xe -> ảnh "dính" vào kính khi xe di chuyển
    m.mat.uniforms.textureMatrix.value.copy(this._bias).multiply(T.pFlat).multiply(cam.matrixWorldInverse).multiply(mw).multiply(m.glass.matrix);

    const r = this.renderer;
    r.setRenderTarget(m.rt);
    r.clear();
    r.render(this.scene, cam);
    this.renderCount++;
    m.age = 0;
  }

  // Giữ tương thích với mã cũ (không còn lớp phủ 2D)
  updateTargets() {}
  renderOverlay() {}
}
