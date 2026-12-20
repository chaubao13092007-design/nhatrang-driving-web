import * as THREE from 'three';
import { addTrimeshCollider } from './world_cities.js';
import { createWaterShaderMaterial } from './textures.js';

// [MỚI khuôn thành phố] Nha Trang dựng 1:1 từ OpenStreetMap (© OpenStreetMap contributors, ODbL).
// Dữ liệu sinh offline bằng tools/city/build_city.py:
//   assets/models/nt_city_<ix>_<iz>.glb : mỗi ô 500 m gồm NT_Road (nhựa + vạch sơn), NT_Ground (vỉa hè, bó vỉa, cỏ, cát, kè,
//                                          cầu), NT_Bld (nhà thật OSM), NT_Gen (nhà ống phát sinh, sẽ thay dần)
//   assets/models/nt_city_water.glb      : mặt biển + sông hồ
//   assets/data/nt_city.json             : cây, đèn, đèn tín hiệu, mốc công trình, tên đường, điểm xuất phát
// Toạ độ: 1 đơn vị = 1 m, +X đông, +Z nam; gốc = tâm Tháp Trầm Hương.
const V = '20261220city';
const UV_SCALE = 0.12; // texture nhựa lặp ~8,3 m (khớp đường spline cũ)

// Nhựa đường + vạch sơn trong CÙNG một lưới: vạch được cắt sẵn khỏi mặt nhựa (không chồng hình → không nhấp nháy).
// COLOR_0.a = 1 ở vạch sơn (màu sơn trong rgb), 0 ở mặt nhựa. Toạ độ texture lấy theo vị trí thế giới (không cần UV).
function makeRoadMaterial(asphaltMat) {
  const m = asphaltMat.clone();
  m.vertexColors = true;
  m.flatShading = true;
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace(
      '#include <uv_vertex>',
      `#include <uv_vertex>
      vec2 ntUv = (modelMatrix * vec4(position, 1.0)).xz * ${UV_SCALE.toFixed(3)};
      #ifdef USE_MAP
        vMapUv = ntUv;
      #endif
      #ifdef USE_NORMALMAP
        vNormalMapUv = ntUv;
      #endif
      #ifdef USE_ROUGHNESSMAP
        vRoughnessMapUv = ntUv;
      #endif`
    );
    sh.fragmentShader = sh.fragmentShader.replace(
      '#include <color_fragment>',
      `#if defined( USE_COLOR_ALPHA )
        diffuseColor.rgb = mix(diffuseColor.rgb, vColor.rgb, vColor.a);
      #elif defined( USE_COLOR )
        diffuseColor.rgb *= vColor;
      #endif`
    );
  };
  m.customProgramCacheKey = () => 'ntRoad1';
  return m;
}

// Cọ dừa: thân cong nhẹ + 8 tàu lá (giữ kiểu dừa instanced của bản cũ)
function buildPalms(parent, list) {
  if (!list.length) return [];
  const trunkGeo = new THREE.CylinderGeometry(0.11, 0.23, 7.2, 8);
  trunkGeo.translate(0, 3.6, 0);
  const frondGeo = new THREE.BoxGeometry(0.62, 0.08, 3.1);
  frondGeo.translate(0, 0, 1.45);
  const n = list.length;
  const trunks = new THREE.InstancedMesh(trunkGeo, new THREE.MeshStandardMaterial({ color: 0x7a593f, roughness: 0.9 }), n);
  const fronds = new THREE.InstancedMesh(frondGeo, new THREE.MeshStandardMaterial({ color: 0x2f7d32, roughness: 0.72 }), n * 8);
  trunks.castShadow = fronds.castShadow = true;
  const d = new THREE.Object3D();
  const f = new THREE.Object3D();
  const top = new THREE.Vector3();
  let k = 0;
  list.forEach(([x, z, s], i) => {
    d.position.set(x, 0.15, z);
    d.rotation.set(0.05, i * 0.9, (i % 2 ? 1 : -1) * 0.08);
    d.scale.setScalar(s);
    d.updateMatrix();
    trunks.setMatrixAt(i, d.matrix);
    top.set(0, 7.1, 0).applyMatrix4(d.matrix);
    for (let j = 0; j < 8; j++) {
      f.position.copy(top);
      f.rotation.set(0.42 + (j % 2) * 0.16, (j / 8) * Math.PI * 2 + i * 0.5, 0, 'YXZ');
      f.scale.set(s, s, s * (0.88 + (j % 3) * 0.12));
      f.updateMatrix();
      fronds.setMatrixAt(k++, f.matrix);
    }
  });
  parent.add(trunks, fronds);
  return [trunks, fronds];
}

// Cây tán (bàng, phượng, sao...): thân + tán khối 20 mặt, màu lá dao động theo vị trí
// castShadow: cây đường phố đổ bóng; cây công viên/rừng (hàng nghìn cây xa đường) thì không, để lượt vẽ bóng nhẹ
function buildTrees(parent, list, castShadow = true) {
  if (!list.length) return [];
  const trunkGeo = new THREE.CylinderGeometry(0.16, 0.26, 3.4, 5, 1, true);
  trunkGeo.translate(0, 1.7, 0);
  const crownGeo = new THREE.IcosahedronGeometry(2.4, 0); // 20 mặt (trước 80) — khung cây tạm, sẽ thay mô hình cây thật
  crownGeo.scale(1, 0.78, 1);
  crownGeo.translate(0, 4.6, 0);
  const n = list.length;
  const trunks = new THREE.InstancedMesh(trunkGeo, new THREE.MeshStandardMaterial({ color: 0x5d4636, roughness: 0.92 }), n);
  const crowns = new THREE.InstancedMesh(crownGeo, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8, flatShading: true }), n);
  trunks.castShadow = crowns.castShadow = castShadow;
  const d = new THREE.Object3D();
  const c = new THREE.Color();
  list.forEach(([x, z, s], i) => {
    d.position.set(x, 0.15, z);
    d.rotation.set(0, (x * 0.37 + z * 0.11) % 6.28, 0);
    d.scale.set(s, s * (0.9 + 0.2 * Math.abs(Math.sin(x * 0.7 + z))), s);
    d.updateMatrix();
    trunks.setMatrixAt(i, d.matrix);
    crowns.setMatrixAt(i, d.matrix);
    const t = Math.abs(Math.sin(x * 12.9898 + z * 78.233)) % 1;
    c.setRGB(0.16 + 0.08 * t, 0.3 + 0.1 * t, 0.12 + 0.04 * t, THREE.SRGBColorSpace);
    crowns.setColorAt(i, c);
  });
  parent.add(trunks, crowns);
  return [trunks, crowns];
}

// Cột đèn đường (cột 8 m + tay vươn + chao đèn tự sáng ban đêm)
function buildLamps(parent, list) {
  if (!list.length) return { meshes: [], headMat: null };
  const poleGeo = new THREE.CylinderGeometry(0.07, 0.11, 8, 6);
  poleGeo.translate(0, 4, 0);
  const armGeo = new THREE.BoxGeometry(0.08, 0.08, 1.8);
  armGeo.translate(0, 7.85, -0.9);
  const headGeo = new THREE.BoxGeometry(0.32, 0.12, 0.6);
  headGeo.translate(0, 7.78, -1.7);
  const steel = new THREE.MeshStandardMaterial({ color: 0x8f969c, metalness: 0.5, roughness: 0.45 });
  const headMat = new THREE.MeshStandardMaterial({ color: 0xd7d7d2, roughness: 0.4, emissive: 0xffc77a, emissiveIntensity: 0 });
  const n = list.length;
  const poles = new THREE.InstancedMesh(poleGeo, steel, n);
  const arms = new THREE.InstancedMesh(armGeo, steel, n);
  const heads = new THREE.InstancedMesh(headGeo, headMat, n);
  poles.castShadow = arms.castShadow = true;
  const d = new THREE.Object3D();
  list.forEach(([x, z, yaw], i) => {
    d.position.set(x, 0.15, z);
    d.rotation.set(0, yaw, 0);
    d.updateMatrix();
    poles.setMatrixAt(i, d.matrix);
    arms.setMatrixAt(i, d.matrix);
    heads.setMatrixAt(i, d.matrix);
  });
  parent.add(poles, arms, heads);
  return { meshes: [poles, arms, heads], headMat };
}

// Đèn tín hiệu giao thông tại nút OSM highway=traffic_signals (cột + hộp đèn, đặt bên phải mép đường)
function buildSignals(parent, list) {
  if (!list.length) return [];
  const poleGeo = new THREE.CylinderGeometry(0.07, 0.08, 3.4, 6);
  poleGeo.translate(0, 1.7, 0);
  const boxGeo = new THREE.BoxGeometry(0.34, 0.95, 0.26);
  boxGeo.translate(0, 3.1, 0.2);
  const n = list.length;
  const poles = new THREE.InstancedMesh(poleGeo, new THREE.MeshStandardMaterial({ color: 0x3b3f44, roughness: 0.6 }), n);
  const boxes = new THREE.InstancedMesh(boxGeo, new THREE.MeshStandardMaterial({ color: 0x1d1f22, roughness: 0.5 }), n);
  poles.castShadow = boxes.castShadow = true;
  const d = new THREE.Object3D();
  list.forEach(([x, z, yaw, w], i) => {
    // lệch sang bên phải hướng đường một nửa bề rộng + 1 m (lên vỉa hè)
    const off = w / 2 + 1.0;
    d.position.set(x + Math.cos(yaw) * off, 0.15, z - Math.sin(yaw) * off);
    d.rotation.set(0, yaw, 0);
    d.updateMatrix();
    poles.setMatrixAt(i, d.matrix);
    boxes.setMatrixAt(i, d.matrix);
  });
  parent.add(poles, boxes);
  return [poles, boxes];
}

// Nhà ống phát sinh (assets/data/nt_gen_houses.bin, 24 byte/căn) → lưới khối hộp theo từng ô, cùng định dạng đỉnh với
// NT_Bld trong GLB (vị trí float32 + màu RGBA8 tuyến tính) để gộp chung một lệnh vẽ mỗi ô.
const srgbToLin8 = (c) => {
  const v = c / 255;
  return Math.round((v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)) * 255);
};
function parseGenHouses(buf, palette, tileOf) {
  const dv = new DataView(buf);
  const magic = String.fromCharCode(dv.getUint8(0), dv.getUint8(1), dv.getUint8(2), dv.getUint8(3));
  if (magic !== 'NTGH') throw new Error('nt_gen_houses.bin sai định dạng');
  const count = dv.getUint32(6, true);
  const pal = palette.map((h) => {
    const n = parseInt(h.slice(1), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  });
  const perTile = new Map();
  let off = 10;
  for (let i = 0; i < count; i++, off += 24) {
    const ox = dv.getFloat32(off, true), oz = dv.getFloat32(off + 4, true);
    const ux = dv.getFloat32(off + 8, true), uz = dv.getFloat32(off + 12, true);
    const w = dv.getUint16(off + 16, true) / 100, d = dv.getUint16(off + 18, true) / 100, h = dv.getUint16(off + 20, true) / 100;
    const ci = dv.getUint8(off + 22);
    const nx = uz, nz = -ux; // chiều sâu: vào trong ô phố
    const cx = ox + ux * w * 0.5 + nx * d * 0.5, cz = oz + uz * w * 0.5 + nz * d * 0.5;
    const key = tileOf(cx, cz);
    if (!perTile.has(key)) perTile.set(key, []);
    perTile.get(key).push([ox, oz, ux, uz, nx, nz, w, d, h, pal[ci] || pal[0]]);
  }
  return { count, perTile };
}
function genHouseArrays(list, yBase) {
  const n = list.length;
  const pos = new Float32Array(n * 12 * 3);
  const col = new Uint8Array(n * 12 * 4);
  const idx = new Uint32Array(n * 30);
  let v = 0, t = 0;
  for (const [ox, oz, ux, uz, nx, nz, w, d, h, c] of list) {
    const P = [
      [ox, oz], [ox + ux * w, oz + uz * w], [ox + ux * w + nx * d, oz + uz * w + nz * d], [ox + nx * d, oz + nz * d],
    ];
    const wall = [srgbToLin8(c[0]), srgbToLin8(c[1]), srgbToLin8(c[2])];
    const roof = [srgbToLin8(c[0] * 0.62), srgbToLin8(c[1] * 0.62), srgbToLin8(c[2] * 0.62)];
    const v0 = v;
    // 4 đỉnh chân + 4 đỉnh đỉnh tường (màu tường) + 4 đỉnh mái (màu mái)
    for (let k = 0; k < 4; k++) { pos.set([P[k][0], yBase, P[k][1]], v * 3); col.set([...wall, 255], v * 4); v++; }
    for (let k = 0; k < 4; k++) { pos.set([P[k][0], yBase + h, P[k][1]], v * 3); col.set([...wall, 255], v * 4); v++; }
    for (let k = 0; k < 4; k++) { pos.set([P[k][0], yBase + h, P[k][1]], v * 3); col.set([...roof, 255], v * 4); v++; }
    // P ngược chiều kim đồng hồ khi nhìn từ trên xuống → tường (chân a, chân b, đỉnh b) quay mặt ra ngoài; mái quay lên
    for (let k = 0; k < 4; k++) {
      const a = v0 + k, b = v0 + ((k + 1) % 4);
      idx.set([a, b, b + 4, a, b + 4, a + 4], t);
      t += 6;
    }
    idx.set([v0 + 8, v0 + 9, v0 + 10, v0 + 8, v0 + 10, v0 + 11], t);
    t += 6;
  }
  return { pos, col, idx };
}
function mergeInto(mesh, arrays) {
  // gộp lưới nhà phát sinh vào lưới NT_Bld của ô (hoặc tạo mới)
  const g0 = mesh ? mesh.geometry : null;
  const p0 = g0 ? g0.attributes.position : null;
  const c0 = g0 ? g0.attributes.color : null;
  const i0 = g0 ? g0.index : null;
  const n0 = p0 ? p0.count : 0;
  const pos = new Float32Array(n0 * 3 + arrays.pos.length);
  const col = new Uint8Array(n0 * 4 + arrays.col.length);
  const idx = new Uint32Array((i0 ? i0.count : 0) + arrays.idx.length);
  if (p0) {
    for (let i = 0; i < n0; i++) { pos[i * 3] = p0.getX(i); pos[i * 3 + 1] = p0.getY(i); pos[i * 3 + 2] = p0.getZ(i); }
    if (c0 && c0.array instanceof Uint8Array && c0.itemSize === 4) col.set(c0.array, 0);
    else for (let i = 0; i < n0; i++) col.set([200, 190, 175, 255], i * 4);
    idx.set(i0.array, 0);
  }
  pos.set(arrays.pos, n0 * 3);
  col.set(arrays.col, n0 * 4);
  for (let i = 0; i < arrays.idx.length; i++) idx[(i0 ? i0.count : 0) + i] = arrays.idx[i] + n0;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 4, true));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  g.computeBoundingSphere();
  g.computeBoundingBox();
  if (g0) g0.dispose();
  return g;
}

export async function buildNhaTrangCity({ RAPIER, world, parent, loader, asphaltMat, sunDir, waterMaterials, onProgress = () => {} }) {
  const res = await fetch(`./assets/data/nt_city.json?v=${V}`);
  const data = await res.json();
  const group = new THREE.Group();
  group.name = 'NT_City_OSM';
  parent.add(group);

  const mats = {
    NT_Road: makeRoadMaterial(asphaltMat),
    NT_Ground: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, flatShading: true }),
    NT_Building: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.86, flatShading: true }),
  };
  mats.NT_Road.name = 'NT_Road';
  mats.NT_Ground.name = 'NT_Ground';
  mats.NT_Building.name = 'NT_Building';

  const stats = { tiles: 0, tris: 0, colliders: 0, genHouses: 0, osmBuildings: data.stats.osm_buildings };
  const tileRoots = new Map();
  let done = 0;
  const loadOne = (t) =>
    new Promise((resolve, reject) => {
      loader.load(`./assets/models/${t.file}?v=${V}`, (gltf) => {
        const root = gltf.scene;
        root.name = t.file;
        root.updateMatrixWorld(true);
        root.traverse((o) => {
          if (!o.isMesh) return;
          const kind = o.name;
          o.material = kind === 'NT_Road' ? mats.NT_Road : kind === 'NT_Ground' ? mats.NT_Ground : mats.NT_Building;
          o.receiveShadow = true;
          o.castShadow = kind === 'NT_Bld' || kind === 'NT_Gen';
          o.userData.osmKind = kind; // NT_Bld = nhà thật OSM, NT_Gen = nhà phát sinh
        });
        tileRoots.set(t.file, root);
        group.add(root);
        stats.tiles++;
        done++;
        if (done % 8 === 0) onProgress(18 + Math.round((done / data.tiles.length) * 30), `Đang nạp khuôn phố Nha Trang (OSM) ${done}/${data.tiles.length} ô...`);
        resolve();
      }, undefined, reject);
    });
  const genReq = fetch(`./assets/data/${data.gen_houses.file}?v=${V}`).then((r) => r.arrayBuffer());
  await Promise.all(data.tiles.map(loadOne));

  // Nhà ống phát sinh: dựng theo ô 500 m rồi gộp vào lưới NT_Bld của ô đó
  onProgress(48, 'Đang dựng dãy nhà ống (lấp chỗ OSM chưa vẽ nhà)...');
  const T = data.tile_size;
  const bx0 = data.bbox.x0 - data.bbox.ring, bz1 = data.bbox.z1 + data.bbox.ring; // góc tây–nam của lưới ô
  const tileOf = (x, z) => `nt_city_${String(Math.floor((x - bx0) / T)).padStart(2, '0')}_${String(Math.floor((bz1 - z) / T)).padStart(2, '0')}.glb`;
  const gen = parseGenHouses(await genReq, data.gen_houses.palette_srgb, tileOf);
  stats.genHouses = gen.count;
  for (const [file, list] of gen.perTile) {
    let root = tileRoots.get(file);
    if (!root) {
      root = new THREE.Group();
      root.name = file;
      group.add(root);
      tileRoots.set(file, root);
    }
    let bld = root.getObjectByName('NT_Bld');
    const arrays = genHouseArrays(list, data.heights.ground);
    if (bld && bld.isMesh) {
      bld.geometry = mergeInto(bld, arrays);
    } else {
      bld = new THREE.Mesh(mergeInto(null, arrays), mats.NT_Building);
      bld.name = 'NT_Bld';
      bld.receiveShadow = true;
      bld.castShadow = true;
      root.add(bld);
    }
    bld.userData.genHouses = list.length; // số nhà phát sinh đã gộp vào ô này
  }

  // Va chạm: mặt đường / vỉa hè / bó vỉa / cầu / khối nhà đều là trimesh theo từng ô (như cách cũ)
  group.updateMatrixWorld(true);
  for (const root of tileRoots.values()) {
    root.traverse((o) => {
      if (!o.isMesh) return;
      stats.tris += o.geometry.index ? o.geometry.index.count / 3 : o.geometry.attributes.position.count / 3;
      if (addTrimeshCollider(RAPIER, world, o.geometry, o.matrixWorld)) stats.colliders++;
    });
  }

  // Mặt biển + sông hồ (một lưới, shader nước sẵn có; toạ độ cục bộ x/bắc như PlaneGeometry cũ)
  const waterGltf = await new Promise((resolve, reject) => loader.load(`./assets/models/nt_city_water.glb?v=${V}`, resolve, undefined, reject));
  const oceanMat = createWaterShaderMaterial({ shallow: 0x1491a6, deep: 0x073b66, skyTint: 0xbae6fd, waveAmp: 0.16, sunDir });
  waterMaterials.push(oceanMat);
  const farLand = [];
  waterGltf.scene.traverse((o) => {
    if (!o.isMesh) return;
    if (o.name === 'NT_FarLand') {
      // đất liền ngoài vành (theo DEM Copernicus), phẳng, thấp hơn địa hình xa nt_vista
      o.material = mats.NT_Ground;
      o.receiveShadow = true;
      farLand.push(o);
    } else {
      o.material = oceanMat;
      o.userData.ignoreGTAO = true;
    }
  });
  const water = waterGltf.scene;
  water.rotation.x = -Math.PI / 2;
  water.position.y = data.heights.water;
  water.name = 'NT_Water';
  group.add(water);
  water.updateMatrixWorld(true);
  for (const o of farLand) if (addTrimeshCollider(RAPIER, world, o.geometry, o.matrixWorld)) stats.colliders++;

  // Cây, đèn, đèn tín hiệu (instanced: vài lệnh vẽ cho hàng nghìn vật)
  const props = new THREE.Group();
  props.name = 'NT_Props';
  group.add(props);
  buildPalms(props, data.palms);
  buildTrees(props, data.trees, true);
  buildTrees(props, data.trees_park || [], false);
  const lamps = buildLamps(props, data.lamps);
  buildSignals(props, data.signals);
  // va chạm thân cây/cột đèn (trụ tròn tĩnh)
  const addPost = (x, z, r, h) => {
    world.createCollider(RAPIER.ColliderDesc.cylinder(h / 2, r).setTranslation(x, 0.15 + h / 2, z).setFriction(0.8));
  };
  data.palms.forEach(([x, z, s]) => addPost(x, z, 0.2 * s, 6));
  data.trees.forEach(([x, z, s]) => addPost(x, z, 0.24 * s, 3));
  (data.trees_park || []).forEach(([x, z, s]) => addPost(x, z, 0.24 * s, 3));
  data.lamps.forEach(([x, z]) => addPost(x, z, 0.1, 6));
  data.signals.forEach(([x, z, yaw, w]) => {
    const off = w / 2 + 1.0;
    addPost(x + Math.cos(yaw) * off, z - Math.sin(yaw) * off, 0.08, 3);
  });

  // Tra tên đường gần nhất (cho HUD): lưới băm 50 m các đoạn đường chính
  const segGrid = new Map();
  const cell = 50;
  for (const [name, lines] of Object.entries(data.road_names || {})) {
    for (const pts of lines) {
      for (let i = 0; i < pts.length - 1; i++) {
        const [ax, az] = pts[i], [bx, bz] = pts[i + 1];
        const minx = Math.floor(Math.min(ax, bx) / cell) - 1, maxx = Math.floor(Math.max(ax, bx) / cell) + 1;
        const minz = Math.floor(Math.min(az, bz) / cell) - 1, maxz = Math.floor(Math.max(az, bz) / cell) + 1;
        for (let gx = minx; gx <= maxx; gx++) for (let gz = minz; gz <= maxz; gz++) {
          const key = gx * 100003 + gz;
          if (!segGrid.has(key)) segGrid.set(key, []);
          segGrid.get(key).push([ax, az, bx, bz, name]);
        }
      }
    }
  }
  const nearestRoad = (x, z) => {
    const segs = segGrid.get(Math.floor(x / cell) * 100003 + Math.floor(z / cell));
    if (!segs) return null;
    let best = null, bd = 30 * 30;
    for (const [ax, az, bx, bz, name] of segs) {
      const dx = bx - ax, dz = bz - az;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
      const ex = ax + dx * t - x, ez = az + dz * t - z;
      const d2 = ex * ex + ez * ez;
      if (d2 < bd) { bd = d2; best = name; }
    }
    return best;
  };

  const bb = data.bbox;
  return {
    group,
    data,
    stats,
    spawn: data.spawn,
    landmarks: Object.fromEntries((data.landmarks || []).map((m) => [m.key, m])),
    // vùng Nha Trang (khung dữ liệu + vành), dùng để bật/tắt núi xa và chú thích OSM
    contains: (x, z) => x > bb.x0 - bb.ring - 4000 && x < bb.x1 + 30000 && z > bb.z0 - bb.ring - 30000 && z < bb.z1 + bb.ring + 30000,
    nearestRoad,
    setNight(isNight) {
      if (lamps.headMat) lamps.headMat.emissiveIntensity = isNight ? 2.2 : 0;
    },
  };
}
