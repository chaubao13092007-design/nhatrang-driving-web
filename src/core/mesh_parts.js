import * as THREE from 'three';

// Tách chi tiết rời (cần gạt, cần số, bàn đạp...) ra khỏi các lưới gộp của mô hình xe để cử động được.
// Mảnh = các tam giác nối nhau qua đỉnh trùng vị trí. Lưới có nhiều nhóm vật liệu vẫn giữ nguyên nhóm.

export function components(P, I) {
  const id = new Map(), par = [], find = (a) => { while (par[a] !== a) a = par[a] = par[par[a]]; return a; };
  const node = new Int32Array(I.count);
  for (let i = 0; i < I.count; i++) {
    const k = I.getX(i), key = `${Math.round(P.getX(k) * 1e4)},${Math.round(P.getY(k) * 1e4)},${Math.round(P.getZ(k) * 1e4)}`;
    let n = id.get(key);
    if (n === undefined) { n = par.length; par.push(n); id.set(key, n); }
    node[i] = n;
  }
  for (let i = 0; i < I.count; i += 3) { const a = find(node[i]); par[find(node[i + 1])] = a; par[find(node[i + 2])] = a; }
  const out = new Map();
  for (let i = 0; i < I.count; i += 3) { const r = find(node[i]); if (!out.has(r)) out.set(r, []); out.get(r).push(i); }
  return [...out.values()];
}

// Hộp bao từng mảnh theo toạ độ mô hình: [{ tris, lo, hi }]
export function boxedComponents(mesh, M) {
  const P = mesh.geometry.attributes.position, I = mesh.geometry.index, p = new THREE.Vector3();
  return components(P, I).map((tris) => {
    const lo = new THREE.Vector3(9, 9, 9), hi = new THREE.Vector3(-9, -9, -9);
    for (const t of tris) for (let k = 0; k < 3; k++) { p.fromBufferAttribute(P, I.getX(t + k)).applyMatrix4(M); lo.min(p); hi.max(p); }
    return { tris, lo, hi };
  });
}

export function materialAt(mesh, t) {
  if (!Array.isArray(mesh.material)) return mesh.material;
  return mesh.material[mesh.geometry.groups.find((q) => t >= q.start && t < q.start + q.count)?.materialIndex ?? 0];
}

// Lưới mới (toạ độ mô hình trừ `pivot`) từ danh sách tam giác
export function partMesh(mesh, M, tris, pivot = new THREE.Vector3()) {
  const { position: P, normal: N, uv: UV } = mesh.geometry.attributes, I = mesh.geometry.index;
  const NM = new THREE.Matrix3().getNormalMatrix(M), p = new THREE.Vector3(), n = tris.length * 3;
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), uv = new Float32Array(n * 2);
  tris.forEach((t, i) => { for (let k = 0; k < 3; k++) {
    const v = I.getX(t + k), j = i * 3 + k;
    p.fromBufferAttribute(P, v).applyMatrix4(M).sub(pivot).toArray(pos, j * 3);
    if (N) p.fromBufferAttribute(N, v).applyMatrix3(NM).normalize().toArray(nor, j * 3);
    if (UV) { uv[j * 2] = UV.getX(v); uv[j * 2 + 1] = UV.getY(v); }
  } });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  const m = new THREE.Mesh(g, materialAt(mesh, tris[0]));
  m.position.copy(pivot);
  m.castShadow = mesh.castShadow; m.receiveShadow = mesh.receiveShadow; m.layers.mask = mesh.layers.mask;
  return m;
}

export function removeTriangles(mesh, taken) {
  const g = mesh.geometry, I = g.index, n = g.attributes.position.count, keep = [], ng = g.clone();
  const groups = g.groups.length ? g.groups : [{ start: 0, count: I.count, materialIndex: 0 }];
  ng.clearGroups();
  for (const gr of groups) {
    const start = keep.length;
    for (let t = gr.start; t < Math.min(gr.start + gr.count, I.count); t += 3) if (!taken.has(t)) keep.push(I.getX(t), I.getX(t + 1), I.getX(t + 2));
    if (Array.isArray(mesh.material)) ng.addGroup(start, keep.length - start, gr.materialIndex);
  }
  ng.setIndex(n > 65535 ? new THREE.Uint32BufferAttribute(keep, 1) : new THREE.Uint16BufferAttribute(keep, 1));
  mesh.geometry = ng;
}
