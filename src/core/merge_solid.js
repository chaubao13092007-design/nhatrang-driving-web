import * as THREE from 'three';

// GỘP VẬT ĐẶC MỘT MÀU: biển, trụ, bậc thềm, mái... mỗi món một vật liệu trơn (chỉ có màu, độ nhám, kim loại, tự sáng) thì mỗi món là
// một lệnh vẽ, CPU tốn ~10–20 µs/lệnh. Ở đây gộp tất cả vào một lưới; mỗi đỉnh nhớ số thứ tự vật liệu, còn thông số đọc từ bảng uniform
// chép từ vật liệu gốc MỖI KHUNG, nên mã cũ đổi màu / độ sáng ban đêm trên vật liệu gốc vẫn có tác dụng như trước.
//   mergeSolidMeshes(nhóm)     lưới thường đứng yên trong nhóm → tối đa 2 lệnh vẽ (có / không đổ bóng)
//   mergeSolidInstances(nhóm)  các InstancedMesh đặt cùng chỗ (cột + chao đèn...) → 1 lệnh vẽ
const N = 48; // số vật liệu tối đa mỗi bảng; một cỡ duy nhất để chỉ có 1 bản shader
const P = THREE.Material.prototype;
const palettes = [], byKey = new Map(), geoCache = new Map();

export function isSolid(m) {
  if (!m || Array.isArray(m) || m.type !== 'MeshStandardMaterial' || m.transparent || m.alphaTest > 0 || m.vertexColors || m.wireframe || !m.visible || m.polygonOffset) return false;
  if (m.onBeforeCompile !== P.onBeforeCompile || m.customProgramCacheKey !== P.customProgramCacheKey || !m.depthWrite || !m.depthTest) return false;
  for (const k in m) if (m[k]?.isTexture) return false;
  return true;
}
const matKey = (m) => [m.side, m.shadowSide, m.envMapIntensity, m.flatShading, m.fog, m.toneMapped].join();

function write(p) {
  for (let i = 0; i < p.mats.length; i++) {
    const m = p.mats[i], c = m.color, e = m.emissive, k = m.emissiveIntensity, j = i * 4;
    p.a[j] = c.r; p.a[j + 1] = c.g; p.a[j + 2] = c.b; p.a[j + 3] = m.roughness;
    p.b[j] = e.r * k; p.b[j + 1] = e.g * k; p.b[j + 2] = e.b * k; p.b[j + 3] = m.metalness;
  }
}
export function syncSolidPalettes() { for (const p of palettes) write(p); }

function paletteFor(mats) {
  const key = mats.map((m) => m.id).join();
  let p = byKey.get(key);
  if (p) return p;
  const src = mats[0];
  p = { mats, a: new Float32Array(N * 4), b: new Float32Array(N * 4) };
  const mat = new THREE.MeshStandardMaterial({ side: src.side, shadowSide: src.shadowSide, envMapIntensity: src.envMapIntensity, flatShading: src.flatShading, fog: src.fog, toneMapped: src.toneMapped });
  mat.name = 'NT_GopMau';
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uSmA = { value: p.a }; sh.uniforms.uSmB = { value: p.b };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\nattribute float aSm;\nuniform vec4 uSmA[ ${N} ];\nuniform vec4 uSmB[ ${N} ];\nflat varying vec4 vSmA;\nflat varying vec4 vSmB;`)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n int smI = int( aSm + 0.5 ); vSmA = uSmA[ smI ]; vSmB = uSmB[ smI ];');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nflat varying vec4 vSmA;\nflat varying vec4 vSmB;')
      .replace('vec4 diffuseColor = vec4( diffuse, opacity );', 'vec4 diffuseColor = vec4( vSmA.rgb, 1.0 );')
      .replace('vec3 totalEmissiveRadiance = emissive;', 'vec3 totalEmissiveRadiance = vSmB.rgb;')
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor = vSmA.w;')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n metalnessFactor = vSmB.w;');
  };
  mat.customProgramCacheKey = () => 'nt-solid-1';
  p.mat = mat;
  write(p);
  palettes.push(p); byKey.set(key, p);
  return p;
}

const _v = new THREE.Vector3(), _n = new THREE.Matrix3();
// parts: [{ geometry, matrix | null, slot }]
export function bakeGeometry(parts, withNormal = true) {
  let nv = 0, ni = 0;
  for (const { geometry: g, count } of parts) { nv += g.attributes.position.count; ni += count ?? (g.index ? g.index.count : g.attributes.position.count); }
  const pos = new Float32Array(nv * 3), nor = withNormal ? new Float32Array(nv * 3) : null, slot = withNormal ? new Float32Array(nv) : null;
  const idx = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni);
  let v = 0, k = 0;
  for (const { geometry: g, matrix, slot: s, start = 0, count } of parts) {
    const p = g.attributes.position, q = g.attributes.normal, flip = matrix && matrix.determinant() < 0;
    if (matrix) _n.getNormalMatrix(matrix);
    for (let i = 0; i < p.count; i++) {
      _v.fromBufferAttribute(p, i); if (matrix) _v.applyMatrix4(matrix);
      _v.toArray(pos, (v + i) * 3);
      if (withNormal) { _v.fromBufferAttribute(q, i); if (matrix) _v.applyMatrix3(_n).normalize(); _v.toArray(nor, (v + i) * 3); slot[v + i] = s; }
    }
    const n = count ?? (g.index ? g.index.count : p.count);
    for (let i = 0; i < n; i += 3) for (let j = 0; j < 3; j++) { const w = start + i + (flip ? 2 - j : j); idx[k++] = v + (g.index ? g.index.getX(w) : w); }
    v += p.count;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  if (withNormal) { out.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); out.setAttribute('aSm', new THREE.BufferAttribute(slot, 1)); }
  out.setIndex(new THREE.BufferAttribute(idx, 1));
  out.computeBoundingSphere(); out.computeBoundingBox();
  return out;
}

const usable = (o) => isSolid(o.material) && o.visible && !o.children.length && o.geometry.attributes.normal && !Object.keys(o.geometry.morphAttributes).length
  && o.geometry.drawRange.count === Infinity && !(o.isInstancedMesh ? o._cdm : o.customDepthMaterial) && !o.isSkinnedMesh && !o.isBatchedMesh;

export function mergeSolidMeshes(root) {
  root.updateWorldMatrix(true, true);
  const inv = root.matrixWorld.clone().invert(), groups = new Map();
  root.traverse((o) => {
    if (!o.isMesh || o.isInstancedMesh || !usable(o)) return;
    for (let a = o; a !== root; a = a.parent) if (!a.visible) return; // nhóm chỉ hiện ban đêm: để nguyên
    const key = [matKey(o.material), o.castShadow, o.receiveShadow, o.layers.mask, o.renderOrder, !!o.userData.ignoreGTAO, o.frustumCulled].join('|');
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(o);
  });
  let saved = 0;
  for (const all of groups.values()) {
    const mats = [...new Set(all.map((o) => o.material))];
    for (let at = 0; at < mats.length; at += N) {
      const set = mats.slice(at, at + N), list = all.filter((o) => set.includes(o.material));
      if (list.length < 2) continue;
      const geo = bakeGeometry(list.map((o) => ({ geometry: o.geometry, matrix: inv.clone().multiply(o.matrixWorld), slot: set.indexOf(o.material) })));
      const m = new THREE.Mesh(geo, paletteFor(set).mat), f = list[0];
      m.name = 'NT_GopMau'; m.castShadow = f.castShadow; m.receiveShadow = f.receiveShadow; m.layers.mask = f.layers.mask; m.renderOrder = f.renderOrder;
      m.userData.ignoreGTAO = f.userData.ignoreGTAO; m.frustumCulled = f.frustumCulled;
      for (const o of list) { o.removeFromParent(); o.geometry.dispose(); }
      root.add(m); m.updateMatrixWorld(true);
      saved += list.length - 1;
    }
  }
  return saved;
}

export function mergeSolidInstances(root) {
  const sets = [];
  for (const o of root.children) {
    if (!o.isInstancedMesh || !usable(o) || o.instanceColor || o.morphTexture || o.count !== o.instanceMatrix.count || !o.count) continue;
    o.updateMatrix();
    const a = o.instanceMatrix.array, key = [matKey(o.material), o.renderOrder, !!o.userData.ignoreGTAO, o.frustumCulled].join('|');
    const s = sets.find((q) => q.key === key && q.n === o.count && q.m.equals(o.matrix) && q.a.every((x, i) => x === a[i]));
    if (s) s.list.push(o); else sets.push({ key, n: o.count, a, m: o.matrix.clone(), list: [o] });
  }
  let saved = 0;
  for (const { list, a, n } of sets) {
    if (list.length < 2) continue;
    const mats = [...new Set(list.map((o) => o.material))];
    if (mats.length > N) continue;
    const gk = list.map((o) => o.geometry.id + ':' + mats.indexOf(o.material)).join();
    let geo = geoCache.get(gk);
    if (!geo) geoCache.set(gk, geo = bakeGeometry(list.map((o) => ({ geometry: o.geometry, matrix: null, slot: mats.indexOf(o.material) }))));
    const f = list[0], m = new THREE.InstancedMesh(geo, paletteFor(mats).mat, n);
    m.name = 'NT_GopMau'; m.instanceMatrix.array.set(a);
    m.matrix.copy(f.matrix); m.matrix.decompose(m.position, m.quaternion, m.scale);
    m.castShadow = list.some((o) => o.castShadow); m.receiveShadow = list.some((o) => o.receiveShadow);
    m.layers.mask = list.reduce((s, o) => s | o.layers.mask, 0);
    m.renderOrder = f.renderOrder; m.userData.ignoreGTAO = f.userData.ignoreGTAO; m.frustumCulled = f.frustumCulled;
    for (const o of list) { o.removeFromParent(); o.dispose(); }
    root.add(m); m.updateMatrixWorld(true);
    saved += list.length - 1;
  }
  return saved;
}
