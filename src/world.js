import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { Sky } from 'three/addons/objects/Sky.js';
import {
  makeSignTexture,
  addTrimeshCollider,
  addBoxCollider,
  buildSplineRoad,
  populateInstancedPines,
  buildDaLatCity,
  buildHaNoiCity,
} from './world_cities.js';
import { createPBRTextures, createWaterShaderMaterial } from './textures.js';

const STUD = 0.28; // 1 Roblox stud = 0.28 meters

// [SỬA chân thật] Nửa cạnh vùng đổ bóng mặt trời (m) và độ lệch tâm vùng bóng về phía trước camera (m)
const SHADOW_HALF = 42;
const SHADOW_AHEAD = 16;

// [SỬA chân thật] Bầu trời Preetham (Sky.js) cho ra độ sáng rất lớn (mẫu của three dùng phơi sáng 0,5). Thêm hệ số
// uSkyGain để hạ độ sáng trời nhìn thấy VÀ trời dùng để nướng phản chiếu, giữ hai thứ khớp nhau.
function addSkyGain(sky) {
  const m = sky.material;
  m.uniforms.uSkyGain = { value: 1 };
  m.fragmentShader = m.fragmentShader
    .replace('uniform vec3 up;', 'uniform vec3 up;\nuniform float uSkyGain;')
    .replace('gl_FragColor = vec4( retColor, 1.0 );', 'gl_FragColor = vec4( retColor * uSkyGain, 1.0 );');
  m.needsUpdate = true;
}

// [SỬA chân thật] Thông số ánh sáng theo giờ. skyGain: độ sáng trời; hemi/fill: ánh sáng nền phụ; exposure: phơi sáng;
// fog: mật độ sương FogExp2; groundRad: độ sáng mặt đất trong ảnh phản chiếu (thay nửa dưới trời Preetham vốn sáng như trời).
const TIME_PRESETS = {
  dawn: { elev: 12, azim: 82, sun: 3.1, sunCol: 0xffdcaa, ambSky: 0xdbeafe, ambGround: 0x6b6258, fogCol: 0xd3dbe2,
    skyGain: 0.28, hemi: 0.38, fill: 0.04, exposure: 1.12, fog: 0.00032, groundRad: [0.1, 0.09, 0.075] },
  noon: { elev: 68, azim: 105, sun: 4.2, sunCol: 0xfffbeb, ambSky: 0xe0f2fe, ambGround: 0x7a7468, fogCol: 0xb9cfe3,
    skyGain: 0.14, hemi: 0.36, fill: 0.03, exposure: 0.95, fog: 0.00024, groundRad: [0.32, 0.31, 0.28] },
  sunset: { elev: 6, azim: 265, sun: 2.8, sunCol: 0xff9e5e, ambSky: 0xfed7aa, ambGround: 0x6b5a4c, fogCol: 0xdcae92,
    skyGain: 0.32, hemi: 0.42, fill: 0.04, exposure: 1.4, fog: 0.00032, groundRad: [0.1, 0.075, 0.055] },
  night: { elev: -12, azim: 260, sun: 0.18, sunCol: 0x7da7e0, ambSky: 0x1e293b, ambGround: 0x1a1c22, fogCol: 0x0b1324,
    skyGain: 1.0, hemi: 0.3, fill: 0.05, exposure: 1.05, fog: 0.00075, groundRad: [0.004, 0.0045, 0.006],
    moonElev: 40, moonAzim: 215 },
};

// [SỬA] Đồi núi tự nhiên thay cho hình nón trơn. Mọi điểm đều nằm TRONG hình nón cũ cùng bán kính/chiều cao
// (chỉ hạ thấp hoặc thu vào), nên không bao giờ nhô lên che đường đèo như lỗi đã sửa trước.
function makeHillGeometry(radius, height, seed = 0) {
  const geo = new THREE.ConeGeometry(radius, height, 56, 14, true);
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const low = new THREE.Color(0x2b4f27);
  const mid = new THREE.Color(0x3c6131);
  const high = new THREE.Color(0x5b6447);
  const c = new THREE.Color();
  const half = height / 2;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const t = (y + half) / height; // 0 chân đồi, 1 đỉnh nón cũ
    const a = Math.atan2(z, x);
    const n1 = 0.5 + 0.5 * Math.sin(a * 3 + seed) * Math.cos(a * 5 - seed * 1.7 + t * 4);
    const n2 = 0.5 + 0.5 * Math.sin(a * 11 + t * 9 + seed * 2.3);
    const noise = 0.65 * n1 + 0.35 * n2; // 0..1
    let ny = y;
    let k = 1;
    if (t > 0.001) {
      const s = 1 - t; // bán kính tương đối trên nón cũ
      const tNew = Math.pow(1 - s, 1.45) * (1 - 0.14 * noise);
      ny = -half + tNew * height;
      k = 1 - 0.06 * n2 * Math.min(1, t * 4);
    }
    pos.setXYZ(i, x * k, ny, z * k);
    const h = (ny + half) / height;
    c.copy(low).lerp(mid, Math.min(1, h * 1.6)).lerp(high, Math.max(0, h - 0.55) * 1.4 * (0.6 + 0.4 * n1));
    c.multiplyScalar(0.9 + 0.2 * n2);
    colors[i * 3] = c.r; colors[i * 3 + 1] = c.g; colors[i * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  return geo;
}

export class OpenWorldMap {
  constructor(RAPIER, world, scene, renderer) {
    this.RAPIER = RAPIER;
    this.world = world;
    this.scene = scene;
    this.renderer = renderer;
    this.pmrem = renderer ? new THREE.PMREMGenerator(renderer) : null;
    this.envRT = null;
    this.loader = new GLTFLoader();
    this.texLoader = new THREE.TextureLoader();
    this.pbr = createPBRTextures();
    this.waterMaterials = [];

    this.vistaGroup = null;
    this.oceanMat = null;
    this.towerFloodlights = [];

    // Sky & Sun Lighting
    this.sky = new Sky();
    this.sky.scale.setScalar(18000);
    addSkyGain(this.sky);
    this.scene.add(this.sky);

    // [SỬA chân thật] Trước đây 3 nguồn "ánh sáng nền" cộng dồn (bầu trời phản chiếu PMREM không giảm + đèn bán cầu 0,92
    // + đèn đều 0,18) mạnh gấp ~3 lần nắng trực tiếp → mặt khuất nắng cũng sáng như mặt có nắng, trời trắng, xe mất khối.
    // Giờ bầu trời được hạ độ sáng (uSkyGain) cho cả trời nhìn thấy lẫn phản chiếu, đèn bán cầu/đèn đều chỉ còn phụ.
    this.ambient = new THREE.HemisphereLight(0xe0f2fe, 0x6b7280, 0.3);
    this.scene.add(this.ambient);
    this.fillLight = new THREE.AmbientLight(0xffffff, 0.04);
    this.scene.add(this.fillLight);

    // [SỬA chân thật] Bóng đổ: vùng ±42 m (trước ±95 m) với bản đồ 2048² → ~4 cm/điểm ảnh (trước ~19 cm), bóng xe sắc nét.
    // Vùng bóng bám theo xe, lệch về phía camera nhìn, và nhảy theo đúng bước điểm ảnh để bóng không lấp lánh khi xe chạy.
    this.sun = new THREE.DirectionalLight(0xfff1d6, 2.8);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.camera.near = 1;
    this.sun.shadow.camera.far = 300;
    const d = SHADOW_HALF;
    this.sun.shadow.camera.left = -d;
    this.sun.shadow.camera.right = d;
    this.sun.shadow.camera.top = d;
    this.sun.shadow.camera.bottom = -d;
    this.sun.shadow.bias = -0.00006; // ≈1,8 cm theo chiều sâu (trước -0,0004 ≈ 14 cm làm bóng "hở" khỏi gầm xe)
    this.sun.shadow.normalBias = 0.03; // đẩy điểm tra bóng theo pháp tuyến để không vằn sọc trên mặt cong/nghiêng
    this.scene.add(this.sun);
    this.scene.add(this.sun.target);
    this._shadowCenter = new THREE.Vector3();
    this._shadowAxX = new THREE.Vector3();
    this._shadowAxY = new THREE.Vector3();
    this._camFwd = new THREE.Vector3();

    this.sunDir = new THREE.Vector3(0.85, 0.25, 0.3);
    // Hướng chiếu thật của DirectionalLight (ban ngày = mặt trời; ban đêm = trăng trên cao, mặt trời dưới chân trời)
    this.lightDir = new THREE.Vector3(0.85, 0.25, 0.3);
    this.setTimePreset('dawn');
  }

  setTimePreset(mode) {
    const u = this.sky.material.uniforms;
    u['turbidity'].value = 6.5;
    u['rayleigh'].value = mode === 'sunset' ? 3.4 : 2.1;
    u['mieCoefficient'].value = 0.005;
    u['mieDirectionalG'].value = 0.82;

    const P = TIME_PRESETS[mode] || TIME_PRESETS.dawn;
    const isNight = mode === 'night';
    const ambSky = P.ambSky;

    this.sunDir.setFromSphericalCoords(1, THREE.MathUtils.degToRad(90 - P.elev), THREE.MathUtils.degToRad(P.azim));
    u['sunPosition'].value.copy(this.sunDir);
    u.uSkyGain.value = P.skyGain;
    // [SỬA chân thật] Ban đêm mặt trời ở dưới chân trời: trước đây đèn vẫn chiếu từ DƯỚI đất lên (mặt đường không nhận
    // ánh sáng, gầm xe lại sáng). Giờ ánh trăng yếu chiếu từ trên cao xuống.
    if (P.moonElev !== undefined) {
      this.lightDir.setFromSphericalCoords(1, THREE.MathUtils.degToRad(90 - P.moonElev), THREE.MathUtils.degToRad(P.moonAzim));
    } else {
      this.lightDir.copy(this.sunDir);
    }

    this.sun.color.setHex(P.sunCol);
    this.sun.intensity = P.sun;
    this.ambient.color.setHex(ambSky);
    this.ambient.groundColor.setHex(P.ambGround);
    this.ambient.intensity = P.hemi;
    this.fillLight.intensity = P.fill;
    this.scene.fog = new THREE.FogExp2(P.fogCol, P.fog);
    // [SỬA chân thật] Phơi sáng theo giờ (trước cố định 1,05 ở main.js làm trưa cháy trắng)
    if (this.renderer) this.renderer.toneMappingExposure = P.exposure;

    this.towerFloodlights.forEach((l) => {
      l.intensity = isNight ? 38 : 0;
    });

    // Bake live PMREM Sky Environment Map so Vios clearcoat, Tháp Trầm Hương & glass towers reflect the real sky!
    if (this.pmrem) {
      const envScene = new THREE.Scene();
      const envSky = new Sky();
      addSkyGain(envSky);
      envSky.scale.setScalar(100);
      envSky.material.uniforms['turbidity'].value = u['turbidity'].value;
      envSky.material.uniforms['rayleigh'].value = u['rayleigh'].value;
      envSky.material.uniforms['mieCoefficient'].value = u['mieCoefficient'].value;
      envSky.material.uniforms['mieDirectionalG'].value = u['mieDirectionalG'].value;
      envSky.material.uniforms['sunPosition'].value.copy(this.sunDir);
      envSky.material.uniforms.uSkyGain.value = P.skyGain;
      envScene.add(envSky);
      // [SỬA chân thật] Nửa dưới ảnh phản chiếu là mặt đất (tối hơn trời nhiều), không phải trời Preetham lộn ngược
      // → thân xe phía dưới, gầm, mặt hướng xuống không còn sáng như mặt hướng lên trời.
      const envGround = new THREE.Mesh(
        new THREE.CircleGeometry(95, 48),
        new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(P.groundRad[0], P.groundRad[1], P.groundRad[2]) })
      );
      envGround.rotation.x = -Math.PI / 2;
      envGround.position.y = -0.6;
      envScene.add(envGround);
      if (this.envRT) this.envRT.dispose();
      this.envRT = this.pmrem.fromScene(envScene, 0.04);
      envSky.geometry.dispose(); // bầu trời tạm chỉ để nướng phản chiếu: dùng xong phải bỏ, không thì mỗi lần đổi giờ rò 1 geometry
      envSky.material.dispose();
      envGround.geometry.dispose();
      envGround.material.dispose();
      this.scene.environment = this.envRT.texture;
    }

    this.waterMaterials.forEach((wm) => {
      wm.uniforms.uSunDir.value.copy(this.sunDir);
      wm.uniforms.uSkyTint.value.setHex(isNight ? 0x1e293b : ambSky);
    });

    return isNight;
  }

  loadGLB(url) {
    return new Promise((resolve, reject) => {
      this.loader.load(url, resolve, undefined, reject);
    });
  }

  async buildAll(onProgress = () => {}) {
    onProgress(15, 'Đang nạp mặt nhựa PBR & đường Trần Phú – Nha Trang...');

    // Shared PBR Asphalt Material from real Nha Trang textures
    const colTex = this.texLoader.load('./assets/textures/TP_Asphalt_Color.png');
    const norTex = this.texLoader.load('./assets/textures/TP_Asphalt_Normal.png');
    const rghTex = this.texLoader.load('./assets/textures/TP_Asphalt_Rough.png');
    for (const t of [colTex, norTex, rghTex]) {
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.repeat.set(1, 1);
    }
    colTex.colorSpace = THREE.SRGBColorSpace;

    const asphaltMat = new THREE.MeshStandardMaterial({
      map: colTex,
      normalMap: norTex,
      roughnessMap: rghTex,
      roughness: 0.88,
    });
    // [SỬA chân thật] Ảnh màu nhựa chỉ phản xạ ~4,5 %, nhân thêm màu xám 0x9ca3af còn ~1,6 % (đen như than) — trước đây
    // bị ánh sáng nền quá mạnh che đi. Nhân 1,5 lần → ~6,7 %, như nhựa đường đã dùng vài năm.
    asphaltMat.color.setRGB(1.5, 1.5, 1.5);

    await this.buildNhaTrangZone(asphaltMat, onProgress);

    onProgress(62, 'Đang dựng Đèo Khánh Lê QL.27C (cua tay áo & rừng thông)...');
    this.buildKhanhLeMountainPass(asphaltMat);

    onProgress(76, 'Đang dựng TP. Đà Lạt (Hồ Xuân Hương cong, Lâm Viên, Chợ & Nhà thờ Con Gà)...');
    buildDaLatCity(this.RAPIER, this.world, this.scene, asphaltMat, this.pbr, this.waterMaterials, this.sunDir);

    onProgress(88, 'Đang dựng Cầu Trần Phú, QL.1A & Thủ đô Hà Nội (Hồ Gươm, Phố Cổ, Ba Đình)...');
    this.buildNorthRouteAndBridge(asphaltMat);
    buildHaNoiCity(this.RAPIER, this.world, this.scene, asphaltMat, this.pbr, this.waterMaterials, this.sunDir);

    // [SỬA] Biển hiệu, vạch kẻ, dây cáp... dùng vật liệu "không nhận ánh sáng" nên tự sáng cả ban đêm
    // và không có bóng râm → đổi hết sang vật liệu có ánh sáng như vật thật.
    this.relightFlatMaterials();

    onProgress(96, 'Hoàn tất nạp bản đồ liên tỉnh Việt Nam!');
  }

  relightFlatMaterials() {
    const cache = new Map();
    let count = 0;
    this.scene.traverse((o) => {
      if (!o.isMesh) return;
      const swap = (m) => {
        if (!m || !m.isMeshBasicMaterial) return m;
        if (cache.has(m)) return cache.get(m);
        const isSign = !!m.map;
        const n = new THREE.MeshStandardMaterial({
          color: m.color.clone(),
          map: m.map || null,
          side: m.side,
          transparent: m.transparent,
          opacity: m.opacity,
          roughness: isSign ? 0.55 : 0.68,
          metalness: 0,
          polygonOffset: m.polygonOffset || !isSign,
          polygonOffsetFactor: m.polygonOffset ? m.polygonOffsetFactor : -1,
        });
        n.name = m.name;
        cache.set(m, n);
        count++;
        return n;
      };
      o.material = Array.isArray(o.material) ? o.material.map(swap) : swap(o.material);
    });
    if (count) console.log(`[Bản đồ] Đã đổi ${count} vật liệu phẳng sang vật liệu nhận ánh sáng`);
  }

  async buildNhaTrangZone(asphaltMat, onProgress) {
    const ntGroup = new THREE.Group();
    ntGroup.name = 'Zone_NhaTrang';
    this.scene.add(ntGroup);

    // Solid coastal ground & Plaza 2/4 base (prevents any wheel drop-offs anywhere in Nha Trang)
    const plazaTex = this.texLoader.load('./assets/textures/Plaza24_Color.png');
    plazaTex.wrapS = plazaTex.wrapT = THREE.RepeatWrapping;
    plazaTex.repeat.set(35, 65);
    plazaTex.colorSpace = THREE.SRGBColorSpace;

    const ntBase = new THREE.Mesh(
      new THREE.PlaneGeometry(420, 520),
      new THREE.MeshStandardMaterial({ color: 0x7c858e, roughness: 0.9 })
    );
    ntBase.rotation.x = -Math.PI / 2;
    ntBase.position.set(-85, -0.01, 15);
    ntBase.receiveShadow = true;
    ntGroup.add(ntBase);
    addBoxCollider(this.RAPIER, this.world, -85, -0.51, 15, 420, 1.0, 520);

    // Quảng trường 2/4 & Coastal Promenade stone paving around Tháp Trầm Hương
    const plazaDeck = new THREE.Mesh(
      new THREE.BoxGeometry(54, 0.14, 340),
      new THREE.MeshStandardMaterial({ map: plazaTex, roughness: 0.78, color: 0xdedad2 })
    );
    plazaDeck.position.set(-6, 0.02, 15);
    plazaDeck.receiveShadow = true;
    ntGroup.add(plazaDeck);
    addBoxCollider(this.RAPIER, this.world, -6, 0.02, 15, 54, 0.14, 340);

    // Stone Seawall + Golden Nha Trang Sand Beach + Animated Biển Đông Ocean Shader!
    const seawall = new THREE.Mesh(
      new THREE.BoxGeometry(1.4, 1.2, 390),
      new THREE.MeshStandardMaterial({ color: 0xd6d3cd, roughness: 0.75 })
    );
    seawall.position.set(21.2, 0.45, -10);
    ntGroup.add(seawall);
    addBoxCollider(this.RAPIER, this.world, 21.2, 0.45, -10, 1.4, 1.2, 390);

    const sand = new THREE.Mesh(
      new THREE.PlaneGeometry(58, 480),
      new THREE.MeshStandardMaterial({ map: this.pbr.sandColor, color: 0xfff5e4, roughness: 0.9 })
    );
    sand.rotation.x = -Math.PI / 2;
    sand.rotation.y = 0;
    sand.position.set(48, -0.35, -10);
    sand.rotation.z = -0.035; // Gentle slope into the sea
    sand.receiveShadow = true;
    ntGroup.add(sand);

    this.oceanMat = createWaterShaderMaterial({
      shallow: 0x1491a6,
      deep: 0x073b66,
      skyTint: 0xbae6fd,
      shoreX: 66.0,
      waveAmp: 0.16,
      sunDir: this.sunDir,
    });
    this.waterMaterials.push(this.oceanMat);
    const ocean = new THREE.Mesh(new THREE.PlaneGeometry(1800, 1600, 28, 28), this.oceanMat);
    ocean.rotation.x = -Math.PI / 2;
    ocean.position.set(965, -0.75, -20);
    ntGroup.add(ocean);

    // 1. Load tp_road.glb (Trần Phú & Lê Thánh Tôn Road Network)
    const roadGltf = await this.loadGLB('./assets/models/tp_road.glb');
    const roadRoot = roadGltf.scene;
    roadRoot.scale.setScalar(STUD);
    roadRoot.updateMatrixWorld(true);
    roadRoot.traverse((o) => {
      if (!o.isMesh) return;
      if (!o.geometry.attributes.normal) o.geometry.computeVertexNormals();
      o.receiveShadow = true;
      if (o.name.includes('Asphalt')) {
        // [SỬA chân thật] nhựa đường trước quá đen (0x262a32 ≈ 2 % phản xạ) nên ban đêm không thấy vệt đèn pha;
        // nhựa cũ thật phản xạ ~8-12 %. Nhám 0,8: có chút loáng khi nhìn xiên nhưng không thành gương.
        o.material = new THREE.MeshStandardMaterial({ color: 0x4a4d52, roughness: 0.8 });
        addTrimeshCollider(this.RAPIER, this.world, o.geometry, o.matrixWorld);
      } else if (o.name.includes('Marking')) {
        // [SỬA] Vạch sơn trước đây không nhận ánh sáng nên ban đêm vẫn trắng sáng rực → dùng vật liệu có ánh sáng
        o.material = new THREE.MeshStandardMaterial({ color: 0xe9ecef, roughness: 0.62, polygonOffset: true, polygonOffsetFactor: -2 });
        o.position.y += 0.04;
      } else if (o.name.includes('MedianGrass')) {
        o.material = new THREE.MeshStandardMaterial({ color: 0x3b7a38, roughness: 0.9 });
      } else if (o.name.includes('Sidewalk') || o.name.includes('Curb')) {
        o.material = new THREE.MeshStandardMaterial({ color: 0xb0b6bf, roughness: 0.82 });
        addTrimeshCollider(this.RAPIER, this.world, o.geometry, o.matrixWorld);
      }
    });
    ntGroup.add(roadRoot);

    // 2. Load Tháp Trầm Hương (tram_huong.glb) + Stepped Granite Podium & Scenic Arches!
    onProgress(32, 'Đang dựng Tháp Trầm Hương & Quảng trường 2/4...');
    const thGltf = await this.loadGLB('./assets/models/tram_huong.glb');
    const thRoot = thGltf.scene;
    thRoot.scale.setScalar(STUD);
    thRoot.position.set(-1.0, 0.0, 0.56);
    thRoot.traverse((o) => {
      if (!o.isMesh) return;
      if (o.name.includes('_M0') || o.name.includes('_MX') || o.name.includes('_MZ')) {
        o.visible = false;
        return;
      }
      o.geometry.computeVertexNormals();
      if (o.geometry.attributes.color) o.geometry.deleteAttribute('color');
      o.castShadow = true;
      o.receiveShadow = true;
      if (o.name === 'TT_GlassCore' || o.name === 'TT_BudWindows') {
        o.material = new THREE.MeshPhysicalMaterial({
          color: 0x0c598a,
          metalness: 0.15,
          roughness: 0.08,
          reflectivity: 0.95,
          transparent: true,
          opacity: 0.78,
          side: THREE.DoubleSide,
        });
      } else if (o.name.includes('Petal') || o.name.includes('BudFrames')) {
        o.material = new THREE.MeshStandardMaterial({
          color: 0xf1ece2, // [SỬA chân thật] sơn trắng thật phản xạ ~85 % (trước 0xfbf7ee ≈ 95 %, gần như trắng tuyệt đối)
          roughness: 0.58,
          metalness: 0.02,
          side: THREE.DoubleSide,
          // [SỬA chân thật] cánh tháp mỏng 2 mặt: đổ bóng cả 2 mặt gây vằn vòng tròn (shadow acne) trên cánh → chỉ mặt trước
          shadowSide: THREE.FrontSide,
        });
      } else if (o.name.includes('Wave')) {
        o.material = new THREE.MeshStandardMaterial({
          color: 0xf6ebd4,
          roughness: 0.62,
        });
      } else if (o.name === 'TT_Swallows') {
        o.material = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.45 });
      }
    });
    ntGroup.add(thRoot);

    // Octagonal Stepped Rose-Granite Podium under Tháp Trầm Hương
    const podiumMat = new THREE.MeshStandardMaterial({ color: 0xdac7a9, roughness: 0.68 });
    for (let s = 0; s < 5; s++) {
      const r = 13.8 - s * 0.85;
      const step = new THREE.Mesh(new THREE.CylinderGeometry(r, r + 0.35, 0.24, 8), podiumMat);
      step.position.set(-1.0, 0.12 + s * 0.23, 0.56);
      step.receiveShadow = true;
      ntGroup.add(step);
    }
    addBoxCollider(this.RAPIER, this.world, -1.0, 5.0, 0.56, 17, 10, 17);

    // West Sign "THÁP TRẦM HƯƠNG" facing Trần Phú road (-X) + Night architectural floodlights
    const westSign = new THREE.Mesh(
      new THREE.BoxGeometry(0.35, 1.3, 10.5),
      new THREE.MeshStandardMaterial({
        map: makeSignTexture(['THÁP TRẦM HƯƠNG'], {
          bg: '#1e3a5f',
          color: '#fef08a',
          borderColor: '#facc15',
        }),
      })
    );
    westSign.position.set(-16.5, 0.85, 0.56);
    ntGroup.add(westSign);

    // White Sculptural Coastal Arches flanking plaza
    const archMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.45 });
    for (const az of [-14, 15, 28, 34]) {
      for (let k = 0; k < 4; k++) {
        const arch = new THREE.Mesh(
          new THREE.TorusGeometry(2.3 - k * 0.22, 0.16, 10, 22, Math.PI),
          archMat
        );
        arch.position.set(-17.5 + k * 0.85, 0.08, az);
        arch.rotation.y = Math.PI / 2;
        arch.castShadow = true;
        ntGroup.add(arch);
      }
    }

    // 4 Warm Night Architectural Floodlights aimed up at Tháp Trầm Hương
    for (let a = 0; a < 4; a++) {
      const ang = (a / 4) * Math.PI * 2 + Math.PI / 4;
      const spot = new THREE.PointLight(0xffd699, 0, 48, 1.4);
      spot.position.set(-1.0 + Math.cos(ang) * 11, 2.5, 0.56 + Math.sin(ang) * 11);
      ntGroup.add(spot);
      this.towerFloodlights.push(spot);
    }

    // 3. Load Nha Trang Hotel Skyline (nt_city.glb) — shifting B24/B31/B25 clear of Lê Thánh Tôn!
    onProgress(45, 'Đang nạp dãy cao ốc biển Nha Trang & Hòn Tre...');
    const cityGltf = await this.loadGLB('./assets/models/nt_city.glb');
    const cityRoot = cityGltf.scene;
    cityRoot.scale.setScalar(STUD);
    const wallMat = new THREE.MeshStandardMaterial({ color: 0xf1ece1, roughness: 0.65 });
    const glassMat = new THREE.MeshStandardMaterial({
      color: 0x3b82a6,
      metalness: 0.35,
      roughness: 0.22,
    });
    cityRoot.traverse((o) => {
      if (!o.isMesh) return;
      o.geometry.computeVertexNormals();
      if (o.geometry.attributes.color) o.geometry.deleteAttribute('color');
      o.castShadow = true;
      o.receiveShadow = true;
      o.material = o.name.includes('Glass') ? glassMat : wallMat;
      // Shift B24, B31, B25, B05 clear of Lê Thánh Tôn turn just like v70!
      if (o.name.startsWith('B24_') || o.name.startsWith('B05_')) {
        o.position.z += 38; // Studs in local scaled group (+10.6m North clear of LTT!)
      } else if (o.name.startsWith('B31_')) {
        o.position.z += 24;
      } else if (o.name.startsWith('B25_')) {
        o.position.z -= 28;
      }
    });
    ntGroup.add(cityRoot);

    // 4. Load Hòn Tre & Coastal Mountains Vista (nt_vista.glb) — Scoped to Nha Trang!
    const vistaGltf = await this.loadGLB('./assets/models/nt_vista.glb');
    this.vistaGroup = vistaGltf.scene;
    this.vistaGroup.scale.setScalar(STUD * 3.5);
    const vistaMat = new THREE.MeshStandardMaterial({ color: 0x3b6354, roughness: 0.94 });
    this.vistaGroup.traverse((o) => {
      if (o.isMesh) {
        o.geometry.computeVertexNormals();
        if (o.geometry.attributes.color) o.geometry.deleteAttribute('color');
        o.material = vistaMat;
      }
    });
    ntGroup.add(this.vistaGroup);

    // 5. Overhead Trần Phú Highway Gantry at Z = -33m (Pillars cleanly on sidewalks, proud signs!)
    const gZ = -33.0;
    const gCenterX = -49.1;
    const steelMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.65, roughness: 0.35 });
    for (const dx of [-12.2, 12.2]) {
      const pil = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.26, 6.2, 10), steelMat);
      pil.position.set(gCenterX + dx, 3.1, gZ);
      pil.castShadow = true;
      ntGroup.add(pil);
    }
    const beam = new THREE.Mesh(new THREE.BoxGeometry(25.2, 0.35, 0.35), steelMat);
    beam.position.set(gCenterX, 6.0, gZ);
    ntGroup.add(beam);

    const signLeft = new THREE.Mesh(
      new THREE.PlaneGeometry(5.2, 1.65),
      new THREE.MeshBasicMaterial({
        map: makeSignTexture(['← RẼ TRÁI (25m)', 'ĐÈO KHÁNH LÊ • TP. ĐÀ LẠT'], { bg: '#0b4f9c' }),
      })
    );
    signLeft.position.set(gCenterX + 3.6, 5.95, gZ + 0.32);

    const signRight = new THREE.Mesh(
      new THREE.PlaneGeometry(5.2, 1.65),
      new THREE.MeshBasicMaterial({
        map: makeSignTexture(['↑ ĐI THẲNG', 'CẦU TRẦN PHÚ • THỦ ĐÔ HÀ NỘI'], { bg: '#0b4f9c' }),
      })
    );
    signRight.position.set(gCenterX + 9.2, 5.95, gZ + 0.32);
    ntGroup.add(signLeft, signRight);

    // Instanced Real Arched Coconut Palms (8 drooping palm fronds per palm!) along Nha Trang Beach Promenade
    const palmTrunkGeo = new THREE.CylinderGeometry(0.11, 0.23, 7.2, 8);
    palmTrunkGeo.translate(0, 3.6, 0);
    const frondGeo = new THREE.BoxGeometry(0.62, 0.08, 3.1);
    frondGeo.translate(0, 0, 1.45);
    const count = 34;
    const pTrunks = new THREE.InstancedMesh(
      palmTrunkGeo,
      new THREE.MeshStandardMaterial({ color: 0x7a593f, roughness: 0.9 }),
      count
    );
    const frondsPerPalm = 8;
    const pFronds = new THREE.InstancedMesh(
      frondGeo,
      new THREE.MeshStandardMaterial({ color: 0x2f7d32, roughness: 0.72 }),
      count * frondsPerPalm
    );
    pTrunks.castShadow = true;
    pFronds.castShadow = true;
    const dummy = new THREE.Object3D();
    const frondDummy = new THREE.Object3D();
    let fIdx = 0;
    for (let i = 0; i < count; i++) {
      const sideX = i % 2 === 0 ? 18.5 : -22.5;
      const pz = -135 + i * 8.5;
      const leanZ = (i % 2 === 0 ? -1 : 1) * 0.08;
      dummy.position.set(sideX, 0.05, pz);
      dummy.rotation.set(0.05, i * 0.9, leanZ);
      dummy.updateMatrix();
      pTrunks.setMatrixAt(i, dummy.matrix);

      // Crown top world pos
      const top = new THREE.Vector3(0, 7.1, 0).applyMatrix4(dummy.matrix);
      for (let f = 0; f < frondsPerPalm; f++) {
        const yaw = (f / frondsPerPalm) * Math.PI * 2 + i * 0.5;
        frondDummy.position.copy(top);
        frondDummy.rotation.set(0.42 + (f % 2) * 0.16, yaw, 0, 'YXZ');
        frondDummy.scale.set(1, 1, 0.88 + (f % 3) * 0.12);
        frondDummy.updateMatrix();
        pFronds.setMatrixAt(fIdx++, frondDummy.matrix);
      }
    }
    ntGroup.add(pTrunks, pFronds);
  }

  // Zone 2: REAL Winding Đèo Khánh Lê QL.27C with 3 Sweeping Hairpin Bends + Continuous Mountain Skirt!
  buildKhanhLeMountainPass(asphaltMat) {
    const passGroup = new THREE.Group();
    passGroup.name = 'Route_DaLat_Pass';
    this.scene.add(passGroup);

    // Starts right at West end of Lê Thánh Tôn (-160.4, 0.04, -121.0) and climbs via 3 scenic switchbacks to Đà Lạt East Gate (-794, 46.04, -170)
    const passPts = [
      [-156.0, 0.04, -118.0],
      [-182.0, 0.5,  -135.0],
      [-235.0, 3.8,  -168.0],
      // Hairpin 1 (South bend, elevation +10.5m)
      [-295.0, 8.2,  -185.0],
      [-335.0, 12.0, -135.0],
      // [SỬA] Điểm cũ [-318, 15.8, -82] làm khúc cua gắt bán kính chỉ ~8 m (đường rộng 12,5 m nên mép trong bị gập).
      // Tách thành 2 điểm để khúc cua tròn hơn (bán kính nhỏ nhất ~19 m, dốc tối đa ~10%).
      [-335.0, 14.6, -105.0],
      [-340.0, 16.8, -80.0],
      [-365.0, 19.5, -66.0],
      // Hairpin 2 (North climb, elevation +27m)
      [-445.0, 24.5, -118.0],
      [-495.0, 29.0, -212.0],
      [-555.0, 33.2, -230.0],
      // Hairpin 3 (Final ridge sweep up to Lâm Viên Plateau +46.0m)
      [-615.0, 37.5, -165.0],
      [-675.0, 41.8, -118.0],
      [-738.0, 44.8, -158.0],
      [-794.0, 46.04, -170.0],
      [-812.0, 46.04, -170.0], // Seamless overlap into Đà Lạt Ring Road!
    ];

    const built = buildSplineRoad(this.RAPIER, this.world, passGroup, passPts, {
      width: 12.5,
      stepM: 3.2,
      asphaltMat,
      rockTex: this.pbr.rockColor,
      mountainSkirt: true,
      cliffSide: 1,       // Rugged striated rock cliff on uphill side
      guardrailSide: -1,  // Steel W-beam guardrail on valley side!
      guardrailColliderMinY: 3.0, // [SỬA] lan can chắn xe từ lúc đường bắt đầu lên cao
    });

    // Underlying green mountain range backdrop under the pass so there is zero void beneath switchbacks!
    const massifSpecs = [
      [-340, 12, -130, 220, 42, 220],
      [-520, 24, -165, 250, 62, 250],
      [-700, 36, -150, 240, 78, 240],
    ];
    massifSpecs.forEach(([mx, my, mz, sx, sy, sz]) => {
      // [SỬA] Trước đây là hình nón trơn (nhìn như cái phễu úp) → đồi có sườn lõm, gồ ghề, màu loang
      const m = new THREE.Mesh(
        makeHillGeometry(sx * 0.72, sy, mx * 0.013 + mz * 0.007),
        new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.96 })
      );
      m.receiveShadow = true;
      // [SỬA] Trước đây đỉnh các khối núi nhô lên CAO HƠN mặt đường đèo (che lấp cả đoạn đường).
      // Hạ mỗi khối núi xuống sao cho mặt núi luôn thấp hơn mặt đường ít nhất 3 m.
      const r = sx * 0.72;
      let apexY = my - 8 + sy / 2;
      for (const s of built.samples) {
        const d = Math.hypot(s.pt.x - mx, s.pt.z - mz);
        if (d >= r) continue;
        apexY = Math.min(apexY, s.pt.y - 3 + sy * (d / r));
      }
      m.position.set(mx, apexY - sy / 2, mz);
      passGroup.add(m);
    });

    // Convex Curve Mirrors & Altitude Milepost Signs + Dense Instanced Pine Forest along the pass!
    const passPines = [];
    built.samples.forEach((s, idx) => {
      if (idx > 6 && idx < built.samples.length - 4 && idx % 3 === 0) {
        const side = idx % 2 === 0 ? 1 : -1;
        const off = 11.5 + (idx % 5) * 3.2;
        const p = s.pt.clone().addScaledVector(s.right, side * off);
        passPines.push({ x: p.x, y: Math.max(0, p.y - (side === -1 ? 2.4 : -0.8)), z: p.z, scale: 0.9 + (idx % 4) * 0.18 });
      }
    });
    populateInstancedPines(passGroup, passPines);

    // 3 Convex Safety Mirrors & Distance Signs at Hairpin Apexes
    const mirrorIndices = [
      Math.floor(built.samples.length * 0.24),
      Math.floor(built.samples.length * 0.54),
      Math.floor(built.samples.length * 0.78),
    ];
    mirrorIndices.forEach((mi, k) => {
      const s = built.samples[mi];
      if (!s) return;
      const p = s.pt.clone().addScaledVector(s.right, -7.2);
      const pole = new THREE.Mesh(
        new THREE.CylinderGeometry(0.08, 0.08, 3.0, 8),
        new THREE.MeshStandardMaterial({ color: 0xf59e0b })
      );
      pole.position.set(p.x, p.y + 1.5, p.z);
      const dish = new THREE.Mesh(
        new THREE.SphereGeometry(0.55, 16, 12),
        new THREE.MeshPhysicalMaterial({ color: 0xdbeafe, metalness: 0.92, roughness: 0.08 })
      );
      dish.scale.set(1, 1, 0.25);
      dish.position.set(p.x, p.y + 2.85, p.z);
      dish.lookAt(s.pt.clone().addScaledVector(s.tan, -12));

      const distLeft = Math.round((1 - mi / built.samples.length) * built.totalLen);
      const kmSign = new THREE.Mesh(
        new THREE.PlaneGeometry(2.6, 1.3),
        new THREE.MeshBasicMaterial({
          map: makeSignTexture([
            'ĐÈO KHÁNH LÊ (QL.27C)',
            `ĐÀ LẠT ${distLeft} m • CAO +${Math.round(s.pt.y)} m`,
          ]),
          side: THREE.DoubleSide,
        })
      );
      const sp = s.pt.clone().addScaledVector(s.right, 7.6);
      kmSign.position.set(sp.x, sp.y + 2.1, sp.z);
      kmSign.lookAt(sp.clone().sub(s.tan));
      passGroup.add(pole, dish, kmSign);
    });
  }

  // Zone 4 Entry: Cable-Stayed Cầu Trần Phú over Sông Cái -> QL.1A -> Hà Nội South Gate
  buildNorthRouteAndBridge(asphaltMat) {
    const northGroup = new THREE.Group();
    northGroup.name = 'Route_HaNoi';
    this.scene.add(northGroup);

    // Starts seamlessly at North end of TP_Asphalt (-53.3, 0.04, -173.6) -> arches over Sông Cái (-320) -> enters Hà Nội Hồ Gươm South (-53.26, 0.045, -848)
    const ql1Pts = [
      [-53.26, 0.04,  -170.0],
      [-53.26, 0.4,   -215.0],
      [-53.26, 4.8,   -285.0], // Crest of Cầu Trần Phú over Sông Cái
      [-53.26, 4.8,   -345.0],
      [-53.26, 0.35,  -415.0],
      [-42.0,  0.045, -525.0], // Gentle scenic QL.1A S-bend through coastal hills
      [-66.0,  0.045, -650.0],
      [-53.26, 0.09, -765.0],
      [-53.26, 0.09, -848.0], // Seamless entry to Hồ Hoàn Kiếm South avenue!
    ];

    buildSplineRoad(this.RAPIER, this.world, northGroup, ql1Pts, {
      width: 16.5,
      stepM: 4.0,
      asphaltMat,
      guardrailSide: 1,
      guardrailColliderMinY: 1.0, // [SỬA] lan can chắn xe ở đoạn cầu cao
      minY: 0.04, // [SỬA] đoạn z -433..-492 trước bị võng xuống dưới mặt cỏ (thấp nhất -0,21 m)
    });

    // Sông Cái Estuary Water with animated Fresnel water shader!
    const riverMat = createWaterShaderMaterial({
      shallow: 0x167896,
      deep: 0x0b4c6b,
      skyTint: 0xbae6fd,
      waveAmp: 0.06,
      sunDir: this.sunDir,
    });
    this.waterMaterials.push(riverMat);
    const river = new THREE.Mesh(new THREE.PlaneGeometry(520, 145, 16, 10), riverMat);
    river.rotation.x = -Math.PI / 2;
    river.position.set(-40, -0.35, -315);
    northGroup.add(river);

    // Countryside green fields along QL.1A with PBR grass texture
    const ql1Land = new THREE.Mesh(
      new THREE.PlaneGeometry(680, 560),
      new THREE.MeshStandardMaterial({ map: this.pbr.grassColor, color: 0xcce0b8, roughness: 0.94 })
    );
    ql1Land.rotation.x = -Math.PI / 2;
    ql1Land.position.set(-55, -0.04, -595);
    ql1Land.receiveShadow = true;
    northGroup.add(ql1Land);
    addBoxCollider(this.RAPIER, this.world, -55, -0.54, -595, 680, 1.0, 560);

    // Rolling Tam Điệp / Bắc Trung Bộ green hills screening Nha Trang skyline from Hà Nội!
    for (const [hx, hz, r, h] of [[-185, -560, 125, 68], [85, -580, 135, 74], [195, -710, 145, 66]]) {
      const hill = new THREE.Mesh(
        makeHillGeometry(r, h, hx * 0.011 + hz * 0.005),
        new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.96 })
      );
      hill.receiveShadow = true;
      hill.position.set(hx, h * 0.45 - 2, hz);
      northGroup.add(hill);
    }

    // Twin Cable-Stayed Pylons of Cầu Trần Phú
    const pylonMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.5 });
    const cableMat = new THREE.MeshBasicMaterial({ color: 0xcbd5e1 });
    for (const pz of [-275, -355]) {
      for (const px of [-63.0, -43.5]) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(1.4, 24, 1.6), pylonMat);
        leg.position.set(px, 11.5, pz);
        leg.castShadow = true;
        northGroup.add(leg);

        // Fan of stay cables
        for (const dz of [-26, -16, 16, 26]) {
          const pTop = new THREE.Vector3(px, 22.0, pz);
          const pBot = new THREE.Vector3(px, 4.9, pz + dz);
          const len = pTop.distanceTo(pBot);
          const cab = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, len, 5), cableMat);
          cab.position.copy(pTop).add(pBot).multiplyScalar(0.5);
          cab.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), pBot.clone().sub(pTop).normalize());
          northGroup.add(cab);
        }
      }
      const crossBeam = new THREE.Mesh(new THREE.BoxGeometry(21.0, 1.3, 1.4), pylonMat);
      crossBeam.position.set(-53.26, 20.5, pz);
      northGroup.add(crossBeam);
    }

    // Cổng chào Thủ đô Hà Nội (Clean Ceremonial Red Arch at Z = -828)
    const hnGateZ = -828;
    const redPillarMat = new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.55 });
    for (const dx of [-10.5, 10.5]) {
      const p = new THREE.Mesh(new THREE.BoxGeometry(1.6, 8.2, 1.6), redPillarMat);
      p.position.set(-53.26 + dx, 4.1, hnGateZ);
      northGroup.add(p);
    }
    const hnBanner = new THREE.Mesh(
      new THREE.BoxGeometry(23.0, 2.2, 0.8),
      new THREE.MeshStandardMaterial({
        map: makeSignTexture(['CHÀO MỪNG ĐẾN THỦ ĐÔ HÀ NỘI', 'NGÀN NĂM VĂN HIẾN • HỒ HOÀN KIẾM & LĂNG BÁC'], {
          bg: '#991b1b',
          borderColor: '#facc15',
          color: '#fef08a',
        }),
      })
    );
    hnBanner.position.set(-53.26, 7.8, hnGateZ);
    northGroup.add(hnBanner);
  }

  update(timeSec, carPos, camera = null) {
    this.waterMaterials.forEach((wm) => {
      wm.uniforms.uTime.value = timeSec;
    });

    // [SỬA chân thật] Vùng bóng bám theo xe, tâm lệch về phía camera đang nhìn (để phủ đoạn đường phía trước),
    // rồi làm tròn theo đúng kích thước 1 điểm ảnh bản đồ bóng trên mặt phẳng vuông góc tia nắng → bóng không rung/lấp lánh.
    const c = this._shadowCenter.copy(carPos);
    if (camera) {
      camera.getWorldDirection(this._camFwd);
      this._camFwd.y = 0;
      if (this._camFwd.lengthSq() > 1e-6) c.addScaledVector(this._camFwd.normalize(), SHADOW_AHEAD);
    }
    const L = this.lightDir;
    // Trục X/Y của camera bóng y như Object3D.lookAt tính (up = trục Y thế giới)
    const ax = this._shadowAxX.set(0, 1, 0).cross(L);
    if (ax.lengthSq() < 1e-8) ax.set(1, 0, 0);
    ax.normalize();
    const ay = this._shadowAxY.copy(L).cross(ax).normalize();
    const texel = (2 * SHADOW_HALF) / this.sun.shadow.mapSize.x;
    const px = c.dot(ax), py = c.dot(ay), pz = c.dot(L);
    c.copy(ax).multiplyScalar(Math.round(px / texel) * texel)
      .addScaledVector(ay, Math.round(py / texel) * texel)
      .addScaledVector(L, pz);
    this.sun.target.position.copy(c);
    this.sun.position.copy(c).addScaledVector(L, 150);

    // Scope Nha Trang coastal Vista strictly to Nha Trang (never follows camera into Đà Lạt or Hà Nội!)
    if (this.vistaGroup) {
      const inNhaTrang = carPos.x > -240 && carPos.z > -480;
      this.vistaGroup.visible = inNhaTrang;
    }
  }
}
