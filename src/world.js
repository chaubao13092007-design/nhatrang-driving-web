import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { AssetManager } from './asset_manager.js?v=20261221p0ktx2';
import {
  makeSignTexture,
  addTrimeshCollider,
  addBoxCollider,
  buildSplineRoad,
  populateInstancedPines,
  buildDaLatCity,
  buildHaNoiCity,
} from './world_cities.js?v=20261221aaa4';
import { createPBRTextures, createWaterShaderMaterial } from './textures.js?v=20261221aaa4';
import { buildNhaTrangCity, LAYER_MAIN_ONLY } from './city_nt.js?v=20261222a';
import { buildGaNhaTrang } from './landmark_ga.js?v=20261220real6';
import { buildNhaTrangLandmarksAndPois } from './landmarks_nt.js?v=20261221p0ktx2';
import { buildTramHuongSquare } from './landmark_tramhuong.js?v=20261221p0ktx2';
import { buildNhaTrangStreetLife } from './street_life.js?v=20261221p0ktx2';
import { buildNhaTrangHeroFacades } from './facades_nt.js?v=20261221p0ktx2';
import { buildNhaTrangTraffic } from './traffic_nt.js?v=20261221p0ktx2';
import { SkyLayers } from './sky_clouds.js?v=20261221aaa4';

const STUD = 0.28; // 1 Roblox stud = 0.28 meters

// [MỚI khuôn thành phố] Nha Trang 1:1 (OSM) rộng ~6,3 × 4 km quanh gốc (0,0) = Tháp Trầm Hương, chồng lên chỗ đặt cũ của
// Đèo Khánh Lê / Đà Lạt / Hà Nội (trong vòng ~1 km quanh gốc). Dời nguyên khối 3 bản đồ đó sang phía tây 12 km
// (xa hơn tầm nhìn + sương), giữ nguyên hình dạng & nút dịch chuyển (cộng thêm độ dời này).
export const OTHER_MAPS_OFFSET = { x: -12000, z: 0 };
// Ranh giới: x < NT_WEST_LIMIT là vùng 3 bản đồ kia, ngược lại là Nha Trang
export const NT_WEST_LIMIT = -7000;
const H_PLAZA = 0.15; // mặt quảng trường/vỉa hè của khuôn phố OSM (lòng đường ở 0)
// [MỚI khuôn thành phố] nt_vista.glb là địa hình thật vùng Nha Trang (khớp DEM Copernicus GLO-30: chồng khít 90 % đường bờ,
// không xoay, tâm trùng gốc) nhưng trước đây bị thu nhỏ 2,28 lần (STUD × 3,5). Tỉ lệ thật = STUD × 3,5 × 2,28 ≈ 2,234 m/đơn vị.
const VISTA_SCALE = STUD * 3.5 * 2.28;

// [SỬA chân thật] Nửa cạnh vùng đổ bóng mặt trời (m) và độ lệch tâm vùng bóng về phía trước camera (m)
const SHADOW_HALF = 68;
const SHADOW_AHEAD = 26;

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
  dawn: { elev: 14, azim: 85, sun: 3.4, sunCol: 0xffe2b5, ambSky: 0xd0e8fb, ambGround: 0x6b6258, fogCol: 0xcbe0ef,
    skyGain: 0.24, hemi: 0.36, fill: 0.04, exposure: 1.08, fog: 0.00024, groundRad: [0.12, 0.10, 0.08] },
  noon: { elev: 52, azim: 112, sun: 5.0, sunCol: 0xfff7e2, ambSky: 0xb8dcff, ambGround: 0x736b5e, fogCol: 0xafd0ee,
    skyGain: 0.21, hemi: 0.30, fill: 0.03, exposure: 0.96, fog: 0.00018, groundRad: [0.30, 0.29, 0.26] },
  sunset: { elev: 11, azim: 265, sun: 3.4, sunCol: 0xffa05e, ambSky: 0xfed7aa, ambGround: 0x6b5a4c, fogCol: 0xd8a88c,
    skyGain: 0.30, hemi: 0.31, fill: 0.03, exposure: 1.28, fog: 0.00026, groundRad: [0.10, 0.075, 0.055] },
  night: { elev: -12, azim: 260, sun: 0.30, sunCol: 0x7da7e0, ambSky: 0x182538, ambGround: 0x141820, fogCol: 0x071022,
    skyGain: 0.0, hemi: 0.34, fill: 0.06, exposure: 1.08, fog: 0.00058, groundRad: [0.025, 0.032, 0.048],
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
    this.assets = new AssetManager(renderer);
    this.loader = this.assets.gltfLoader;
    this.texLoader = this.assets.texLoader;
    this.pbr = createPBRTextures();
    this.waterMaterials = [];

    this.vistaGroup = null;
    this.oceanMat = null;
    this.towerFloodlights = [];

    // Sky & Sun Lighting
    this.sky = new Sky();
    this.sky.scale.setScalar(18000);
    this.sky.userData.ignoreGTAO = true;
    addSkyGain(this.sky);
    this.scene.add(this.sky);
    this.skyLayers = new SkyLayers(this.scene);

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
    this.sunColor = new THREE.Color(0xffdcaa);
    // Hướng chiếu thật của DirectionalLight (ban ngày = mặt trời; ban đêm = trăng trên cao, mặt trời dưới chân trời)
    this.lightDir = new THREE.Vector3(0.85, 0.25, 0.3);
    this.setTimePreset('dawn');
  }

  // Single source of truth for shadow settings (delegates to setQuality)
  setShadowQuality(q) {
    this.setQuality({
      shadowSize: q === 'low' ? 1024 : 2048,
      shadowRadius: q === 'ultra' ? 2.2 : 1.5,
    });
  }

  setTimePreset(mode) {
    const u = this.sky.material.uniforms;
    u['turbidity'].value = mode === 'noon' ? 3.2 : (mode === 'dawn' ? 3.8 : 5.5);
    u['rayleigh'].value = mode === 'sunset' ? 3.2 : 1.85;
    u['mieCoefficient'].value = mode === 'noon' ? 0.003 : 0.0045;
    u['mieDirectionalG'].value = 0.80;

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
    this.sunColor.setHex(P.sunCol);
    this.sun.intensity = P.sun;
    this._baseSunIntensity = P.sun; // độ sáng gốc theo giờ, main.js cộng chớp sét lên trên
    this.ambient.color.setHex(ambSky);
    this.ambient.groundColor.setHex(P.ambGround);
    this.ambient.intensity = P.hemi;
    this.fillLight.intensity = P.fill;
    this.scene.fog = new THREE.FogExp2(P.fogCol, P.fog);
    // [SỬA chân thật] Phơi sáng theo giờ (trước cố định 1,05 ở main.js làm trưa cháy trắng)
    if (this.renderer) this.renderer.toneMappingExposure = P.exposure;
    if (this.skyLayers) this.skyLayers.applyPreset(mode, this.sunDir, this.sunColor);

    this.towerFloodlights.forEach((l) => {
      l.intensity = isNight ? 9.5 : 0;
    });
    this._timeMode = mode;
    this._baseFogDensity = P.fog;
    this._isNight = isNight;
    if (this.city) {
      this.city.setNight(isNight); // [MỚI khuôn thành phố] chao đèn đường tự sáng ban đêm
      if (this.city.setTimeLighting) {
        this.city.setTimeLighting({
          isNight,
          isSunset: mode === 'sunset' || mode === 'dawn',
          sunDir: this.sunDir,
          sunCol: this.sunColor,
        });
      }
    }
    if (this.gaNhaTrang) this.gaNhaTrang.setNight(isNight);
    if (this.realLandmarks) this.realLandmarks.setNight(isNight);
    if (this.tramHuongSquare) this.tramHuongSquare.setNight(isNight);
    if (this.streetLife?.setNight) this.streetLife.setNight(isNight);
    if (this.heroFacades?.setNight) this.heroFacades.setNight(isNight);
    if (this.trafficNT) this.trafficNT.setNight(isNight);
    if (this._vistaNightU) this._vistaNightU.value = isNight ? 1.0 : 0.0;
    if (this._vistaFogColU) this._vistaFogColU.value.setHex(P.fogCol);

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
      const tempDisposables = [];
      if (isNight) {
        // Vòm trời đêm xanh navy + 10 tấm đèn đường/khách sạn biển để sơn bóng clearcoat & kính Vios ban đêm có chiều sâu phản chiếu!
        const nDomeGeo = new THREE.SphereGeometry(90, 24, 16);
        const nDomeMat = new THREE.ShaderMaterial({
          side: THREE.BackSide,
          vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
          fragmentShader: 'varying vec3 vP; void main(){ float h = clamp(vP.y, 0.0, 1.0); vec3 c = mix(vec3(0.08, 0.13, 0.24), vec3(0.025, 0.045, 0.095), pow(h, 0.65)); gl_FragColor = vec4(c, 1.0); }',
        });
        envScene.add(new THREE.Mesh(nDomeGeo, nDomeMat));
        tempDisposables.push(nDomeGeo, nDomeMat);
        const panelGeo = new THREE.PlaneGeometry(10, 6);
        tempDisposables.push(panelGeo);
        for (let i = 0; i < 10; i++) {
          const ang = (i / 10) * Math.PI * 2;
          const isWarm = i % 2 === 0;
          const pm = new THREE.MeshBasicMaterial({
            color: new THREE.Color(isWarm ? 0xffc97a : 0x7dd3fc).multiplyScalar(isWarm ? 1.6 : 1.2),
            side: THREE.DoubleSide,
          });
          tempDisposables.push(pm);
          const pMesh = new THREE.Mesh(panelGeo, pm);
          pMesh.position.set(Math.cos(ang) * 44, 6 + (i % 3) * 6, Math.sin(ang) * 44);
          pMesh.lookAt(0, 2, 0);
          envScene.add(pMesh);
        }
      }
      if (this.envRT) this.envRT.dispose();
      this.envRT = this.pmrem.fromScene(envScene, 0.04);
      envSky.geometry.dispose(); // bầu trời tạm chỉ để nướng phản chiếu: dùng xong phải bỏ, không thì mỗi lần đổi giờ rò 1 geometry
      envSky.material.dispose();
      envGround.geometry.dispose();
      envGround.material.dispose();
      for (const td of tempDisposables) td.dispose();
      this.scene.environment = this.envRT.texture;
    }

    this.waterMaterials.forEach((wm) => {
      wm.uniforms.uSunDir.value.copy(this.sunDir);
      if (wm.uniforms.uSunCol) wm.uniforms.uSunCol.value.setHex(P.sunCol);
      wm.uniforms.uSkyTint.value.setHex(isNight ? 0x0f1a2d : ambSky);
      if (wm.uniforms.uNight) wm.uniforms.uNight.value = isNight ? 1.0 : (mode === 'sunset' ? 0.25 : 0.0);
      if (wm.uniforms.uFogCol) wm.uniforms.uFogCol.value.setHex(P.fogCol);
      if (wm.uniforms.uFogDensity) wm.uniforms.uFogDensity.value = P.fog;
    });

    return isNight;
  }

  loadGLB(url, opts) {
    return this.assets.loadGLB(url, opts);
  }

  async buildAll(onProgress = () => {}) {
    onProgress(15, 'Đang nạp mặt nhựa PBR (KTX2) & khuôn phố Nha Trang (OpenStreetMap)...');

    // Shared PBR Asphalt Material from real Nha Trang KTX2 GPU-compressed textures
    const asphaltOpts = {
      wrapS: THREE.RepeatWrapping,
      wrapT: THREE.RepeatWrapping,
      repeat: [1, 1],
      anisotropy: 8, // [MỚI khuôn thành phố] mặt đường nhìn xiên xa không bị nhoè
    };
    const [colTex, norTex, rghTex] = await Promise.all([
      this.assets.loadTexture('./assets/textures/TP_Asphalt_Color.ktx2?v=20261221p0ktx2', asphaltOpts),
      this.assets.loadTexture('./assets/textures/TP_Asphalt_Normal.ktx2?v=20261221p0ktx2', asphaltOpts),
      this.assets.loadTexture('./assets/textures/TP_Asphalt_Rough.ktx2?v=20261221p0ktx2', asphaltOpts),
    ]);

    const asphaltMat = new THREE.MeshStandardMaterial({
      map: colTex,
      normalMap: norTex,
      normalScale: new THREE.Vector2(1.35, 1.35),
      roughnessMap: rghTex,
      roughness: 0.88,
    });
    // [SỬA chân thật] Ảnh màu nhựa chỉ phản xạ ~4,5 %, nhân thêm màu xám 0x9ca3af còn ~1,6 % (đen như than) — trước đây
    // bị ánh sáng nền quá mạnh che đi. Nhân 1,5 lần → ~6,7 %, như nhựa đường đã dùng vài năm.
    asphaltMat.color.setRGB(1.5, 1.5, 1.5);

    await this.buildNhaTrangZone(asphaltMat, onProgress);

    // [MỚI khuôn thành phố] 3 bản đồ còn lại dựng vào nhóm dời OTHER_MAPS_OFFSET. Hàm dựng cũ đặt va chạm theo toạ độ tuyệt
    // đối, nên tạm "bọc" world.createCollider để cộng độ dời vào mọi va chạm tạo ra trong lúc dựng.
    this.otherRegion = new THREE.Group();
    this.otherRegion.name = 'Region_OtherMaps';
    this.otherRegion.position.set(OTHER_MAPS_OFFSET.x, 0, OTHER_MAPS_OFFSET.z);
    this.scene.add(this.otherRegion);
    const origCreate = this.world.createCollider.bind(this.world);
    this.world.createCollider = (desc, parent) => {
      const t = desc.translation;
      desc.setTranslation(t.x + OTHER_MAPS_OFFSET.x, t.y, t.z + OTHER_MAPS_OFFSET.z);
      return origCreate(desc, parent);
    };
    try {
      this.buildOldJunctionPad();

      onProgress(62, 'Đang dựng Đèo Khánh Lê QL.27C (cua tay áo & rừng thông)...');
      this.buildKhanhLeMountainPass(asphaltMat);

      onProgress(76, 'Đang dựng TP. Đà Lạt (Hồ Xuân Hương cong, Lâm Viên, Chợ & Nhà thờ Con Gà)...');
      buildDaLatCity(this.RAPIER, this.world, this.otherRegion, asphaltMat, this.pbr, this.waterMaterials, this.sunDir);

      onProgress(88, 'Đang dựng QL.1A & Thủ đô Hà Nội (Hồ Gươm, Phố Cổ, Ba Đình)...');
      this.buildNorthRouteAndBridge(asphaltMat);
      buildHaNoiCity(this.RAPIER, this.world, this.otherRegion, asphaltMat, this.pbr, this.waterMaterials, this.sunDir);
    } finally {
      delete this.world.createCollider; // bỏ hàm bọc → dùng lại hàm gốc của Rapier
    }

    // [SỬA] Biển hiệu, vạch kẻ, dây cáp... dùng vật liệu "không nhận ánh sáng" nên tự sáng cả ban đêm
    // và không có bóng râm → đổi hết sang vật liệu có ánh sáng như vật thật.
    this.relightFlatMaterials();
    if (this.city) this.city.setNight(this._isNight);
    if (this.gaNhaTrang) this.gaNhaTrang.setNight(this._isNight);
    if (this.realLandmarks) this.realLandmarks.setNight(this._isNight);
    if (this.tramHuongSquare) this.tramHuongSquare.setNight(this._isNight);
    if (this.streetLife?.setNight) this.streetLife.setNight(this._isNight);
    if (this.heroFacades?.setNight) this.heroFacades.setNight(this._isNight);
    if (this.trafficNT) this.trafficNT.setNight(this._isNight);

    onProgress(96, 'Hoàn tất nạp bản đồ liên tỉnh Việt Nam!');
  }

  // [MỚI khuôn thành phố] Nền phẳng thay cho nền Nha Trang cũ (420 × 520 m) ở chỗ đèo Khánh Lê và QL.1A bắt đầu, để đầu 2
  // tuyến này (nay đã tách khỏi Nha Trang) không bị hẫng. Toạ độ cục bộ của nhóm 3 bản đồ cũ.
  buildOldJunctionPad() {
    const pad = new THREE.Mesh(
      new THREE.PlaneGeometry(420, 520),
      new THREE.MeshStandardMaterial({ map: this.pbr.grassColor || null, color: 0xc8dab8, roughness: 0.94 })
    );
    pad.rotation.x = -Math.PI / 2;
    pad.position.set(-85, -0.01, 15);
    pad.receiveShadow = true;
    this.otherRegion.add(pad);
    addBoxCollider(this.RAPIER, this.world, -85, -0.51, 15, 420, 1.0, 520);
  }

  relightFlatMaterials() {
    const cache = new Map();
    let count = 0;
    this.scene.traverse((o) => {
      if (!o.isMesh) return;
      const swap = (m) => {
        if (!m || !m.isMeshBasicMaterial || m.userData?.keepBasic) return m;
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
    for (const oldMat of cache.keys()) oldMat.dispose();
    if (count) console.log(`[Bản đồ] Đã đổi ${count} vật liệu phẳng sang vật liệu nhận ánh sáng`);
  }

  async buildNhaTrangZone(asphaltMat, onProgress) {
    const ntGroup = new THREE.Group();
    ntGroup.name = 'Zone_NhaTrang';
    this.scene.add(ntGroup);
    this.ntGroup = ntGroup;

    // [MỚI khuôn thành phố] Toàn bộ mặt đường, vỉa hè, bó vỉa, dải phân cách, bãi cát, kè, biển/sông, cầu Trần Phú,
    // khối nhà, cây, đèn... dựng 1:1 từ OpenStreetMap (tools/city). Thay cho tp_road.glb, nt_city.glb, nền/quảng trường/
    // kè/bãi cát/biển đặt tay, cổng biển báo, hàng dừa và vòm trang trí đặt theo ước lượng trước đây.
    this.city = await buildNhaTrangCity({
      RAPIER: this.RAPIER,
      world: this.world,
      parent: ntGroup,
      loader: this.loader,
      assets: this.assets,
      asphaltMat,
      sunDir: this.sunDir,
      waterMaterials: this.waterMaterials,
      onProgress,
    });
    if (this.city.setTimeLighting) {
      const m = this._timeMode || 'noon';
      this.city.setTimeLighting({
        isNight: !!this._isNight,
        isSunset: m === 'sunset' || m === 'dawn',
        sunDir: this.sunDir,
        sunCol: this.sunColor,
      });
    }

    // Tháp Trầm Hương 1:1 mét điêu khắc bằng Blender 5.3 (tools/city/build_tramhuong.py), khớp OSM way 232454020.
    // Giữ nguyên normals EdgeSplit sắc nét từ Blender (không gọi lại computeVertexNormals làm mềm cạnh!).
    onProgress(50, 'Đang dựng Tháp Trầm Hương...');
    const thLm = this.city.landmarks.tram_huong || { x: 0, z: 0 };
    const thX = thLm.x, thZ = thLm.z;
    const thGltf = await this.loadGLB('./assets/models/tram_huong.glb?v=20261221p0ktx2');
    const thRoot = thGltf.scene;
    thRoot.scale.setScalar(1.0);
    thRoot.position.set(thX, H_PLAZA, thZ);
    thRoot.traverse((o) => {
      if (!o.isMesh) return;
      o.castShadow = !o.name.includes('Swallows');
      o.receiveShadow = !o.name.includes('Swallows');
    });
    ntGroup.add(thRoot);

    // Khu vực Tháp Trầm Hương & Quảng trường 2/4 nâng cấp 1:1
    this.tramHuongSquare = buildTramHuongSquare({
      RAPIER: this.RAPIER,
      world: this.world,
      parent: ntGroup,
      thRoot,
      thX,
      thZ,
      yPlaza: H_PLAZA,
    });
    // Va chạm chặt lõi thân tháp r = 7,4 m + 5 khối sóng cánh (giữ thông thoáng 5 lối cửa kính khi đi bộ!)
    this.world.createCollider(
      this.RAPIER.ColliderDesc.cylinder(11.5, 7.4).setTranslation(thX, H_PLAZA + 11.5, thZ).setFriction(0.9)
    );
    const wingOffRad = (26.0 * Math.PI) / 180.0;
    for (let i = 0; i < 5; i++) {
      const a = wingOffRad + (i / 5) * Math.PI * 2;
      const wx = thX + Math.cos(a) * 9.4;
      const wz = thZ + Math.sin(a) * 9.4;
      const rb = this.world.createRigidBody(
        this.RAPIER.RigidBodyDesc.fixed()
          .setTranslation(wx, H_PLAZA + 1.6, wz)
          .setRotation({ x: 0, y: Math.sin(-a * 0.5), z: 0, w: Math.cos(-a * 0.5) })
      );
      this.world.createCollider(
        this.RAPIER.ColliderDesc.cuboid(2.4, 1.8, 2.3).setFriction(0.9),
        rb
      );
    }

    // 5 đèn pha kiến trúc đối xứng đặt NGOÀI rìa sóng đá (r = 14,5 m, y = 2,8 m) tránh cháy điểm & lọt sáng!
    for (let i = 0; i < 5; i++) {
      const ang = wingOffRad + (i / 5) * Math.PI * 2;
      const spot = new THREE.PointLight(0xeef6ff, 0, 46, 1.25);
      spot.position.set(thX + Math.cos(ang) * 14.5, 2.8, thZ + Math.sin(ang) * 14.5);
      ntGroup.add(spot);
      this.towerFloodlights.push(spot);
    }

    // Ga Nha Trang (1936, kiến trúc Pháp thuộc + sân ga + đoàn tàu ĐSVN trên ray 1000 mm)
    if (this.city.landmarks.ga_nhatrang) {
      this.gaNhaTrang = buildGaNhaTrang({
        RAPIER: this.RAPIER,
        world: this.world,
        parent: ntGroup,
        landmark: this.city.landmarks.ga_nhatrang,
        yGround: H_PLAZA,
      });
    }

    // 19 công trình biểu tượng 3D Nha Trang + 420 biển hiệu tên thật từ OSM + đời sống vỉa hè & giao thông AI
    let poiData = null;
    let buddhaRoot = null;
    try {
      const bGltf = await this.loadGLB('./assets/models/longson_buddha.glb?v=20261221p0ktx2');
      buddhaRoot = bGltf.scene;
    } catch (e) {
      console.warn('longson_buddha.glb load skipped:', e);
    }
    try {
      const poiRes = await fetch('./assets/data/nt_real_pois.json?v=20261220m3d1');
      if (poiRes.ok) {
        poiData = await poiRes.json();
        this.poiData = poiData;
        this.realLandmarks = buildNhaTrangLandmarksAndPois({
          RAPIER: this.RAPIER,
          world: this.world,
          parent: ntGroup,
          data: poiData,
          buddhaRoot,
        });
      }
    } catch (e) {
      console.warn('Real landmarks/POIs load skipped:', e);
    }

    // Xe máy đỗ vỉa hè, bàn ghế quán cà phê/ăn, cột điện & dây điện phố cũ Nha Trang
    try {
      this.streetLife = buildNhaTrangStreetLife({
        parent: ntGroup,
        cityData: this.city.data,
        poiData,
        yPlaza: H_PLAZA,
      });
    } catch (e) {
      console.warn('Street life build skipped:', e);
    }

    // Mặt tiền kiến trúc 3D mô-đun điêu khắc bằng Blender 5.3 (Trần Phú, Nguyễn Thiện Thuật, Hùng Vương, Lê Thánh Tôn)
    try {
      this.heroFacades = await buildNhaTrangHeroFacades({
        loader: this.loader,
        assets: this.assets,
        parent: ntGroup,
        yPlaza: H_PLAZA,
      });
    } catch (e) {
      console.warn('Hero 3D facades build skipped:', e);
    }

    // Giao thông AI (ô tô, taxi Mai Linh/Vinasun, xe khách, xe máy) & người đi bộ dạo Quảng trường 2/4
    try {
      this.trafficNT = await buildNhaTrangTraffic({
        RAPIER: this.RAPIER,
        world: this.world,
        parent: ntGroup,
        cityData: this.city.data,
        yPlaza: H_PLAZA,
        loader: this.loader,
        getSignalPhase: this.city?.getSignalPhase ? (t) => this.city.getSignalPhase(t) : null,
      });
    } catch (e) {
      console.warn('Traffic build skipped:', e);
    }

    // Hòn Tre & núi xa (nt_vista.glb): đúng tỉ lệ thật (xem VISTA_SCALE), tâm trùng gốc, không xoay → Hòn Tre ở phía
    // đông–đông nam ngoài biển như thật. Phần địa hình nằm trong khung phố OSM (+ vành 300 m) được hạ xuống dưới mặt đất
    // để không đâm xuyên phố.
    onProgress(55, 'Đang nạp Hòn Tre & dãy núi quanh vịnh Nha Trang...');
    const vistaGltf = await this.loadGLB('./assets/models/nt_vista.glb?v=20261221p0ktx2');
    this.vistaGroup = vistaGltf.scene;
    this.vistaGroup.scale.setScalar(VISTA_SCALE);
    this.vistaGroup.updateMatrixWorld(true);
    // Shader Đảo Hòn Tre & dãy núi xa (tắt fog mặc định FogExp2 vốn rửa trắng 99% ở 9 km → tự trộn sương khí quyển nhẹ 58% để thấy rõ rừng xanh & sống núi!)
    const vistaNightU = { value: this._isNight ? 1.0 : 0.0 };
    const vistaFogColU = { value: new THREE.Color(0xcbe0ef) };
    this._vistaNightU = vistaNightU;
    this._vistaFogColU = vistaFogColU;
    const vistaMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.94, fog: false });
    vistaMat.onBeforeCompile = (sh) => {
      sh.uniforms.uVNight = vistaNightU;
      sh.uniforms.uVFogCol = vistaFogColU;
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vViWPos;\nvarying vec3 vViWNor;')
        .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvViWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvViWNor = normalize(mat3(modelMatrix) * objectNormal);');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', `#include <common>
          uniform float uVNight;
          uniform vec3 uVFogCol;
          varying vec3 vViWPos;
          varying vec3 vViWNor;
          float viHash(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
          float viNoise(vec2 p){ vec2 i = floor(p); vec2 f = fract(p); vec2 u = f*f*(3.0-2.0*f); return mix(mix(viHash(i),viHash(i+vec2(1.0,0.0)),u.x), mix(viHash(i+vec2(0.0,1.0)),viHash(i+vec2(1.0,1.0)),u.x), u.y); }`)
        .replace('#include <color_fragment>', `#include <color_fragment>
          float _vSlope = 1.0 - clamp(abs(vViWNor.y), 0.0, 1.0);
          float _vn1 = viNoise(vViWPos.xz * 0.0022);
          float _vn2 = viNoise(vViWPos.xz * 0.0095);
          vec3 _vJungle = mix(vec3(0.11, 0.25, 0.16), vec3(0.24, 0.36, 0.20), _vn1 * 0.7 + _vn2 * 0.3);
          vec3 _vRock = vec3(0.38, 0.36, 0.32) * (0.82 + 0.32 * _vn2);
          vec3 _vShore = vec3(0.56, 0.50, 0.38);
          vec3 _vCol = mix(_vJungle, _vRock, smoothstep(0.28, 0.52, _vSlope));
          _vCol = mix(_vShore, _vCol, smoothstep(2.0, 14.0, vViWPos.y));
          diffuseColor.rgb = _vCol;`)
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
          // Ban đêm: cụm đèn vàng/xanh khu nghỉ dưỡng & bến cáp treo Vinpearl phía Tây đảo Hòn Tre
          float _vpBand = smoothstep(1400.0, 2600.0, vViWPos.x) * smoothstep(28.0, 3.0, vViWPos.y) * smoothstep(-3.0, 1.5, vViWPos.y);
          float _vpDots = step(0.84, viHash(floor(vViWPos.xz * 0.045)));
          vec3 _vpCol = mix(vec3(1.0, 0.76, 0.36), vec3(0.35, 0.85, 1.0), step(0.94, viHash(floor(vViWPos.xz * 0.045) + 7.1)));
          totalEmissiveRadiance += _vpCol * _vpDots * _vpBand * uVNight * 1.45;`)
        .replace('#include <fog_fragment>', `#include <fog_fragment>
          float _vDist = length(vViWPos - cameraPosition);
          float _vHaze = clamp((1.0 - exp(-_vDist * 0.000095)) * 0.62, 0.0, 0.58);
          gl_FragColor.rgb = mix(gl_FragColor.rgb, uVFogCol, _vHaze);`);
    };
    vistaMat.customProgramCacheKey = () => 'ntVista2';
    const bb = this.city.data.bbox;
    const cut = { x0: bb.x0 - bb.ring - 60, x1: bb.x1 + bb.ring + 60, z0: bb.z0 - bb.ring - 60, z1: bb.z1 + bb.ring + 60 };
    const vw = new THREE.Vector3();
    const inv = new THREE.Matrix4();
    this.vistaGroup.traverse((o) => {
      if (!o.isMesh) return;
      if (o.geometry.attributes.color) o.geometry.deleteAttribute('color');
      const pos = o.geometry.attributes.position;
      inv.copy(o.matrixWorld).invert();
      let moved = false;
      for (let i = 0; i < pos.count; i++) {
        vw.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld);
        if (vw.x > cut.x0 && vw.x < cut.x1 && vw.z > cut.z0 && vw.z < cut.z1 && vw.y > -3) {
          vw.y = -3;
          vw.applyMatrix4(inv);
          pos.setXYZ(i, vw.x, vw.y, vw.z);
          moved = true;
        }
      }
      if (moved) pos.needsUpdate = true;
      o.geometry.computeVertexNormals();
      o.geometry.computeBoundingSphere();
      o.material = vistaMat;
    });
    // [MỚI khuôn thành phố] Gộp 216 mảnh địa hình xa thành 1 lưới (cùng vật liệu): với tầm nhìn 26 km, để riêng từng mảnh
    // tốn ~110 lệnh vẽ mỗi khung hình
    const parts = [];
    this.vistaGroup.traverse((o) => {
      if (!o.isMesh) return;
      const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
      for (const k of Object.keys(g.attributes)) if (k !== 'position') g.deleteAttribute(k);
      g.applyMatrix4(o.matrixWorld);
      parts.push(g);
    });
    const merged = mergeGeometries(parts, false);
    parts.forEach((g) => g.dispose());
    merged.computeVertexNormals();
    this.vistaGroup.traverse((o) => { if (o.isMesh) o.geometry.dispose(); });
    const vistaMesh = new THREE.Mesh(merged, vistaMat);
    vistaMesh.name = 'NT_Vista';
    vistaMesh.receiveShadow = false; // [HIỆU NĂNG] núi xa luôn ngoài vùng bóng ±42 m quanh xe: khỏi tra bản đồ bóng từng điểm ảnh
    vistaMesh.layers.set(LAYER_MAIN_ONLY); // [HIỆU NĂNG] núi xa 26 km: không vẽ lại trong 3 gương (gương chỉ nhìn ~220 m)
    this.vistaGroup = new THREE.Group();
    this.vistaGroup.name = 'NT_VistaGroup';
    this.vistaGroup.add(vistaMesh);
    ntGroup.add(this.vistaGroup);
  }

  // Zone 2: REAL Winding Đèo Khánh Lê QL.27C with 3 Sweeping Hairpin Bends + Continuous Mountain Skirt!
  buildKhanhLeMountainPass(asphaltMat) {
    const passGroup = new THREE.Group();
    passGroup.name = 'Route_DaLat_Pass';
    this.otherRegion.add(passGroup); // [MỚI khuôn thành phố] nằm trong nhóm 3 bản đồ đã dời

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

    // Underlying green mountain range backdrop + 2 distant misty Trường Sơn highland ridges!
    const massifSpecs = [
      [-340, 12, -130, 220, 42, 220],
      [-520, 24, -165, 250, 62, 250],
      [-700, 36, -150, 240, 78, 240],
      [-520, 22, -490, 520, 145, 520],
      [-480, 18,  260, 520, 138, 520],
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

    // Convex Curve Mirrors, Altitude Milepost Signs, 18 Yellow-Black Hairpin Chevrons, 70 Boulders, 160 Ferns & Dense Pine Forest!
    const passPines = [];
    const boulders = [];
    const ferns = [];
    const chevrons = [];
    built.samples.forEach((s, idx) => {
      if (idx > 4 && idx < built.samples.length - 4) {
        if (idx % 2 === 0) {
          const side = idx % 4 === 0 ? 1 : -1;
          const off = 11.2 + (idx % 5) * 3.4;
          const p = s.pt.clone().addScaledVector(s.right, side * off);
          passPines.push({ x: p.x, y: Math.max(0, p.y - (side === -1 ? 2.6 : -0.6)), z: p.z, scale: 0.92 + (idx % 4) * 0.18 });
        }
        // Tảng đá granite đặt sát chân vách ta-luy (y - 0.08 để chìm gốc vào đất, không nổi lơ lửng!)
        if (idx % 3 === 0 && boulders.length < 70) {
          const bp = s.pt.clone().addScaledVector(s.right, 8.0 + (idx % 3) * 0.55);
          boulders.push({ x: bp.x, y: bp.y + 0.05, z: bp.z, s: 0.55 + (idx % 4) * 0.20, r: idx * 1.1 });
        }
        if (ferns.length < 160) {
          const sideF = idx % 2 === 0 ? 1 : -1;
          const fp = s.pt.clone().addScaledVector(s.right, sideF * (7.5 + (idx % 3) * 0.9));
          ferns.push({ x: fp.x, y: fp.y + (sideF === 1 ? 0.12 : -0.25), z: fp.z, s: 0.72 + (idx % 4) * 0.22, r: idx * 1.7 });
        }
        // Phát hiện độ cong lớn (khúc cua tay áo) → cắm biển chevron vàng–đen >>>
        if (idx > 6 && idx < built.samples.length - 6 && idx % 4 === 0 && chevrons.length < 18) {
          const prevT = built.samples[idx - 3].tan;
          const nextT = built.samples[idx + 3].tan;
          const turn = prevT.x * nextT.z - prevT.z * nextT.x;
          if (Math.abs(turn) > 0.16) {
            const outSide = turn > 0 ? -1 : 1;
            const cp = s.pt.clone().addScaledVector(s.right, outSide * 7.65);
            chevrons.push({ x: cp.x, y: cp.y, z: cp.z, look: s.pt.clone().addScaledVector(s.tan, -14) });
          }
        }
      }
    });
    populateInstancedPines(passGroup, passPines);

    if (boulders.length) {
      const bGeo = new THREE.DodecahedronGeometry(0.95, 1);
      const bMat = new THREE.MeshStandardMaterial({ color: 0x57534e, roughness: 0.94, flatShading: true });
      const bMesh = new THREE.InstancedMesh(bGeo, bMat, boulders.length);
      const dm = new THREE.Object3D();
      boulders.forEach((b, i) => {
        dm.position.set(b.x, b.y, b.z);
        dm.rotation.set(b.r * 0.4, b.r, b.r * 0.3);
        dm.scale.set(b.s * 1.35, b.s * 0.75, b.s);
        dm.updateMatrix();
        bMesh.setMatrixAt(i, dm.matrix);
      });
      bMesh.instanceMatrix.needsUpdate = true;
      bMesh.castShadow = true; bMesh.receiveShadow = true;
      passGroup.add(bMesh);
    }
    if (ferns.length) {
      const fCv = document.createElement('canvas'); fCv.width = fCv.height = 128;
      const fCtx = fCv.getContext('2d');
      for (let i = 0; i < 24; i++) {
        const ang = -Math.PI + (i / 23) * Math.PI;
        fCtx.strokeStyle = i % 2 === 0 ? '#244e22' : '#35662a';
        fCtx.lineWidth = 5; fCtx.lineCap = 'round';
        fCtx.beginPath(); fCtx.moveTo(64, 124); fCtx.quadraticCurveTo(64 + Math.cos(ang) * 32, 82, 64 + Math.cos(ang) * 58, 118 + Math.sin(ang) * 96); fCtx.stroke();
      }
      const fTex = new THREE.CanvasTexture(fCv); fTex.colorSpace = THREE.SRGBColorSpace;
      const fp1 = new THREE.PlaneGeometry(1.4, 0.9); fp1.translate(0, 0.42, 0);
      const fp2 = new THREE.PlaneGeometry(1.4, 0.9); fp2.rotateY(Math.PI * 0.5); fp2.translate(0, 0.42, 0);
      const fGeo = mergeGeometries([fp1.toNonIndexed(), fp2.toNonIndexed()], false);
      fp1.dispose(); fp2.dispose();
      const fMesh = new THREE.InstancedMesh(fGeo, new THREE.MeshStandardMaterial({ map: fTex, alphaTest: 0.38, side: THREE.DoubleSide, roughness: 0.88 }), ferns.length);
      const dm = new THREE.Object3D();
      ferns.forEach((f, i) => {
        dm.position.set(f.x, f.y, f.z); dm.rotation.set(0, f.r, 0); dm.scale.setScalar(f.s); dm.updateMatrix();
        fMesh.setMatrixAt(i, dm.matrix);
      });
      fMesh.instanceMatrix.needsUpdate = true;
      passGroup.add(fMesh);
    }
    if (chevrons.length) {
      const chCv = document.createElement('canvas'); chCv.width = 128; chCv.height = 128;
      const cc = chCv.getContext('2d');
      cc.fillStyle = '#eab308'; cc.fillRect(0, 0, 128, 128);
      cc.fillStyle = '#0f172a';
      cc.beginPath(); cc.moveTo(32, 16); cc.lineTo(74, 16); cc.lineTo(108, 64); cc.lineTo(74, 112); cc.lineTo(32, 112); cc.lineTo(66, 64); cc.closePath(); cc.fill();
      const chTex = new THREE.CanvasTexture(chCv); chTex.colorSpace = THREE.SRGBColorSpace;
      const chPostGeo = new THREE.CylinderGeometry(0.05, 0.05, 1.75, 6);
      const chPlateGeo = new THREE.BoxGeometry(0.75, 0.75, 0.06);
      const chPostMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.5, roughness: 0.45 });
      const chPlateMat = new THREE.MeshStandardMaterial({ map: chTex, emissiveMap: chTex, emissive: 0xffffff, emissiveIntensity: 0.18, roughness: 0.42 });
      chevrons.forEach((ch) => {
        const g = new THREE.Group();
        const post = new THREE.Mesh(chPostGeo, chPostMat); post.position.y = 0.88;
        const plate = new THREE.Mesh(chPlateGeo, chPlateMat); plate.position.y = 1.65;
        g.add(post, plate);
        g.position.set(ch.x, ch.y, ch.z);
        g.lookAt(ch.look.x, ch.y, ch.look.z);
        passGroup.add(g);
      });
    }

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
    this.otherRegion.add(northGroup); // [MỚI khuôn thành phố] nằm trong nhóm 3 bản đồ đã dời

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
    river.userData.ignoreGTAO = true;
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

  // [HIỆU NĂNG] Nạp sẵn va chạm + lưới gần quanh điểm (x, z) trước khi đặt xe tới đó (dịch chuyển, cứu xe)
  prepareAt(x, z) {
    if (this.city) this.city.prepareAt(x, z);
  }

  // [HIỆU NĂNG] Nạp/gỡ va chạm theo vị trí (bộ thử tự động gọi mỗi bước vật lý)
  streamPhysics(pos, budget = 1) {
    if (this.city) this.city.streamPhysics(pos, budget);
  }

  // [HIỆU NĂNG] Chế độ đồ họa: bán kính vẽ phố/cây, độ phân giải & độ mềm bóng đổ, độ nét sao đêm
  setQuality(q) {
    if (this.city && q.drawRadius !== undefined) {
      this.city.setQuality({ drawRadius: q.drawRadius, propRadius: q.propRadius, parkTrees: q.parkTrees });
    }
    if (q.shadowSize && this.sun.shadow.mapSize.x !== q.shadowSize) {
      this.sun.shadow.mapSize.set(q.shadowSize, q.shadowSize);
      if (this.sun.shadow.map) { this.sun.shadow.map.dispose(); this.sun.shadow.map = null; }
    }
    if (q.shadowRadius !== undefined) {
      this.sun.shadow.radius = q.shadowRadius;
    }
    if (this.skyLayers && this.renderer) {
      this.skyLayers.setPixelRatio(this.renderer.getPixelRatio());
    }
  }

  update(timeSec, carPos, camera = null, paused = false) {
    if (!paused) {
      this.waterMaterials.forEach((wm) => {
        wm.uniforms.uTime.value = timeSec;
      });
      if (this.skyLayers) {
        this.skyLayers.update(timeSec, camera ? camera.position : carPos);
      }
    } else if (this.skyLayers && camera) {
      this.skyLayers.clouds.position.set(camera.position.x, 0, camera.position.z);
      this.skyLayers.stars.position.set(camera.position.x, 0, camera.position.z);
      if (this.skyLayers.nightDome) this.skyLayers.nightDome.position.set(camera.position.x, 0, camera.position.z);
    }
    if (this.sky && camera) {
      this.sky.position.set(camera.position.x, 0, camera.position.z);
    }

    // Tự mở rộng vùng bóng đổ khi góc nhìn bay cao (flycam) để toàn bộ tháp, cây, quảng trường vẫn có bóng nắng rõ nét!
    const camH = camera ? Math.max(0, camera.position.y - carPos.y) : 0;
    const dynHalf = camH > 14 ? Math.min(130, SHADOW_HALF + (camH - 14) * 2.2) : SHADOW_HALF;
    const sc = this.sun.shadow.camera;
    if (Math.abs(sc.right - dynHalf) > 2.5) {
      sc.left = -dynHalf; sc.right = dynHalf; sc.top = dynHalf; sc.bottom = -dynHalf;
      sc.updateProjectionMatrix();
    }
    const c = this._shadowCenter.copy(carPos);
    if (camera) {
      camera.getWorldDirection(this._camFwd);
      this._camFwd.y = 0;
      if (this._camFwd.lengthSq() > 1e-6) c.addScaledVector(this._camFwd.normalize(), camH > 14 ? 0 : SHADOW_AHEAD);
    }
    const L = this.lightDir;
    const ax = this._shadowAxX.set(0, 1, 0).cross(L);
    if (ax.lengthSq() < 1e-8) ax.set(1, 0, 0);
    ax.normalize();
    const ay = this._shadowAxY.copy(L).cross(ax).normalize();
    const texel = (2 * dynHalf) / this.sun.shadow.mapSize.x;
    const px = c.dot(ax), py = c.dot(ay), pz = c.dot(L);
    c.copy(ax).multiplyScalar(Math.round(px / texel) * texel)
      .addScaledVector(ay, Math.round(py / texel) * texel)
      .addScaledVector(L, pz);
    this.sun.target.position.copy(c);
    this.sun.position.copy(c).addScaledVector(L, 180);

    const inNhaTrang = carPos.x > NT_WEST_LIMIT;
    if (this.city) this.city.update(inNhaTrang && camera ? camera.position : null, carPos);
    if (inNhaTrang && !paused) {
      if (this.city?.updateSignals) this.city.updateSignals(timeSec);
      if (this.tramHuongSquare) this.tramHuongSquare.update(timeSec);
      if (this.trafficNT) this.trafficNT.update(timeSec, carPos);
    }
    if (this.ntGroup) this.ntGroup.visible = inNhaTrang;
    if (this.otherRegion) this.otherRegion.visible = !inNhaTrang;
    if (this._osmAttrib === undefined) this._osmAttrib = typeof document !== 'undefined' ? document.getElementById('osm-attrib') : null;
    if (this._osmAttrib) this._osmAttrib.style.display = inNhaTrang ? '' : 'none';
  }
}
