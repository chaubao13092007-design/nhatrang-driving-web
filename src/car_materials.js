// =====================================================================================
// CHẤT LIỆU SIÊU XE supercar_gt (mô hình dựng bằng tools/vehicles/prepare_supercar.py)
// -------------------------------------------------------------------------------------
// buildSupercarVisual(gltfScene, { THREE }) trả về:
//   root      Group trong toạ độ mô hình (+Z đầu xe, +X trái, gốc giữa hai cầu trên mặt đất)
//   wheels    {FL,FR,RL,RR}: Object3D đặt tại tâm bánh, hình giữ trục mô hình (gắn vào spinNode
//             của carGroup thì xoay rotation.y = PI như xe Vios)
//   calipers  {FL,FR,RL,RR}: cùm phanh, gốc ở tâm bánh, không quay theo bánh
//   steering  Object3D quay quanh trục lái bằng rotation.z (cùng chiều dấu với steeringSpinner của Vios)
//   lights    {head,brake,rev,turnL,turnR}: mảng vật liệu, bật/tắt bằng emissiveIntensity
//   mirrorGlass {L,R,C}: lưới mặt gương
//   eyeModel  mắt người lái (ghế trái), toạ độ mô hình
//   dims      số đo (mét); dims.cluster {pos,normal,up,w,h} là mặt đồng hồ phẳng, dims.screen là màn hình giữa
// setPaint(root, màu): màu là số/chuỗi màu hoặc id trong SUPERCAR_PAINTS.
// =====================================================================================

export const SUPERCAR_PAINTS = [
  { id: 'ruou-vang', name: 'Đỏ rượu vang', color: 0x99081f, metalness: 0.78, roughness: 0.3, flop: 0.3 },
  { id: 'bac-titan', name: 'Bạc titan', color: 0xa4a9b0, metalness: 0.9, roughness: 0.3, flop: 0.45 },
  { id: 'den-obsidian', name: 'Đen ánh tím', color: 0x0c0a12, metalness: 0.7, roughness: 0.28, flop: 0.5 },
  { id: 'trang-ngoc-trai', name: 'Trắng ngọc trai', color: 0xe4e2da, metalness: 0.25, roughness: 0.32, flop: 0.78 },
  { id: 'xanh-cobalt', name: 'Xanh cobalt', color: 0x07338f, metalness: 0.82, roughness: 0.3, flop: 0.25 },
  { id: 'vang-nghe', name: 'Vàng nghệ', color: 0xd99000, metalness: 0.6, roughness: 0.34, flop: 0.4 },
];

// GT V8: sơn đặc bóng kiểu xe bìa (ít vảy kim loại)
export const GTV8_PAINTS = [
  { id: 'do-tuoi', name: 'Đỏ tươi', color: 0x980208, metalness: 0.62, roughness: 0.3, flop: 0.42, flake: 0.12 },
  { id: 'trang-su', name: 'Trắng sứ', color: 0xe6e6e2, metalness: 0.05, roughness: 0.35, flop: 0.85, flake: 0.05 },
  { id: 'xam-xi-mang', name: 'Xám xi măng', color: 0x6d7276, metalness: 0.1, roughness: 0.36, flop: 0.8, flake: 0.05 },
  { id: 'xanh-bien', name: 'Xanh biển', color: 0x0a3fa8, metalness: 0.6, roughness: 0.3, flop: 0.35, flake: 0.25 },
  { id: 'vang-chanh', name: 'Vàng chanh', color: 0xe0b400, metalness: 0.15, roughness: 0.34, flop: 0.7, flake: 0.08 },
  { id: 'den-bong', name: 'Đen bóng', color: 0x08080a, metalness: 0.5, roughness: 0.28, flop: 0.6, flake: 0.2 },
];

// mã bề mặt ở alpha của màu đỉnh (khớp prepare_supercar.py): [độ nhám, độ kim loại]
const SURF = [
  [0.22, 0.0], // bóng đen
  [0.72, 0.0], // đen nhám
  [0.45, 0.8], // kim loại tối
  [0.18, 1.0], // kim loại đánh bóng
  [0.26, 1.0], // mâm sáng
  [0.34, 0.85], // mâm xám súng
  [0.88, 0.0], // cao su hông lốp
  [0.42, 0.9], // đĩa phanh
  [0.3, 0.15], // cùm phanh sơn
  [0.5, 0.0], // da
  [0.96, 0.0], // alcantara
  [0.62, 0.0], // nhựa mềm
  [0.9, 0.0], // mặt lốp (có vân)
];

const HASH_GLSL = /* glsl */ `
float scHash(vec3 p) {
  p = fract(p * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yxz + 33.33);
  return fract((p.x + p.y) * p.z);
}`;

const vertexPos = (shader) => {
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\nvarying vec3 vScPos;')
    .replace('#include <begin_vertex>', '#include <begin_vertex>\n\tvScPos = position;');
  shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vScPos;\n${HASH_GLSL}`);
};

// ---------------------------------------------------------------- sơn 2 lớp có vảy kim loại
// roof: đường gấp khúc [[z, y] × 4] (z giảm dần): sơn phía trên đường này là nóc đen bóng
function makePaint(THREE, src, roof) {
  const m = new THREE.MeshPhysicalMaterial({ name: 'SC_Paint', clearcoat: 1.0, clearcoatRoughness: 0.035, aoMap: src?.aoMap || null });
  const U = { uFlop: { value: 0.25 }, uFlake: { value: 0.32 } };
  m.userData.uniforms = U;
  if (roof) U.uRoof = { value: roof.map((q) => new THREE.Vector2(q[0], q[1])) };
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, U);
    vertexPos(shader);
    if (roof) {
      shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
  float scLine = uRoof[0].y;
  for (int i = 0; i < 3; i++) scLine = mix(scLine, uRoof[i + 1].y, clamp((uRoof[i].x - vScPos.z) / (uRoof[i].x - uRoof[i + 1].x), 0.0, 1.0));
  float scRoof = smoothstep(-0.6, 0.6, (vScPos.y - scLine) / max(fwidth(vScPos.y - scLine), 1e-5));
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.006, 0.006, 0.007), scRoof);`)
        .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n  metalnessFactor *= 1.0 - scRoof;')
        .replace('#include <common>', '#include <common>\nuniform vec2 uRoof[4];');
    }
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uFlop;\nuniform float uFlake;')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
  {
    // sẫm dần khi nhìn xiên (sơn kim loại đổi độ sáng theo góc nhìn)
    float scNV = saturate(dot(normal, normalize(vViewPosition)));
    diffuseColor.rgb *= mix(uFlop, 1.0, pow(scNV, 1.5));
    // vảy kim loại ~1,6 mm dưới lớp bóng: tắt dần sau 12 m và khi vảy nhỏ hơn điểm ảnh (khỏi lấp lánh giả)
    vec3 scCell = vScPos * 620.0;
    float scFade = (1.0 - smoothstep(7.0, 12.0, length(vViewPosition))) * (1.0 - smoothstep(0.6, 1.8, length(fwidth(scCell))));
    if (scFade > 0.0) {
      vec3 scId = floor(scCell);
      vec3 scRnd = vec3(scHash(scId), scHash(scId + 17.0), scHash(scId + 41.0)) - 0.5;
      normal = normalize(normal + scRnd * uFlake * scFade);
    }
  }`);
  };
  m.customProgramCacheKey = () => (roof ? 'sc-paint-roof' : 'sc-paint');
  return m;
}

// ---------------------------------------------------------------- sợi carbon dệt chéo 2x2
function carbonTextures(THREE) {
  const N = 64, TOW = 8; // 8 bó sợi mỗi ô ảnh, mỗi bó 8 điểm ảnh
  const col = new Uint8Array(N * N * 4), ani = new Uint8Array(N * N * 4);
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const cx = (x / TOW) | 0, cy = (y / TOW) | 0;
      const warp = ((cx + cy) & 3) < 2;
      const t = ((warp ? x : y) % TOW) / TOW;
      const round = 0.55 + 0.45 * Math.sin(Math.PI * (t * 0.9 + 0.05));
      const v = Math.round((warp ? 62 : 40) * round);
      const i = (y * N + x) * 4;
      col.set([v, v, v + 3, 255], i);
      ani.set(warp ? [128, 255, 255, 255] : [255, 128, 255, 255], i);
    }
  }
  const make = (data, srgb) => {
    const t = new THREE.DataTexture(data, N, N, THREE.RGBAFormat);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(24, 24); // uv tính bằng mét -> mỗi bó sợi ~5 mm
    t.magFilter = THREE.LinearFilter;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true;
    t.anisotropy = 8;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    t.needsUpdate = true;
    return t;
  };
  return { map: make(col, true), anisotropyMap: make(ani, false) };
}

function makeCarbon(THREE, aoMap) {
  const t = carbonTextures(THREE);
  return new THREE.MeshPhysicalMaterial({
    name: 'SC_Carbon', map: t.map, roughness: 0.36, metalness: 0.25, anisotropy: 0.75, anisotropyMap: t.anisotropyMap,
    clearcoat: 1.0, clearcoatRoughness: 0.05, aoMap, side: THREE.DoubleSide,
  });
}

// ---------------------------------------------------------------- vật liệu dùng chung theo mã bề mặt
function makeSurf(THREE, src, { cabin }) {
  const m = new THREE.MeshStandardMaterial({
    name: cabin ? 'SC_Cabin' : 'SC_Surf', vertexColors: true, side: THREE.DoubleSide,
  });
  const U = { uSurf: { value: SURF.map((s) => new THREE.Vector2(s[0], s[1])) } };
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, U);
    vertexPos(shader);
    let fs = shader.fragmentShader
      .replace('#include <common>', `#include <common>
uniform vec2 uSurf[${SURF.length}];`)
      // alpha của màu đỉnh là mã bề mặt, không phải độ trong
      .replace('#include <color_fragment>', `
  diffuseColor.rgb *= ${cabin ? 'max( vColor.rgb, vec3( 0.035, 0.036, 0.039 ) )' : 'vColor.rgb'}; // nhựa/da đen thật vẫn hắt lại ~3–4 % ánh sáng
  int scClass = int(vColor.a * 15.0 + 0.5);
  float scGrain = 1.0 - smoothstep(0.5, 1.6, length(fwidth(vScPos * 700.0)));
  float scNoise = (scHash(floor(vScPos * 700.0)) - 0.5) * scGrain;
  if (scClass == 10) diffuseColor.rgb *= 1.0 + scNoise * 0.3;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = saturate(uSurf[scClass].x + (scClass == 9 ? scNoise * 0.16 : 0.0));')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = uSurf[scClass].y;');
    if (cabin) {
      // như xe Vios: mui và cửa che bớt ánh sáng trời trong khoang lái, nắng thẳng qua kính vẫn đủ
      fs = fs.replace('#include <aomap_fragment>',
        '#include <aomap_fragment>\n\treflectedLight.indirectDiffuse *= 0.95;\n\treflectedLight.indirectSpecular *= 0.45;');
    }
    shader.fragmentShader = fs;
  };
  m.customProgramCacheKey = () => (cabin ? 'sc-surf-cabin' : 'sc-surf');
  return m;
}

// ---------------------------------------------------------------- phần thân không sơn, mâm, phanh: dùng ảnh atlas của mô hình
function makeAtlas(THREE, src, heat, rim = false) {
  const m = new THREE.MeshStandardMaterial({
    name: rim ? 'SC_Rim' : 'SC_Atlas', map: src.map, aoMap: src.aoMap, roughnessMap: src.roughnessMap, metalnessMap: src.metalnessMap, roughness: 1, metalness: 1, envMapIntensity: 1.1,
  });
  if (m.map) m.map.anisotropy = 8;
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uBrakeHeat = heat;
    if (rim) {
      vertexPos(sh);
      sh.fragmentShader = sh.fragmentShader
        // mâm phay đồng xước: chỉ phần đen của mâm, chừa moay-ơ, đĩa phanh và bu-lông
        .replace('#include <map_fragment>', `#include <map_fragment>
  float scR = length(vScPos.yz);
  float scRim = smoothstep(0.05, 0.056, scR) * step(max(diffuseColor.r, max(diffuseColor.g, diffuseColor.b)), 0.02) * smoothstep(0.064, 0.070, length((fract(vMapUv) - vec2(0.8875, 0.6525)) * vec2(2.0, 1.0)));
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.27, 0.172, 0.088), scRim);`)
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n  roughnessFactor = mix(roughnessFactor, 0.30, scRim);')
        .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n  metalnessFactor = mix(metalnessFactor, 1.0, scRim);');
    }
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uBrakeHeat;')
      // ô đĩa phanh trong ảnh: đỏ rực khi nóng
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
  float scDisc = length((fract(vMapUv) - vec2(0.8875, 0.6525)) * vec2(2.0, 1.0));
  totalEmissiveRadiance += vec3(1.0, 0.22, 0.03) * uBrakeHeat * smoothstep(0.066, 0.058, scDisc) * smoothstep(0.02, 0.045, scDisc);`);
  };
  m.customProgramCacheKey = () => (rim ? 'sc-rim' : 'sc-atlas');
  return m;
}

// ---------------------------------------------------------------- biển số (cùng kiểu biển xe Vios, số hư cấu)
function makePlate(THREE) {
  const m = new THREE.MeshStandardMaterial({ name: 'SC_Plate', color: 0xf2f3f1, roughness: 0.38, side: THREE.DoubleSide });
  if (typeof document === 'undefined') return m;
  const cv = document.createElement('canvas');
  cv.width = 512; cv.height = 256; // biển sau 2 hàng, tỉ lệ 2:1 đúng khung biển của mô hình
  const c = cv.getContext('2d');
  c.fillStyle = '#f3f4f2'; c.fillRect(0, 0, 512, 256);
  c.strokeStyle = '#111'; c.lineWidth = 7; c.strokeRect(9, 9, 494, 238);
  c.fillStyle = '#111'; c.textAlign = 'center'; c.textBaseline = 'middle';
  c.font = 'bold 112px "Arial Narrow", "Roboto Condensed", Arial, sans-serif';
  c.fillText('79A', 256, 74, 300);
  c.fillText('000.00', 256, 184, 440);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.flipY = false;
  t.anisotropy = 8;
  m.map = t;
  m.color.set(0xffffff);
  return m;
}

function lamp(THREE, name, color, emissive, intensity, map = null, gain = 5) {
  // có ảnh LED thì từng hạt sáng riêng: ảnh vừa là màu lúc tắt vừa là mặt nạ lúc sáng
  // (nhân gain vì các hạt chỉ chiếm một phần mặt đèn; đỏ quá mạnh thì phép nén sáng ngả sang cam)
  return new THREE.MeshStandardMaterial({
    name, color, emissive: new THREE.Color(emissive).multiplyScalar(map ? gain : 1), emissiveIntensity: intensity, map, emissiveMap: map, roughness: 0.12, metalness: 0.2, side: THREE.DoubleSide,
  });
}

export function setPaint(root, paint) {
  const m = root?.userData?.paint;
  if (!m) return;
  const p = (root.userData.paints || SUPERCAR_PAINTS).find((x) => x.id === paint || x.color === paint);
  m.color.set(p ? p.color : paint);
  m.metalness = p ? p.metalness : 0.75;
  m.roughness = p ? p.roughness : 0.31;
  m.userData.uniforms.uFlop.value = p ? p.flop : 0.35;
  m.userData.uniforms.uFlake.value = p?.flake ?? 0.32;
}

export function buildSupercarVisual(gltfScene, { THREE, paints = SUPERCAR_PAINTS }) {
  gltfScene.updateMatrixWorld(true);
  const node = (name) => {
    const o = gltfScene.getObjectByName(name);
    if (!o) throw new Error(`supercar_gt.glb thiếu nút ${name}`);
    return o;
  };
  const dimsRaw = node('GT_Body').userData.dims;
  const vec = (a) => new THREE.Vector3(a[0], a[1], a[2]);
  const dims = {
    ...dimsRaw,
    lightPos: vec(dimsRaw.lightPos),
    cluster: { ...dimsRaw.cluster, pos: vec(dimsRaw.cluster.pos), normal: vec(dimsRaw.cluster.normal), up: vec(dimsRaw.cluster.up) },
    screen: { ...dimsRaw.screen, pos: vec(dimsRaw.screen.pos), normal: vec(dimsRaw.screen.normal), up: vec(dimsRaw.screen.up) },
  };

  // Gom lưới dưới mỗi nút thành 1 Group có gốc đúng tâm, bất kể trình nén đã chèn thêm nút con nào.
  const root = new THREE.Group();
  root.name = 'SupercarGT';
  const collect = (name) => {
    const src = node(name);
    const g = new THREE.Group();
    g.name = name;
    g.position.setFromMatrixPosition(src.matrixWorld);
    const toLocal = new THREE.Matrix4().makeTranslation(g.position).invert();
    const meshes = [];
    src.traverse((o) => { if (o.isMesh) meshes.push(o); });
    meshes.forEach((o, i) => {
      const geo = o.geometry.clone();
      geo.applyMatrix4(new THREE.Matrix4().multiplyMatrices(toLocal, o.matrixWorld));
      geo.computeBoundingSphere();
      const mesh = new THREE.Mesh(geo, o.material);
      mesh.name = meshes.length > 1 ? `${name}_${i}` : name;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      g.add(mesh);
    });
    return g;
  };

  const heat = { value: 0 };
  const cache = new Map();
  const lights = { head: [], brake: [], rev: [], turnL: [], turnR: [] };
  let paint = null;
  const material = (src, cabin) => {
    const key = src.name + (cabin ? '|cabin' : '');
    let m = cache.get(key);
    if (m) return m;
    switch (src.name) {
      case 'GT_M_Paint': m = paint = makePaint(THREE, src, dimsRaw.roof); break;
      case 'GT_M_Atlas': m = makeAtlas(THREE, src, heat); break;
      case 'GT_M_Rim': m = makeAtlas(THREE, src, heat, true); break;
      case 'GT_M_Tyre': m = new THREE.MeshStandardMaterial({ name: 'SC_Tyre', color: 0x18181a, roughness: 0.86, metalness: 0, normalMap: src.normalMap }); break;
      case 'GT_M_LampGlass':
        m = new THREE.MeshPhysicalMaterial({ name: 'SC_LampGlass', color: 0x0a0c0e, roughness: 0.02, metalness: 0, transparent: true, opacity: 0.08, depthWrite: false, envMapIntensity: 1.8 });
        break;
      case 'GT_M_Ambient': m = new THREE.MeshStandardMaterial({ name: 'SC_Ambient', color: 0x1a0204, emissive: 0xff2a1c, emissiveIntensity: 0.9, roughness: 0.4 }); break;
      case 'GT_M_Carbon': m = makeCarbon(THREE, src.aoMap); break;
      case 'GT_M_Surf': m = makeSurf(THREE, src, { cabin }); break;
      case 'GT_M_Plate': m = makePlate(THREE); break;
      case 'GT_M_Glass':
        m = new THREE.MeshPhysicalMaterial({
          name: 'SC_Glass', color: 0x101a1e, roughness: 0.03, metalness: 0.1, transparent: true, opacity: 0.2,
          depthWrite: false, envMapIntensity: 2.2, side: THREE.DoubleSide, forceSinglePass: true,
        });
        break;
      case 'GT_M_Head': m = lamp(THREE, 'SC_Head', src.map ? 0xffffff : 0xb8c4d0, 0xe6f0ff, 0.8, src.map); lights.head.push(m); break;
      case 'GT_M_Tail': m = lamp(THREE, 'SC_Tail', src.map ? 0xffffff : 0x4a0004, 0xff0803, 0.9, src.map, 1.5); lights.brake.push(m); break;
      case 'GT_M_Rev': m = lamp(THREE, 'SC_Reverse', 0x24272b, 0xffffff, 0.0); lights.rev.push(m); break;
      case 'GT_M_TurnL': m = lamp(THREE, 'SC_TurnL', src.map ? 0xffffff : 0x3a1c02, 0xffb060, 0.0, src.map); lights.turnL.push(m); break;
      case 'GT_M_TurnR': m = lamp(THREE, 'SC_TurnR', src.map ? 0xffffff : 0x3a1c02, 0xffb060, 0.0, src.map); lights.turnR.push(m); break;
      default: // mặt gương
        m = new THREE.MeshStandardMaterial({ name: src.name.replace('GT_M_', 'SC_'), color: 0xdfe5ea, roughness: 0.03, metalness: 1.0, side: THREE.DoubleSide });
    }
    cache.set(key, m);
    return m;
  };

  const skin = (group) => {
    const cabin = /Interior|Steering/.test(group.name);
    for (const mesh of group.children) {
      mesh.material = material(mesh.material, cabin);
      if (/Glass|Lights/.test(group.name)) mesh.castShadow = false;
    }
    return group;
  };
  const add = (name) => {
    const g = skin(collect(name));
    root.add(g);
    return g;
  };

  for (const n of ['GT_Body', 'GT_Glass', 'GT_Interior', 'GT_Lights_Head', 'GT_Lights_TailBrake',
    'GT_Lights_Reverse', 'GT_Lights_TurnL', 'GT_Lights_TurnR']) add(n);
  const mirrorGlass = { L: add('GT_MirrorGlass_L'), R: add('GT_MirrorGlass_R'), C: add('GT_MirrorGlass_C') };
  const wheels = {}, calipers = {};
  for (const t of ['FL', 'FR', 'RL', 'RR']) {
    wheels[t] = add(`GT_Wheel_${t}`);
    calipers[t] = add(`GT_Caliper_${t}`);
  }

  // Vô lăng: trục nghiêng (pivot, +Z hướng về người lái) -> spinner quay rotation.z -> lưới giữ nguyên trục mô hình
  const wheelGroup = skin(collect('GT_SteeringWheel'));
  const pivot = new THREE.Group();
  pivot.name = 'GT_SteeringPivot';
  pivot.position.copy(wheelGroup.position);
  pivot.rotation.set(dimsRaw.steering.tilt, Math.PI, 0);
  const steering = new THREE.Group();
  steering.name = 'GT_SteeringSpinner';
  wheelGroup.position.set(0, 0, 0);
  wheelGroup.quaternion.copy(pivot.quaternion).invert();
  steering.add(wheelGroup);
  pivot.add(steering);
  root.add(pivot);

  root.userData.paint = paint;
  root.userData.setBrakeHeat = (v) => { heat.value = v; }; // 0 = nguội, ~2 = đỏ rực
  root.userData.paints = paints;
  setPaint(root, paints[0].id);

  return { root, wheels, calipers, steering, lights, mirrorGlass, eyeModel: vec(dimsRaw.eye), dims };
}
