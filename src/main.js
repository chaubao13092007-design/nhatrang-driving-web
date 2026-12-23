import './core/net.js'; // phải đứng đầu
import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { ViosVehicle } from './physics.js';
import { OpenWorldMap, OTHER_MAPS_OFFSET as OFS, NT_WEST_LIMIT } from './world.js';
import { LAYER_MAIN_ONLY } from './city_nt.js';
import { RealMirrorSystem } from './mirrors.js';
import { GraphicsQuality, PerfPanel, GFX_PRESETS } from './graphics.js';
import { FramePacer } from './frame_pacer.js';
import { DynamicResolution } from './dynamic_resolution.js';
import { DashCluster } from './cluster.js';
import { VehicleAudio } from './audio.js';
import { VehicleHUD } from './hud.js';
import { RobloxGamepadController, SteerController } from './gamepad.js';
import { CockpitHead } from './cockpitcam.js';
import { PostFX } from './postfx.js';
import { markReactive } from './taa_pass.js';
import { PlayerCharacter } from './character.js';
import { WeatherSystem } from './weather.js';
import { VehicleVFX } from './vfx_car.js';
import { GPSMinimap } from './minimap.js';
import { MissionManager } from './missions.js';
import { PlanarRoadReflection } from './road_reflection.js';
import { GpuTimer } from './gpu_timer.js';
import { assetUrl } from './core/asset_versions.js';
import { FeatureHost } from './core/features.js';
import { Keymap } from './core/keymap.js';
import './core/render_tweaks.js';
import { VIOS_SPEC } from './core/vehicle_spec.js';
import './features/index.js'; // các tính năng tự đăng ký khi nạp

// [MỚI khuôn thành phố] Nha Trang dựng 1:1 từ OSM, gốc (0,0) = tâm Tháp Trầm Hương. Điểm xuất phát lấy từ
// assets/data/nt_city.json (Trần Phú, làn phải chiều đi lên phía bắc, ~70 m phía nam tâm tháp); số dưới đây chỉ là dự phòng.
// 3 bản đồ còn lại đã dời nguyên khối OFS (xem world.js) nên cộng thêm độ dời đó.
const TELEPORTS = {
  nhatrang: { x: -29.12, y: 0.65, z: 69.8, yaw: 6.2, label: 'Đã dịch chuyển về Đường Trần Phú, trước Tháp Trầm Hương (Nha Trang)' },
  ga:       { x: -1375.84, y: 0.65, z: -908.55, yaw: 161.6, label: 'Đã dịch chuyển tới Đường Thái Nguyên, trước Ga Nha Trang (1936)' },
  chodam:   { x: -495.2, y: 0.65, z: -1546, yaw: -7, label: 'Đã dịch chuyển tới Chợ Đầm (đường Bến Chợ)' },
  haquang2: { x: -2539.65, y: 0.65, z: -503.40, yaw: -74.6, label: 'Đã dịch chuyển tới Đường Số 7, KĐT Hà Quang 2 (Lê Hồng Phong II)' },
  pass:     { x: -12000, y: 0, z: 12000, yaw: 0, label: 'Đã dịch chuyển tới chân đèo Khánh Lê' }, // toạ độ thật điền sau khi dựng khu đèo (features/mountain.js)
  honba:    { label: 'Đường lên Hòn Bà (ĐT.657K): 23 km, lên nhà bác sĩ Yersin ở 1.500 m' }, // nạp khi đi tới (features/mountain.js)
  dalat:    { label: 'Chợ đêm Đà Lạt — vòng xoay chợ, đường Nguyễn Thị Minh Khai' }, // nạp khi đi tới (features/dalat.js)
  hanoi:    { x: -53.26 + OFS.x, y: 0.72, z: -840.0 + OFS.z, yaw: 0, label: 'Đã dịch chuyển ra Cổng Thủ đô Hà Nội (Hồ Hoàn Kiếm & Ba Đình)' },
};

async function boot() {
  const statusEl = document.getElementById('loading-status');
  const barEl = document.getElementById('loading-bar');
  const overlayEl = document.getElementById('loading-overlay');
  const setProgress = (pct, msg) => {
    if (barEl) barEl.style.width = `${pct}%`;
    if (statusEl && msg) statusEl.textContent = msg;
  };

  try {
    setProgress(8, 'Đang khởi tạo WebAssembly Rapier3D...');
    await RAPIER.init();
    const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });

    // WebGL2 Renderer with AgX PBR Tone Mapping & Soft Shadows
    const container = document.getElementById('canvas-container');
    // Khử răng cưa của trình duyệt chỉ cần cho chế độ Thấp (các chế độ khác đã có TAA); bật thừa thì tốn băng thông bộ nhớ
    let lowGfx = false;
    try { lowGfx = localStorage.getItem('vios.gfx') === 'Thap'; } catch (_) { /* trình duyệt chặn lưu */ }
    const renderer = new THREE.WebGLRenderer({ antialias: lowGfx, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.toneMapping = THREE.AgXToneMapping; // tông màu như ảnh chụp; tương phản/độ tươi chỉnh trong postfx.js
    renderer.toneMappingExposure = 1.0; // [SỬA chân thật] phơi sáng thật đặt theo giờ trong world.js (setTimePreset)
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    // [MỚI khuôn thành phố] tầm nhìn xa 26 km (trước 3,2 km): Hòn Tre cách 6–14 km, núi quanh vịnh xa hơn. Độ chính xác
    // độ sâu gần như chỉ phụ thuộc mặt phẳng gần (0,12 m) nên không đổi.
    const camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.12, 26000);
    const postfx = new PostFX(renderer, scene, camera);
    const roadRefl = new PlanarRoadReflection(0.34);
    // [HIỆU NĂNG] camera chính thấy thêm lớp 1 (núi xa, phố rút gọn ở xa, cây công viên); gương và bóng đổ thì không
    camera.layers.enable(LAYER_MAIN_ONLY);

    window.addEventListener('resize', () => {
      camera.aspect = window.innerWidth / window.innerHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(window.innerWidth, window.innerHeight);
      postfx.setSize(window.innerWidth, window.innerHeight);
      roadRefl.setSize(window.innerWidth, window.innerHeight);
    });

    // Build World + Load GLBs (pass renderer for live PMREM Sky Environment Reflections!)
    const map = new OpenWorldMap(RAPIER, world, scene, renderer);
    await map.buildAll(setProgress);
    const ntSpawn = map.city && map.city.spawn;
    if (ntSpawn) Object.assign(TELEPORTS.nhatrang, { x: ntSpawn.x, y: ntSpawn.y, z: ntSpawn.z, yaw: ntSpawn.yaw });

    // Load Toyota Vios 1.5E MT GLB & Physics
    setProgress(97, 'Đang lắp ráp xe Toyota Vios 1.5E MT (số sàn 5 cấp)...');
    let car = new ViosVehicle(RAPIER, world, scene, VIOS_SPEC.config);
    const viosGltf = await map.loadGLB(VIOS_SPEC.model); // [SỬA chân thật] mô hình đã sửa pháp tuyến + biển số + Meshopt -noq + KTX2 UASTC
    car.attachGLB(viosGltf.scene);
    map.prepareAt(TELEPORTS.nhatrang.x, TELEPORTS.nhatrang.z); // [HIỆU NĂNG] nạp va chạm quanh điểm xuất phát trước khi đặt xe
    car.teleport(TELEPORTS.nhatrang.x, TELEPORTS.nhatrang.y, TELEPORTS.nhatrang.z, TELEPORTS.nhatrang.yaw);

    // [MỚI] Nhân vật 3D đi bộ quanh thành phố (GLB dựng từ Blender, 18 xương + Idle/Walk/Run/Jump)
    const player = new PlayerCharacter({ RAPIER, world, scene, car, map });
    await player.load(map.loader, assetUrl('./assets/models/player_char.glb')).catch((e) => console.warn('Character load error:', e));

    // [MỚI] Gương thật: hình phản chiếu vẽ thẳng lên 3 mặt kính gương gắn trên xe (không còn khung gương nổi)
    // Mắt người lái trong toạ độ mô hình xe = vị trí camera khoang lái bên dưới (-0.34, 1.19, -0.08) đổi trục.
    let mirrors = new RealMirrorSystem(renderer, scene, car, { eyeModel: VIOS_SPEC.eyeModel });
    // [MỚI chân thật vật liệu] nhựa đen / crôm / cao su / mâm / biển số tách vật liệu riêng (sau khi gương đã lấy mặt kính)
    car.applyRegionMaterials();
    // hộp bao xe trong toạ độ carGroup (gốc = trọng tâm): TAA dời điểm ảnh trong hộp theo xe nên thân xe không nhoè
    postfx.setDynamicObject(car.carGroup, new THREE.Box3(new THREE.Vector3(-1.02, 0.04 - car.comHeightOffset, -2.3), new THREE.Vector3(1.02, 1.56 - car.comHeightOffset, 2.3)));
    // [MỚI] Đồng hồ sống trên táp-lô (vòng tua, tốc độ, số, đèn báo)
    let dash = new DashCluster(car);
    let carName = 'Toyota Vios';
    // mắt người lái (toạ độ mô hình) và camera nắp ca-pô (toạ độ carGroup, y từ mặt đường) của xe đang lái
    let eyeModel = VIOS_SPEC.eyeModel, hoodAt = [0, 1.06, -1.18];
    const audio = new VehicleAudio();
    const hud = new VehicleHUD();
    hud.map = map;
    const weather = new WeatherSystem(scene, {
      onThunder: (delaySec, intensity) => {
        setTimeout(() => audio.playThunder(intensity), Math.max(0, delaySec * 1000));
      },
    });
    const vfx = new VehicleVFX(scene, car);
    for (const m of [weather.rainMat, weather.splashMat, vfx.smokeMat]) markReactive(m);
    const minimap = new GPSMinimap('minimap-canvas');
    if (map.city?.data) minimap.init(map.city.data, map.poiData || null);
    let missions = null;
    let features = null; // tạo sau khi mọi thứ sẵn sàng, xem cuối boot()
    // [HIỆU NĂNG] chế độ đồ hoạ Thấp/Vừa/Cao (nhớ lựa chọn) + bảng hiệu năng F3
    const elGfx = document.getElementById('gfx-select');
    const elGfxAuto = document.getElementById('btn-gfx-auto');
    let dynRes = null; // tự chỉnh độ phân giải, tạo sau khi có bộ đo GPU
    const gfx = new GraphicsQuality({
      renderer, map, mirrors,
      onChange: (name, reason) => {
        // [GHÉP] Hậu kỳ của Antigravity (postfx.js) đi theo chế độ đồ hoạ: Thấp = tắt hậu kỳ, Vừa = bloom + chỉnh màu,
        // Cao/Siêu thực = thêm GTAO (bóng góc khuất). Gộp làm một ô chọn duy nhất.
        const pq = { Thap: 'low', Vua: 'high', Cao: 'ultra', SieuThuc: 'max' }[name] || 'high';
        postfx.setQuality(pq);
        dynRes?.restart();
        postfx.renderScale = GFX_PRESETS[name].renderScale;
        postfx.setSize(window.innerWidth, window.innerHeight);
        features?.preset(name);
        if (elGfx && elGfx.value !== name) elGfx.value = name;
        if (reason) hud.showToast(`Đã tự hạ đồ hoạ xuống ${gfx.label} (${reason}) — chỉnh lại ở thanh trên`, 4200);
      },
    });
    if (elGfx) {
      elGfx.value = gfx.name;
      elGfx.addEventListener('change', (e) => {
        gfx.set(e.target.value);
        hud.showToast(`Đồ hoạ: ${gfx.label}`);
        e.target.blur(); // để phím lái không đổi lựa chọn trong ô chọn
      });
    }
    const updateGfxAutoBtn = () => {
      if (!elGfxAuto) return;
      elGfxAuto.textContent = `⚡ Tự hạ khi giật: ${gfx.auto ? 'BẬT' : 'TẮT'}`;
      elGfxAuto.classList.toggle('active', gfx.auto);
    };
    updateGfxAutoBtn();
    elGfxAuto?.addEventListener('click', () => { gfx.setAuto(!gfx.auto); dynRes.enabled = gfx.auto; if (!gfx.auto) { dynRes.restart(); postfx.setRenderScale(gfx.preset.renderScale); } updateGfxAutoBtn(); });
    const gpu = new GpuTimer(renderer);
    postfx.gpu = gpu;
    dynRes = new DynamicResolution(gpu, (k) => postfx.setRenderScale(gfx.preset.renderScale * k));
    dynRes.enabled = gfx.auto;
    gfx.dyn = dynRes;
    const pacer = new FramePacer(), elPace = document.getElementById('btn-pace');
    const paceText = () => { if (!elPace) return; elPace.textContent = pacer.enabled ? '🎞️ Khung hình: đều ~60 (mát máy)' : '🎞️ Khung hình: tối đa'; elPace.classList.toggle('active', pacer.enabled); };
    elPace?.addEventListener('click', () => { pacer.set(!pacer.enabled); paceText(); elPace.blur(); }); paceText();
    const elMb = document.getElementById('btn-mblur'), mbText = () => { if (elMb) { elMb.textContent = `💨 Nhoè chuyển động: ${postfx.motion.on ? 'bật' : 'tắt'}`; elMb.classList.toggle('active', postfx.motion.on); } };
    elMb?.addEventListener('click', () => { postfx.motion.set(!postfx.motion.on); mbText(); elMb.blur(); }); mbText();
    const perf = new PerfPanel({ renderer, mirrors, map, gfx, world, postfx, assets: map.assets, scene, gpu });
    // [MỚI khuôn thành phố] HUD: tên đường thật (OSM) khi ở Nha Trang; 3 bản đồ kia tính vùng theo toạ độ trước khi dời
    hud.otherOffset = OFS;
    hud.mountainAt = (p) => { const M = map.mountains?.find((m) => m.contains(p.x, p.z)); if (!M) return null; const q = M.f.near(p.x - M.off.x, p.z - M.off.z); return `${M.id === 'honba' ? 'ĐƯỜNG LÊN HÒN BÀ' : 'QL.27C • ĐÈO KHÁNH LÊ'} • KM ${(q.s / 1000).toFixed(1)}`; };
    hud.inNhaTrang = (p) => p.x > NT_WEST_LIMIT;
    hud.roadName = map.city ? map.city.nearestRoad : null;

    // Expose debug handle for automated browser verification & quick inspection
    // [SỬA chân thật] Đầu người lái có lò xo-giảm chấn, bù nghiêng chân trời, FOV nới theo tốc độ (cockpitcam.js)
    const head = new CockpitHead();
    let camMode = 'Chase'; // Cycles: Chase -> ChaseFar -> Hood -> Cockpit
    const setCamMode = (m) => {
      camMode = m;
      if (features) { features.ctx.camMode = m; features.cameraMode(m); }
      mouseYaw = 0; mousePitch = 0;
      camera.fov = (m === 'Cockpit' ? 60 : (m === 'Hood' ? 64 : 62)) + fovOffset;
      camera.updateProjectionMatrix();
      updateCamButton();
    };
    window.__SIM = { pacer, car, map, assets: map.assets, mirrors, dash, hud, postfx, TELEPORTS, head, gfx, perf, player, weather, vfx, minimap, roadRefl, setCamMode, get missions() { return missions; } };
    // Cho công cụ kiểm tra Parallax đọc cảnh 3D (không ảnh hưởng game)
    window.scene = scene; window.__renderer__ = renderer; window.__THREE_CAMERA__ = camera;

    // Input & Camera State
    const keymap = new Keymap({ isOnFoot: () => player.active });
    const keys = keymap.keys;
    let steerMode = 'Pad'; // 'Pad' = auto-return, 'Real' = hold-angle wheel (K)
    let steerModeChosen = false;
    let steerAngle = 0;
    // [MỚI vòng kiểm tra 1] Bàn phím không còn bật/tắt 0–100% tức thì: ga, phanh, côn nhấn/nhả dần như chân thật
    let kbThr = 0, kbBrk = 0, kbClu = 0;
    let padLowT = 0, padBA = false, padBAPeak = 0; // [MỚI vòng kiểm tra 5] hỗ trợ phanh gấp cho cò tay cầm
    const steerCtl = new SteerController(); // [SỬA chân thật] vô lăng ảo (tay cầm + phím), xem gamepad.js

    // [MỚI tay cầm] Xi-nhan như xe thật:
    //  - chạm D-pad trái/phải: nháy 3 lần rồi tự tắt (chuyển làn)
    //  - đang nháy 3 lần mà chạm lại cùng bên: giữ luôn; đang giữ mà chạm cùng bên: tắt; chạm bên kia: đổi bên
    //  - vô lăng quay quá 100° theo hướng xi-nhan rồi trả về dưới 20° thì xi-nhan tự tắt
    //  - đèn khẩn cấp là công tắc riêng, bấm xi-nhan không làm tắt nó
    const sig = { mode: 'off', armed: false };
    const setSignal = (dir, mode) => {
      const wasActive = car.hazard || car.turnSignal !== 0;
      car.turnSignal = dir;
      sig.mode = dir === 0 ? 'off' : mode;
      sig.armed = false;
      if (dir !== 0 && !car.hazard && (!wasActive || mode === 'lane')) car.blinkT0 = performance.now();
    };
    const signalTap = (dir) => {
      if (car.turnSignal === dir) setSignal(sig.mode === 'lane' ? dir : 0, 'latched');
      else setSignal(dir, 'lane');
      audio.playClick(true);
    };
    const signalToggle = (dir) => {
      setSignal(car.turnSignal === dir ? 0 : dir, 'latched');
      audio.playClick(true);
    };
    const toggleHazard = () => {
      car.hazard = !car.hazard;
      if (car.hazard && car.turnSignal === 0) car.blinkT0 = performance.now();
      audio.playClick(false);
      hud.showToast(car.hazard ? 'Đã bật đèn khẩn cấp (Hazard)' : 'Đã tắt đèn khẩn cấp');
    };
    let lastBlinkOn = false;
    const updateSignal = () => {
      // tiếng tích tắc rơ-le xi-nhan
      const lamps = car.signalLamps();
      const blinkOn = lamps.L || lamps.R;
      if (blinkOn !== lastBlinkOn) { lastBlinkOn = blinkOn; audio.playClick(blinkOn); }
      if (car.turnSignal === 0) return;
      if (sig.mode === 'lane' && performance.now() - car.blinkT0 >= 3 * 720 - 20) { setSignal(0, 'off'); return; }
      // góc vô lăng theo hướng xi-nhan (trái: góc lái dương)
      const wheelDeg = (car.steerAngle * 180 / Math.PI) * car.C.steeringRatio * -car.turnSignal;
      if (wheelDeg > 100) sig.armed = true;
      else if (sig.armed && wheelDeg < 20) setSignal(0, 'off');
    };
    const toggleHeadlight = () => {
      car.headlightsOn = !car.headlightsOn;
      audio.playClick(true);
    };
    const toggleHighBeam = () => {
      audio.playClick(false);
      if (!car.headlightsOn) {
        car.headlightsOn = true;
        car.highBeam = true;
        hud.showToast('Bật đèn, đang để chiếu xa (pha)');
        return;
      }
      car.highBeam = !car.highBeam;
      hud.showToast(car.highBeam ? 'Đèn chiếu xa (pha)' : 'Đèn chiếu gần (cốt)');
    };
    // [SỬA tay cầm vòng 2] nháy pha: sáng tối thiểu 0,15 s, giữ nút bao lâu thì sáng bấy lâu (xem vòng lặp chính)
    const flashHighBeam = () => {
      car.flashTimer = Math.max(car.flashTimer, 0.15);
      audio.playClick(false);
    };
    // [MỚI tay cầm vòng 2] Giữ D-pad trái/phải 0,3 s = xi-nhan giữ luôn (vẫn tự tắt khi trả lái); giữ tới 1 s thành đèn
    // khẩn cấp thì trả xi-nhan về như trước lúc giữ.
    let sigBeforeLatch = null;
    const latchTurnSignal = (dir) => {
      sigBeforeLatch = { dir: car.turnSignal, mode: sig.mode, armed: sig.armed };
      if (car.turnSignal !== dir || sig.mode !== 'latched') setSignal(dir, 'latched');
      audio.playClick(true);
    };
    const cancelSignalLatch = () => {
      if (!sigBeforeLatch) return;
      setSignal(sigBeforeLatch.dir, sigBeforeLatch.mode === 'off' ? 'latched' : sigBeforeLatch.mode);
      sig.armed = sigBeforeLatch.armed;
      sigBeforeLatch = null;
    };
    // [MỚI tay cầm vòng 2] Phanh tay: dưới ~10 km/h bấm = kéo/nhả và khoá lại (cần phanh tay có lẫy);
    // nhanh hơn thì chỉ phanh khi đang giữ nút, buông là nhả — trừ khi xe đã gần dừng hẳn lúc buông (thì để kéo luôn).
    let pbMomentary = false;
    const parkingBrakePress = () => {
      if (Math.abs(car.speedMS) > 2.8) {
        car.parkingBrake = true;
        pbMomentary = true;
        audio.playClick(true);
        return;
      }
      pbMomentary = false;
      car.parkingBrake = !car.parkingBrake;
      audio.playClick(true);
      hud.showToast(car.parkingBrake ? 'Đã kéo phanh tay (P)' : 'Đã nhả phanh tay');
    };
    const parkingBrakeRelease = () => {
      if (!pbMomentary) return;
      pbMomentary = false;
      if (Math.abs(car.speedMS) < 0.5) {
        hud.showToast('Đã kéo phanh tay (P)');
        return;
      }
      car.parkingBrake = false;
    };
    // Sang số: kêu "cạch" khi vào được; số sàn mà không vào được thì kêu rột rột (nghiến bánh răng)
    const shiftResult = (ok) => {
      if (car.C.dct && ok) return; // tiếng sang số của ly hợp kép phát theo car.shiftSeq
      if (ok) audio.playShiftClunk();
      else if (car.transmission === 'Manual') { audio.playGrind(); gamepad?.pulseGrind?.(); }
    };
    const approach = (v, target, rate) => v + THREE.MathUtils.clamp(target - v, -rate, rate);
    let mouseYaw = 0;
    let mousePitch = 0;
    let lookPitch = 0;
    let fovOffset = 0;
    let rmbDown = false;
    let lmbDown = false;
    let charOrbitDx = 0;
    let charOrbitDy = 0;
    let charJumpQueued = false;
    let gpJumpPrev = false;
    let gpEnterPrev = false;
    let cockpitTipShown = false;

    const elBtnMode = document.getElementById('btn-mode');
    const elBtnCam = document.getElementById('btn-cam');
    const elBtnDrawer = document.getElementById('btn-drawer');
    const elQuickDrawer = document.getElementById('quick-drawer');
    const elBtnTrans = document.getElementById('btn-trans');
    const elBtnAutoClutch = document.getElementById('btn-autoclutch');
    const elBtnMirrors = document.getElementById('btn-mirrors');
    const elBtnHelp = document.getElementById('btn-help');
    const elHelpPanel = document.getElementById('help-panel');
    const elGpBadge = document.getElementById('gp-badge');

    const CAM_LABELS = {
      Chase: '🎥 Sau xe (V)',
      ChaseFar: '🎥 Xa điện ảnh (V)',
      Hood: '🎥 Nắp ca-pô (V)',
      Cockpit: '🎥 Khoang lái (V)',
    };
    const updateCamButton = () => {
      document.body.classList.toggle('cockpit-view', camMode === 'Cockpit');
      if (elBtnCam) elBtnCam.textContent = CAM_LABELS[camMode] || '🎥 Góc nhìn (V)';
    };
    updateCamButton();

    const syncModeUi = () => {
      document.body.classList.toggle('on-foot', player.active);
      if (elBtnMode) {
        elBtnMode.textContent = player.active ? '🚗 Lên xe (P)' : '🚶 Đi bộ (P)';
        elBtnMode.classList.toggle('active', player.active);
      }
    };
    const leaveOnFoot = (force = false) => {
      const res = player.exitOnFoot({ force });
      if (!res.ok) {
        hud.showToast(res.msg, 3600);
        return false;
      }
      kbThr = 0; kbBrk = 0; kbClu = 0;
      syncModeUi();
      snapChaseCam();
      return true;
    };
    const toggleOnFoot = () => {
      if (player.active) {
        if (leaveOnFoot(false)) hud.showToast(`Đã lên xe ${carName}`);
      } else {
        const res = player.enterOnFoot();
        if (!res.ok) {
          hud.showToast(res.msg, 3200);
          return;
        }
        syncModeUi();
        hud.showToast('Đã xuống xe — WASD đi • Shift chạy • Space nhảy • Kéo chuột xoay • P lên xe', 4200);
      }
    };
    syncModeUi();

    const toggleCam = () => {
      if (player.active) {
        player.firstPerson = !player.firstPerson;
        hud.showToast(player.firstPerson ? 'Góc nhìn đi bộ: Thứ nhất' : 'Góc nhìn đi bộ: Thứ ba');
        return;
      }
      const order = ['Chase', 'ChaseFar', 'Hood', 'Cockpit'];
      const next = order[(order.indexOf(camMode) + 1) % order.length];
      setCamMode(next);
      if (next === 'Cockpit' && !cockpitTipShown) {
        cockpitTipShown = true;
        hud.showToast('Đồng hồ nằm trên táp-lô sau vô lăng • N: hiện bảng phụ • , / . : nhìn gương cửa', 4200);
      }
    };

    const toggleTrans = () => {
      // ly hợp kép: đổi giữa D tự động và sang số tay lúc nào cũng được, giữ nguyên số đang đi
      if (car.C.dct) {
        if (car.transmission === 'Auto') {
          car.gear = car.selector === 'D' ? Math.max(1, car.gear) : car.selector === 'R' ? -1 : 0;
          car.transmission = 'Manual';
        } else {
          car.selector = car.gear < 0 ? 'R' : car.gear === 0 ? 'N' : 'D';
          car.gear = Math.max(1, car.gear);
          car.transmission = 'Auto';
        }
        syncTransUi();
        hud.showToast(car.transmission === 'Manual' ? 'Ly hợp kép: sang số TAY (E/Q hoặc nút lên/xuống số)' : 'Ly hợp kép: D tự động (E/Q đổi P-R-N-D)', 3200);
        return;
      }
      if (Math.abs(car.speedMS) > 0.8) {
        hud.showToast('Dừng hẳn xe rồi mới đổi kiểu hộp số!');
        return;
      }
      car.transmission = car.transmission === 'Manual' ? 'Auto' : 'Manual';
      car.gear = car.transmission === 'Manual' ? 0 : 1;
      car.selector = 'D';
      syncTransUi();
      hud.showToast(car.transmission === 'Manual' ? 'Đã chuyển sang Hộp số SÀN 5 cấp (có côn)' : 'Đã chuyển sang Hộp số TỰ ĐỘNG (AT)');
    };

    const syncTransUi = () => {
      const manual = car.transmission === 'Manual';
      if (elBtnTrans) {
        elBtnTrans.textContent = car.C.dct
          ? `⚙️ ${car.C.gears.length} cấp tự động: ${manual ? 'TAY' : 'D'} (M/X)`
          : (manual ? '⚙️ Số sàn 5MT (M/X)' : '⚙️ Số tự động AT (M/X)');
        elBtnTrans.classList.toggle('active', manual);
      }
    };

    const toggleAutoClutch = () => {
      if (car.C.dct) { hud.showToast('Xe ly hợp kép không có bàn đạp côn'); return; }
      car.autoClutch = !car.autoClutch;
      if (elBtnAutoClutch) {
        elBtnAutoClutch.textContent = `🦶 Hỗ trợ côn: ${car.autoClutch ? 'BẬT' : 'TẮT'} (U)`;
        elBtnAutoClutch.classList.toggle('active', car.autoClutch);
      }
      hud.showToast(car.autoClutch ? 'Đã BẬT hỗ trợ tự động đỡ côn' : 'Đã TẮT hỗ trợ côn — dùng côn thật 100%');
    };

    // [SỬA] Góc quay hiện tại của xe (độ), dùng cho cứu xe và nhớ vị trí an toàn
    const carYawDeg = () => {
      const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(car.carGroup.quaternion);
      return THREE.MathUtils.radToDeg(Math.atan2(-fwd.x, -fwd.z));
    };
    // [SỬA] Vị trí an toàn gần nhất (xe đứng thẳng, ít nhất 3 bánh chạm đường).
    // Rơi khỏi đèo/ra khỏi bản đồ thì xe được đưa về đây thay vì rơi mãi.
    const safePose = { x: 0, y: 0, z: 0, yaw: 0, timer: 0 };
    const rememberSafePose = (x, y, z, yaw) => {
      safePose.x = x; safePose.y = y; safePose.z = z; safePose.yaw = yaw;
    };
    rememberSafePose(TELEPORTS.nhatrang.x, TELEPORTS.nhatrang.y, TELEPORTS.nhatrang.z, TELEPORTS.nhatrang.yaw);
    const snapChaseCam = () => {
      chaseCamPos.copy(car.carGroup.position).add(new THREE.Vector3(0, 2.3, 6.5).applyQuaternion(car.carGroup.quaternion));
    };
    const teleportTo = (tp, silent = false) => {
      const target = typeof tp === 'string' ? TELEPORTS[tp] : tp;
      if (!target) return;
      if (target.load) return void target.load().then(() => teleportTo(target, silent), (e) => { console.warn(e); hud.showToast('Không nạp được khu này, kiểm tra mạng rồi thử lại'); });
      if (player.active) leaveOnFoot(true);
      map.prepareAt(target.x, target.z); // [HIỆU NĂNG] nạp ô đích (va chạm + lưới gần) trước khi đặt xe để xe không rơi
      car.teleport(target.x, target.y, target.z, target.yaw);
      rememberSafePose(target.x, target.y, target.z, target.yaw);
      snapChaseCam();
      if (!silent) hud.showToast(target.label);
    };
    missions = new MissionManager({ scene, car, map, hud, minimap, audio, teleportTo });
    document.getElementById('btn-mode-taxi')?.addEventListener('click', () => { audio.init(); missions.start('taxi'); document.getElementById('quick-drawer')?.classList.add('hidden'); });
    document.getElementById('btn-mode-b2')?.addEventListener('click', () => { audio.init(); missions.start('b2'); document.getElementById('quick-drawer')?.classList.add('hidden'); });
    document.getElementById('btn-mode-pass')?.addEventListener('click', () => { audio.init(); missions.start('timeattack'); document.getElementById('quick-drawer')?.classList.add('hidden'); });
    document.getElementById('btn-mode-free')?.addEventListener('click', () => { missions.stop('🛣️ Đã chuyển sang chế độ Lái tự do'); document.getElementById('quick-drawer')?.classList.add('hidden'); });
    document.getElementById('btn-mission-stop')?.addEventListener('click', () => { missions.stop('Đã huỷ nhiệm vụ'); });
    const backToSafePose = (msg) => {
      map.prepareAt(safePose.x, safePose.z);
      car.teleport(safePose.x, safePose.y + 1.0, safePose.z, safePose.yaw);
      snapChaseCam();
      hud.showToast(msg);
    };

    const resetCarInPlace = () => {
      if (player.active) {
        leaveOnFoot(true);
        hud.showToast(`Đã quay về ghế lái ${carName}`);
        return;
      }
      const p = car.carGroup.position;
      const anyGrounded = car.wheels.some((w) => w.grounded);
      const falling = car.body.linvel().y < -3;
      // Đang rơi giữa không trung (không bánh nào chạm đất) thì đưa về chỗ an toàn
      if (!anyGrounded && (falling || p.y < safePose.y - 4)) {
        backToSafePose('Đã đưa xe về đoạn đường an toàn gần nhất');
        return;
      }
      car.teleport(p.x, p.y + 1.2, p.z, carYawDeg());
      hud.showToast('Đã đặt lại xe trên mặt đường');
    };

    // Exact 1:1 Roblox Studio Gamepad Controller (CarClient.client.lua)
    const gamepad = new RobloxGamepadController({
      onConnect: (gp) => {
        if (!steerModeChosen) steerMode = 'Pad';
        car.ctl = 'pad';
        if (!car.C.dct && car.message.startsWith('Máy đã nổ sẵn')) car.say('Máy đã nổ sẵn (số N) — Kéo cần phải xuống (côn) + bấm nút lên số để vào số 1!');
        if (elGpBadge) {
          elGpBadge.textContent = '🎮 Tay cầm: ĐÃ KẾT NỐI';
          elGpBadge.classList.add('active');
        }
        hud.showToast(`🎮 Đã kết nối tay cầm (${gp.id.slice(0, 26)}) — Nút chuẩn Roblox!`);
      },
      onDisconnect: () => {
        if (elGpBadge) {
          elGpBadge.textContent = '🎮 Tay cầm: Chưa cắm';
          elGpBadge.classList.remove('active');
        }
        hud.showToast('Đã ngắt kết nối tay cầm');
      },
      shiftUp: (clutchSeen) => {
        audio.init();
        shiftResult(car.shiftUp(clutchSeen));
      },
      shiftDown: (clutchSeen) => {
        audio.init();
        shiftResult(car.shiftDown(clutchSeen));
      },
      shiftNeutral: (clutchSeen) => {
        audio.init();
        if (car.transmission === 'Manual' && car.gear === 0) return;
        shiftResult(car.toNeutral(clutchSeen));
      },
      parkingBrakePress: () => {
        audio.init();
        parkingBrakePress();
      },
      parkingBrakeRelease: () => parkingBrakeRelease(),
      latchTurnSignal: (dir) => {
        audio.init();
        latchTurnSignal(dir);
      },
      cancelSignalLatch: () => cancelSignalLatch(),
      layoutChanged: (n) => document.body.classList.toggle('pad-layout-2', n === 2),
      toggleCam: () => {
        audio.init();
        toggleCam();
      },
      toggleTCS: () => {
        car.tcs = !car.tcs;
        audio.playClick(true);
        hud.showToast(`TRC + VSC (chống trượt bánh + cân bằng điện tử): ${car.tcs ? 'BẬT' : 'TẮT'}`);
      },
      toggleHeadlight: () => {
        audio.init();
        toggleHeadlight();
      },
      toggleHighBeam: () => {
        audio.init();
        toggleHighBeam();
      },
      flashHighBeam: () => {
        audio.init();
        flashHighBeam();
      },
      toggleTrans: () => {
        audio.init();
        toggleTrans();
      },
      toggleHelp: () => elHelpPanel?.classList.toggle('hidden'),
      toggleAutoClutch: () => toggleAutoClutch(),
      resetCar: () => resetCarInPlace(),
      toggleTurnSignal: (dir) => {
        audio.init();
        signalTap(dir);
      },
      toggleHazard: () => {
        audio.init();
        toggleHazard();
      },
      playClick: (hi) => audio.playClick(hi),
      // View + D-pad: chạy đúng việc của phím X / Y
      wiper: () => keymap.downFns.get('wiper')?.(),
      garage: () => keymap.downFns.get('garage')?.(),
      rewind: (on) => { if (on) features?.ctx.replay?.startRewind(); else features?.ctx.replay?.endRewind(); },
      replay: () => features?.ctx.replay?.openViewer(),
      window: () => features?.ctx.cabinWindow?.toggle(false),
      say: (msg) => hud.showToast(msg),
    });

    document.body.classList.toggle('pad-layout-2', gamepad.layout === 2);

    // Bảng phím nằm ở core/keymap.js; ở đây chỉ gắn việc cần làm cho từng hành động
    window.addEventListener('keydown', () => audio.init()); // trình duyệt chỉ cho phát tiếng sau thao tác đầu tiên
    keymap.on('perf', () => perf.toggle());
    keymap.on('on-foot', toggleOnFoot);
    keymap.on('help', () => elHelpPanel?.classList.toggle('hidden'));
    for (const id of ['nhatrang', 'pass', 'dalat', 'hanoi', 'ga', 'haquang2', 'honba', 'chodam']) keymap.on(`tp-${id}`, () => teleportTo(TELEPORTS[id]));
    keymap.on('camera', toggleCam);
    keymap.on('reset', resetCarInPlace);
    keymap.on('jump', () => { charJumpQueued = true; });
    keymap.on('parking-brake', parkingBrakePress, parkingBrakeRelease);
    keymap.on('shift-up', () => shiftResult(car.shiftUp()));
    keymap.on('shift-down', () => shiftResult(car.shiftDown()));
    keymap.on('transmission', toggleTrans);
    keymap.on('auto-clutch', toggleAutoClutch);
    keymap.on('steer-mode', () => {
      steerMode = steerMode === 'Real' ? 'Pad' : 'Real';
      steerModeChosen = true;
      hud.showToast(steerMode === 'Real' ? 'Vô lăng XOAY: giữ = xoay, buông = giữ góc' : 'Vô lăng TAY CẦM: buông = tự về giữa');
    });
    keymap.on('tcs', () => {
      car.tcs = !car.tcs;
      hud.showToast(`TRC + VSC: ${car.tcs ? 'BẬT' : 'TẮT'}`);
    });
    keymap.on('abs', () => {
      car.abs = !car.abs;
      hud.showToast(`ABS: ${car.abs ? 'BẬT' : 'TẮT'}`);
    });
    const changeFov = (step) => {
      fovOffset = THREE.MathUtils.clamp(fovOffset + step, -20, 25);
      camera.fov = (camMode === 'Cockpit' ? 60 : 62) + fovOffset;
      camera.updateProjectionMatrix();
      hud.showToast(`Góc nhìn FOV: ${Math.round(camera.fov)}°`);
    };
    keymap.on('fov-down', () => changeFov(-5));
    keymap.on('fov-up', () => changeFov(5));
    keymap.on('headlight', toggleHeadlight);
    keymap.on('high-beam', toggleHighBeam);
    keymap.on('flash', flashHighBeam); // giữ F thì sáng pha liên tục (xem vòng lặp chính)
    keymap.on('signal-left', () => signalToggle(-1));
    keymap.on('signal-right', () => signalToggle(1));
    keymap.on('hazard', toggleHazard);
    keymap.on('hud-panel', () => {
      const forced = document.body.classList.toggle('hud-forced');
      if (camMode === 'Cockpit') hud.showToast(forced ? 'Đã hiện bảng đồng hồ phụ' : 'Đã ẩn bảng đồng hồ phụ (xem đồng hồ trên táp-lô)');
    });
    keymap.attach(window);

    // [MỚI] Không rê chuột 4 giây thì thanh nút trên cùng mờ đi cho màn hình gọn như đang lái thật
    let idleTimer = 0;
    const wakeUi = () => {
      document.body.classList.remove('ui-idle');
      clearTimeout(idleTimer);
      idleTimer = setTimeout(() => document.body.classList.add('ui-idle'), 4000);
    };
    window.addEventListener('mousemove', wakeUi);
    window.addEventListener('mousedown', wakeUi);
    wakeUi();

    // Mouse Free-Look (Right-Mouse drag while driving; Left or Right drag while walking)
    renderer.domElement.addEventListener('contextmenu', (e) => e.preventDefault());
    renderer.domElement.addEventListener('mousedown', (e) => {
      audio.init();
      if (e.button === 0) lmbDown = true;
    });
    window.addEventListener('mousedown', (e) => {
      audio.init();
      if (e.button === 2) rmbDown = true;
    });
    window.addEventListener('mouseup', (e) => {
      if (e.button === 0) lmbDown = false;
      if (e.button === 2) rmbDown = false;
    });
    window.addEventListener('mousemove', (e) => {
      if (player.active && (lmbDown || rmbDown)) {
        charOrbitDx += e.movementX * 0.0065;
        charOrbitDy += e.movementY * 0.20;
        return;
      }
      if (!rmbDown) return;
      mouseYaw = THREE.MathUtils.clamp(mouseYaw - e.movementX * 0.28, -110, 110);
      mousePitch = THREE.MathUtils.clamp(mousePitch - e.movementY * 0.22, -35, 35);
    });

    // UI Button Handlers
    document.querySelectorAll('.tp-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        audio.init();
        const key = btn.dataset.tp;
        const tp = TELEPORTS[key];
        if (tp) teleportTo(tp);
      });
    });

    if (elBtnMode) elBtnMode.addEventListener('click', toggleOnFoot);
    if (elBtnCam) elBtnCam.addEventListener('click', toggleCam);
    if (elBtnDrawer && elQuickDrawer) {
      elBtnDrawer.addEventListener('click', () => {
        const open = !elQuickDrawer.classList.toggle('hidden');
        elBtnDrawer.classList.toggle('active', open);
      });
    }
    if (elBtnTrans) elBtnTrans.addEventListener('click', toggleTrans);
    if (elBtnAutoClutch) elBtnAutoClutch.addEventListener('click', toggleAutoClutch);
    if (elBtnMirrors) {
      elBtnMirrors.addEventListener('click', () => {
        const next = !mirrors.enabled;
        mirrors.setEnabled(next);
        elBtnMirrors.classList.toggle('active', next);
        elBtnMirrors.textContent = `🪞 Gương phản chiếu: ${next ? 'BẬT' : 'TẮT'}`;
      });
    }
    if (elBtnHelp && elHelpPanel) {
      elBtnHelp.addEventListener('click', () => elHelpPanel.classList.toggle('hidden'));
      document.getElementById('btn-close-help')?.addEventListener('click', () => elHelpPanel.classList.add('hidden'));
    }
    document.getElementById('btn-ignition')?.addEventListener('click', () => {
      audio.init();
      car.toggleIgnition();
    });
    document.getElementById('btn-handbrake')?.addEventListener('click', () => {
      audio.init();
      car.parkingBrake = !car.parkingBrake;
    });
    let autoTimeCycle = false;
    let cycleHour = 17.5;
    const cycleOrder = ['dawn', 'noon', 'sunset', 'night'];
    let lastCycleSlot = '';
    document.getElementById('time-select')?.addEventListener('change', (e) => {
      const mode = e.target.value;
      if (mode === 'auto') {
        autoTimeCycle = true;
        hud.showToast('⏱️ Đã bật chu kỳ Ngày/Đêm tự động (mỗi ~2 phút = 1 ngày)', 3200);
      } else {
        autoTimeCycle = false;
        const isNight = map.setTimePreset(mode);
        postfx.setTimeProfile(mode);
        car.headlightsOn = isNight;
      }
      e.target.blur();
    });
    document.getElementById('weather-select')?.addEventListener('change', (e) => {
      const wm = e.target.value;
      const wp = weather.setMode(wm);
      hud.showToast(`Thời tiết: ${wp.label}`, 2400);
      if (wm === 'rain' || wm === 'storm') car.headlightsOn = true;
      e.target.blur();
    });

    // Các tính năng cắm thêm (src/features/) dùng chung hộp đồ nghề này
    const ctx = {
      THREE, RAPIER, world, scene, camera, renderer, postfx, map, car, player, mirrors, dash, audio, hud, weather, vfx,
      minimap, missions, gfx, head, keymap, gamepad, spec: VIOS_SPEC, cityWestLimit: NT_WEST_LIMIT, teleportTo, teleports: TELEPORTS,
      camMode, paused: false, freeze: null, hour: null, seat: { x: 0, y: 0, z: 0, fov: 60 }, frame: 0, time: 0, speedKmh: 0, surface: 'asphalt', input: {},
    };
    // Đổi sang xe khác đã dựng sẵn (features/garage.js): mọi nơi giữ tham chiếu xe được trỏ lại ở đây
    ctx.useVehicle = (e) => {
      car = e.car; mirrors = e.mirrors; dash = e.dash; carName = e.name; eyeModel = e.eye; hoodAt = e.hood;
      gfx.mirrors = perf.mirrors = mirrors;
      gfx.glassMesh = e.id === 'vios' ? viosGlass.mesh : null;
      mirrors.setQuality({ far: gfx.preset.mirrorFar, maxBudget: gfx.preset.mirrorBudget, rtScale: gfx.preset.mirrorScale, samples: gfx.preset.mirrorSamples });
      if (gfx.glassMesh && gfx.glassLite) gfx.glassMesh.material = gfx.preset.realGlass ? gfx.glassReal : gfx.glassLite;
      if (elBtnMirrors) mirrors.setEnabled(elBtnMirrors.classList.contains('active'));
      missions.stop();
      missions.car = player.car = car;
      missions._lastCrashSeq = car.crashSeq || 0;
      lastCrashSeqFX = car.crashSeq || 0;
      vfx.setCar(car);
      head.reset?.();
      postfx.setDynamicObject(car.carGroup, e.taaBox);
      audio.setEngine(e.spec.engineSound || 'vios');
      Object.assign(ctx, { car, spec: e.spec, mirrors, dash });
      Object.assign(window.__SIM, { car, mirrors, dash });
      syncTransUi();
      car.syncVisuals();
      rememberSafePose(car.carGroup.position.x, car.carGroup.position.y, car.carGroup.position.z, carYawDeg());
      snapChaseCam();
      features?.vehicle(car);
    };
    // Móc cho tua lại / xem lại (features/replay.js): ctx.freeze = { frame(dt) } thì vật lý đứng yên, frame() tự đặt xe
    ctx.setSteer = (a) => { steerAngle = steerCtl.angle = a; };
    ctx.syncTransUi = () => syncTransUi();
    const viosGlass = { mesh: mirrors.windowMesh };
    features = new FeatureHost(ctx);
    ctx.features = features;
    await features.initAll();
    features.preset(gfx.name);
    window.__SIM.features = features; window.__SIM.keymap = keymap;

    // Biên dịch sẵn hiệu ứng ngay ở màn hình nạp (card làm song song), để lúc vào lái không bị khựng từng nhịp
    setProgress(98, 'Đang chuẩn bị hiệu ứng cho card đồ hoạ (lần đầu có thể mất vài chục giây)...');
    await postfx.precompile(45000);

    // Main Fixed-Timestep Physics (120 Hz) + Render Loop
    const FIXED_DT = 1 / 120;
    world.timestep = FIXED_DT;
    let accumulator = 0;
    let lastTime = performance.now();
    const chaseCamPos = car.carGroup.position.clone().add(
      new THREE.Vector3(0, 2.3, 6.5).applyQuaternion(car.carGroup.quaternion)
    );
    const chaseLookAt = new THREE.Vector3();
    let chaseSlope = 0; const _chaseF = new THREE.Vector3(), _chaseQ = new THREE.Quaternion(), _chaseE = new THREE.Euler();
    ctx.moveChaseCam = (x, y, z) => { chaseCamPos.x += x; chaseCamPos.y += y; chaseCamPos.z += z; };
    let prevCarVel = new THREE.Vector3();
    let smoothLongG = 0, smoothLatG = 0;
    let impactPulse = 0, lastCrashSeqFX = car.crashSeq || 0;
    let introTimer = 0; // 1.6 s cinematic opening sweep behind Vios on Trần Phú
    const _chaseRay = new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 1 });
    const _rayDir = new THREE.Vector3();

    function animate(now) {
      requestAnimationFrame(animate);
      if (!pacer.due(now)) return;
      const frameDt = THREE.MathUtils.clamp((now - lastTime) / 1000, 0, 0.05); // [SỬA] khung đầu có thể ra số âm → chớp giả lúc vào game
      lastTime = now;
      // Photo Mode (features/photo_mode.js) đóng băng cả thế giới và tự vẽ
      if (typeof ctx.freeze === 'function') { ctx.freeze(frameDt); return; } // chụp ảnh: tự vẽ

      // Poll Roblox-identical Gamepad + Keyboard inputs (isolated while on foot)
      let gp = { connected: false, throttle: 0, brake: 0, brakeRaw: 0, clutch: 0, steer: 0, horn: false, ignitionHeld: false, targetLookYaw: null, flashHeld: false };
      let charFwd = 0, charRight = 0, charSprint = false, charJump = charJumpQueued;
      charJumpQueued = false;
      if (player.active) {
        charFwd = ((keys['KeyW'] || keys['ArrowUp']) ? 1 : 0) - ((keys['KeyS'] || keys['ArrowDown']) ? 1 : 0);
        charRight = ((keys['KeyD'] || keys['ArrowRight']) ? 1 : 0) - ((keys['KeyA'] || keys['ArrowLeft']) ? 1 : 0);
        charSprint = !!(keys['ShiftLeft'] || keys['ShiftRight']);
        const keyOrbit = ((keys['Comma'] ? -1 : 0) + (keys['Period'] ? 1 : 0)) * 2.0 * frameDt;
        charOrbitDx += keyOrbit;
        const rawPads = navigator.getGamepads ? navigator.getGamepads() : [];
        const rawGp = Array.from(rawPads).find((p) => p && p.connected);
        if (rawGp) {
          const dz = (v) => (Math.abs(v) < 0.12 ? 0 : v);
          charRight += dz(rawGp.axes[0] || 0);
          charFwd += -dz(rawGp.axes[1] || 0);
          charOrbitDx += dz(rawGp.axes[2] || 0) * 2.5 * frameDt;
          charOrbitDy += dz(rawGp.axes[3] || 0) * 95 * frameDt;
          if (rawGp.buttons[4]?.pressed || rawGp.buttons[5]?.pressed) charSprint = true;
          const jumpBtn = !!rawGp.buttons[0]?.pressed;
          if (jumpBtn && !gpJumpPrev) charJump = true;
          gpJumpPrev = jumpBtn;
          const enterBtn = !!rawGp.buttons[1]?.pressed || !!rawGp.buttons[8]?.pressed;
          if (enterBtn && !gpEnterPrev) toggleOnFoot();
          gpEnterPrev = enterBtn;
        } else {
          gpJumpPrev = false;
          gpEnterPrev = false;
        }
      } else {
        gp = gamepad.poll(frameDt, car);
        car.ctl = gp.connected ? 'pad' : 'kb';
        if (gp.connected && elGpBadge && !elGpBadge.classList.contains('active')) {
          elGpBadge.textContent = '🎮 Tay cầm: ĐÃ KẾT NỐI';
          elGpBadge.classList.add('active');
        }
      }

      // [SỬA vòng kiểm tra 1] Giữ W: ga lên hết trong ~0,4 s (nhả ra về 0 trong ~0,2 s).
      // [SỬA vòng kiểm tra 3, 4] Giữ S: phanh tăng 2 nấc: 0,2 s đầu chỉ tới 20% (chạm nhẹ S là rà phanh ~0,3 g), giữ tiếp thì
      // 0,15 s sau là phanh hết cỡ như xe có hỗ trợ phanh gấp (BA). Tay cầm vẫn phanh theo độ bóp cò. Nhả Shift: côn nhả nhanh tới điểm bắt đầu ăn, đi chậm qua đoạn ăn côn
      // rồi nhả hết (~0,9 s) - như người lái nhả côn đều chân, nên vào số 1 không ga xe vẫn bò, không chết máy.
      const thrKey = !player.active && (keys['KeyW'] || keys['ArrowUp']) ? 1 : 0;
      const brkKey = !player.active && (keys['KeyS'] || keys['ArrowDown']) ? 1 : 0;
      const cluKey = !player.active && (keys['ShiftLeft'] || keys['ShiftRight']) ? 1 : 0;
      kbThr = approach(kbThr, thrKey, frameDt / (thrKey > kbThr ? 0.4 : 0.2));
      if (brkKey > kbBrk) kbBrk = Math.min(1, kbBrk + frameDt * (kbBrk < 0.2 ? 0.2 / 0.2 : 0.8 / 0.15));
      else kbBrk = approach(kbBrk, brkKey, frameDt / 0.15);
      if (cluKey) {
        kbClu = approach(kbClu, 1, frameDt / 0.12); // đạp côn xuống nhanh
      } else {
        const biteEnd = car.C.clutchBiteEnd; // côn bắt đầu ăn
        const slowUntil = car.C.clutchBiteStart + 0.12; // qua gần hết đoạn ăn côn thì nhả nhanh lại
        const rate = kbClu > biteEnd ? 3.2 : kbClu > slowUntil ? 0.4 : 3.0;
        kbClu = Math.max(0, kbClu - rate * frameDt);
      }
      const thr = player.active ? 0 : Math.max(kbThr, gp.throttle);
      // [MỚI vòng kiểm tra 5] Hỗ trợ phanh gấp (BA) cho tay cầm: bóp cò từ gần 0 lên quá 70% trong ≤0,15 s thì xe hiểu là
      // phanh gấp và phanh hết cỡ, tới khi nhả cò xuống dưới 30%. Bóp từ từ như phanh thường thì không bao giờ kích hoạt.
      // [SỬA tay cầm] Đo theo vị trí cò thật (trước khi uốn cong): bóp từ gần 0 lên ≥90% trong ≤0,08 s mới là phanh gấp.
      // [SỬA tay cầm vòng 3] Như BA của Toyota: nới cò (xuống dưới 80% mức bóp cao nhất) là thôi phanh hết cỡ ngay.
      if (gp.brakeRaw < 0.1) { padLowT = 0; padBA = false; } else padLowT += frameDt;
      if (!padBA && gp.brakeRaw >= 0.9 && padLowT <= 0.08) { padBA = true; padBAPeak = gp.brakeRaw; }
      if (padBA) {
        padBAPeak = Math.max(padBAPeak, gp.brakeRaw);
        if (gp.brakeRaw < 0.8 * padBAPeak) padBA = false;
      }
      const brk = player.active ? 0 : Math.max(kbBrk, padBA ? 1 : gp.brake);
      const clu = player.active ? 0 : Math.max(kbClu, gp.clutch);
      const kbSteer = !player.active ? (((keys['KeyA'] || keys['ArrowLeft']) ? 1 : 0) - ((keys['KeyD'] || keys['ArrowRight']) ? 1 : 0)) : 0;
      const strCmd = Math.abs(gp.steer) > Math.abs(kbSteer) ? gp.steer : kbSteer;
      const horn = !player.active && (!!keys['KeyG'] || gp.horn);
      const ignitionHeld = !player.active && (!!keys['KeyI'] || gp.ignitionHeld);

      // Head look: Right-stick mirror detents (38/56 deg) + Rear Look (-172 deg) + Keyboard , / . + Right-Mouse drag
      if (!rmbDown) {
        mouseYaw += THREE.MathUtils.clamp(-mouseYaw, -260 * frameDt, 260 * frameDt);
        mousePitch += THREE.MathUtils.clamp(-mousePitch, -200 * frameDt, 200 * frameDt);
      }
      const keyLook = (keys['Comma'] ? 82 : 0) - (keys['Period'] ? 82 : 0);
      const targetLookYaw = gp.targetLookYaw !== null ? gp.targetLookYaw : (keyLook !== 0 ? keyLook : mouseYaw);
      const smoothLookYaw = gamepad.stepLookYaw(frameDt, targetLookYaw);
      lookPitch += (mousePitch - lookPitch) * Math.min(1, frameDt * 12);

      // [SỬA chân thật] Vô lăng ảo: bỏ giới hạn góc lái theo tốc độ (trước 34,5°/(1 + 0,18·(v−6)), ~7° ở 100 km/h),
      // thay bằng giới hạn tốc độ quay + đường cong cần theo tốc độ; buông tay thì vô lăng tự về theo mô-men tự cân bằng
      // của lốp. Toàn bộ logic ở SteerController (gamepad.js) để thử nghiệm được.
      // vô lăng thật đặt thẳng góc lái; đang bấm phím lái thì phím được ưu tiên
      steerAngle = gp.wheelAngle != null && kbSteer === 0
        ? steerCtl.setDirect(car, gp.wheelAngle)
        : steerCtl.step(frameDt, car, strCmd, kbSteer, steerMode);
      gamepad.wheelFrac = steerCtl.wheelFrac; // cho tay cầm biết vô lăng đã trả về bao nhiêu

      // [MỚI tay cầm vòng 4] Bảng hướng dẫn đang mở (Y hoặc /) thì tạm dừng game: xe và thế giới đứng yên trong lúc đọc
      const frozen = !!ctx.freeze; // đang tua lại / xem lại
      const paused = frozen || (!!elHelpPanel && !elHelpPanel.classList.contains('hidden'));
      if (paused) accumulator = 0;
      else accumulator += frameDt;
      const tPhys0 = performance.now();
      let nSteps = 0;
      const cpNow = car.carGroup.position;
      // bãi cát theo đúng vùng trên bản đồ (trước đây đoán bằng công thức đường thẳng → cả Trần Phú phía bắc bị coi là cát: xe rung, bốc bụi)
      const inSand = cpNow.x > NT_WEST_LIMIT && cpNow.y < 1.25 && map.trenCat(cpNow.x, cpNow.z);
      const curSurface = inSand ? 'sand' : (map.inMountain && map.mountain.offRoad(cpNow.x, cpNow.z) ? 'dirt' : 'asphalt');
      const physEnv = { wetness: weather.wetness, surface: curSurface };
      ctx.paused = paused; ctx.surface = curSurface; ctx.time = now / 1000; ctx.frame++;
      ctx.input.throttle = thr; ctx.input.brake = brk; ctx.input.clutch = clu; ctx.input.steer = steerAngle;
      while (accumulator >= FIXED_DT) {
        nSteps++;
        car.step(FIXED_DT, {
          throttle: thr,
          brake: brk,
          clutch: clu,
          steerAngle,
          horn,
          ignitionHeld,
        }, physEnv);
        world.step();
        head.step(FIXED_DT, car); // [SỬA chân thật] đầu người lái theo gia tốc xe (đứng yên khi tạm dừng)
        features.fixedStep(FIXED_DT);
        accumulator -= FIXED_DT;
      }
      const physMs = performance.now() - tPhys0;
      ctx.freeze?.frame(frameDt); // đặt xe theo băng ghi, trước khi camera tính
      // đèn pha nháy (giữ F = sáng pha liên tục), xi-nhan tự tắt
      if (keys['KeyF'] || gp.flashHeld) car.flashTimer = Math.max(car.flashTimer, 0.05);
      car.flashTimer = Math.max(0, car.flashTimer - frameDt);
      if (!frozen) updateSignal();
      car.syncVisuals();

      // [SỬA] Nhớ chỗ an toàn mỗi 0,5 giây, và tự cứu xe khi rơi khỏi bản đồ
      if (!frozen) {
        const cp = car.carGroup.position;
        const upY = new THREE.Vector3(0, 1, 0).applyQuaternion(car.carGroup.quaternion).y;
        const groundedCount = car.wheels.reduce((n, w) => n + (w.grounded ? 1 : 0), 0);
        safePose.timer += frameDt;
        if (safePose.timer >= 0.5 && groundedCount >= 3 && upY > 0.85) {
          safePose.timer = 0;
          rememberSafePose(cp.x, cp.y, cp.z, carYawDeg());
        }
        if (cp.y < safePose.y - 25 || cp.y < -40) {
          backToSafePose('Xe rơi khỏi đường — đã đưa về đoạn đường an toàn gần nhất');
        }
      }

      // Update AAA Dynamic Camera (Intro Sweep / 1st-Person Cockpit / Hood / Forza Chase!)
      car.carGroup.updateMatrixWorld(true);
      const carPos = car.carGroup.position;
      const carQuat = car.carGroup.quaternion;
      const carLv = car.body.linvel();
      const speedKmh = Math.abs(car.speedMS || 0) * 3.6;

      // Track acceleration G-forces & crash shock pulse for camera inertia + PostFX
      const invQ = carQuat.clone().invert();
      const accW = new THREE.Vector3(carLv.x - prevCarVel.x, 0, carLv.z - prevCarVel.z).divideScalar(Math.max(0.008, frameDt));
      prevCarVel.set(carLv.x, carLv.y, carLv.z);
      const accL = accW.applyQuaternion(invQ);
      smoothLongG += (THREE.MathUtils.clamp(-accL.z / 9.81, -1.5, 1.5) - smoothLongG) * Math.min(1, frameDt * 7.5);
      smoothLatG += (THREE.MathUtils.clamp(accL.x / 9.81, -1.5, 1.5) - smoothLatG) * Math.min(1, frameDt * 7.5);
      if ((car.crashSeq || 0) !== lastCrashSeqFX) {
        lastCrashSeqFX = car.crashSeq || 0;
        impactPulse = Math.min(1, ((car.lastCrash?.speed || 4) / 14));
      }
      impactPulse = Math.max(0, impactPulse - frameDt * 3.2);

      // Optional auto 24h day-night cycle
      if (autoTimeCycle && !paused) {
        cycleHour = (cycleHour + frameDt * 0.22) % 24;
        const slot = cycleHour >= 5 && cycleHour < 9 ? 'dawn' : (cycleHour >= 9 && cycleHour < 16.5 ? 'noon' : (cycleHour >= 16.5 && cycleHour < 19.2 ? 'sunset' : 'night'));
        if (slot !== lastCycleSlot) {
          lastCycleSlot = slot;
          const isNightC = map.setTimePreset(slot);
          postfx.setTimeProfile(slot);
          car.headlightsOn = isNightC;
        }
      }

      // Yield cinematic intro sweep immediately when user starts driving
      if (introTimer < 1.6) {
        introTimer += frameDt;
        if (Math.abs(thr) > 0.05 || Math.abs(brk) > 0.05 || Math.abs(strCmd) > 0.05 || player.active) {
          introTimer = 1.6;
        }
      }

      if (player.active) {
        player.step(frameDt, {
          fwd: charFwd,
          right: charRight,
          sprint: charSprint,
          jump: charJump,
          orbitYawDelta: charOrbitDx,
          orbitPitchDelta: charOrbitDy,
          paused,
        }, camera);
        charOrbitDx = 0;
        charOrbitDy = 0;
      } else if (camMode === 'Cockpit') {
        const eyeLocal = new THREE.Vector3(-eyeModel.x, eyeModel.y - car.comHeightOffset, -eyeModel.z).add(head.off).add(ctx.seat); // ctx.seat: chỉnh ghế (F4)
        const eyeWorld = eyeLocal.applyMatrix4(car.carGroup.matrixWorld);
        camera.position.copy(eyeWorld);

        const lookQ = new THREE.Quaternion().setFromEuler(
          new THREE.Euler(
            THREE.MathUtils.degToRad(lookPitch - 4.0),
            THREE.MathUtils.degToRad(smoothLookYaw),
            0,
            'YXZ'
          )
        );
        camera.quaternion.copy(carQuat).multiply(head.compQuat()).multiply(lookQ);
      } else if (camMode === 'Hood') {
        const hoodLocal = new THREE.Vector3(hoodAt[0], hoodAt[1] - car.comHeightOffset, hoodAt[2]).add(head.off.clone().multiplyScalar(0.35));
        camera.position.copy(hoodLocal.applyMatrix4(car.carGroup.matrixWorld));
        const lookQ = new THREE.Quaternion().setFromEuler(new THREE.Euler(THREE.MathUtils.degToRad(lookPitch - 1.5), THREE.MathUtils.degToRad(smoothLookYaw), 0, 'YXZ'));
        camera.quaternion.copy(carQuat).multiply(lookQ);
      } else {
        const isFar = camMode === 'ChaseFar';
        const fwdCam = new THREE.Vector3(0, 0, -1).applyQuaternion(carQuat);
        const pitchUp = Math.max(0, fwdCam.y);
        const baseDist = (isFar ? 8.1 : 6.2) + Math.min(1.2, pitchUp * 2.5);
        const baseH = (isFar ? 2.85 : 2.18) + Math.min(0.85, pitchUp * 4.5);
        const yawLookRad = THREE.MathUtils.degToRad(smoothLookYaw);
        const accelPull = THREE.MathUtils.clamp(smoothLongG * 0.62, -0.45, 0.82);
        const latSwing = THREE.MathUtils.clamp(-smoothLatG * 0.52, -0.68, 0.68);
        const distNow = baseDist + accelPull + Math.min(0.65, speedKmh / 220);
        // rung nhẹ theo mặt đường: nhựa rất ít, đất/sỏi nhiều hơn
        const vib = (speedKmh > 95 ? Math.min(0.025, (speedKmh - 95) / 3600) : 0) + Math.min(1, speedKmh / 60) * (/sand|dirt|gravel/.test(car.surfaceName || '') ? 0.010 : 0.0018);
        const shakeX = (Math.sin(now * 0.055) * impactPulse * 0.16) + Math.sin(now * 0.09) * vib;
        const shakeY = (Math.cos(now * 0.072) * impactPulse * 0.12) + Math.cos(now * 0.11) * vib;
        if (introTimer < 1.6) {
          const u = introTimer / 1.6;
          const ease = 1 - Math.pow(1 - u, 3);
          const ang = (1 - ease) * 1.15;
          const sweepOff = new THREE.Vector3(Math.sin(ang) * (distNow + 3.2 * (1 - ease)), baseH + 1.2 * (1 - ease), Math.cos(ang) * (distNow + 3.2 * (1 - ease))).applyQuaternion(carQuat);
          camera.position.copy(carPos).add(sweepOff);
          chaseLookAt.copy(carPos).add(new THREE.Vector3(0, 0.82, 0));
          camera.lookAt(chaseLookAt);
        } else {
          const offset = new THREE.Vector3(
            Math.sin(yawLookRad) * distNow + latSwing + shakeX,
            baseH - lookPitch * 0.04 + shakeY,
            Math.cos(yawLookRad) * distNow
          );
          // máy quay theo HƯỚNG xe + độ dốc mặt đường, không dính vào thân xe: phanh thì thấy đuôi nhổm, vào cua thấy thân nghiêng
          {
            const f = _chaseF.set(0, 0, -1).applyQuaternion(carQuat), H = car.wheels, hit = (i) => (H[i].grounded ? H[i].hitPoint : null), a = hit(0), b = hit(1), c = hit(2), d = hit(3);
            let slope = Math.asin(THREE.MathUtils.clamp(f.y, -1, 1));
            if (a && b && c && d) slope = Math.atan2(a.y + b.y - c.y - d.y, Math.max(1, Math.hypot(a.x + b.x - c.x - d.x, a.z + b.z - c.z - d.z)));
            chaseSlope += (slope - chaseSlope) * (1 - Math.exp(-frameDt / 0.3));
            offset.applyQuaternion(_chaseQ.setFromEuler(_chaseE.set(chaseSlope, Math.atan2(-f.x, -f.z), 0, 'YXZ')));
          }
          const desired = carPos.clone().add(offset);
          // Raycast chống xuyên tường/nhà cho Chase Camera
          const rayOrigX = carPos.x, rayOrigY = carPos.y + 1.05, rayOrigZ = carPos.z;
          _rayDir.set(desired.x - rayOrigX, desired.y - rayOrigY, desired.z - rayOrigZ);
          const rayDist = _rayDir.length();
          if (rayDist > 0.6) {
            _rayDir.divideScalar(rayDist);
            _chaseRay.origin.x = rayOrigX; _chaseRay.origin.y = rayOrigY; _chaseRay.origin.z = rayOrigZ;
            _chaseRay.dir.x = _rayDir.x; _chaseRay.dir.y = _rayDir.y; _chaseRay.dir.z = _rayDir.z;
            const cHit = world.castRay(_chaseRay, rayDist, true, undefined, undefined, car.chassisCollider, car.body);
            const toi = cHit ? (cHit.timeOfImpact ?? cHit.toi ?? rayDist) : rayDist;
            if (cHit && toi > 0.5 && toi < rayDist) {
              const safeD = Math.max(1.85, toi - 0.35);
              desired.set(rayOrigX + _rayDir.x * safeD, Math.max(carPos.y + 0.65, rayOrigY + _rayDir.y * safeD), rayOrigZ + _rayDir.z * safeD);
            }
          }
          chaseCamPos.lerp(desired, 1 - Math.exp(-13.0 * frameDt));
          camera.position.copy(chaseCamPos);
          chaseLookAt.copy(carPos).add(new THREE.Vector3(0, 0.78, 0));
          camera.lookAt(chaseLookAt);
          // Subtle Forza-style Dutch horizon lean in hard corners!
          camera.rotation.z += THREE.MathUtils.clamp(-smoothLatG * 0.022, -0.032, 0.032);
        }
      }

      // Dynamic speed-reactive FOV (+11° in Chase / +4° in Cockpit)
      const spdFracFov = THREE.MathUtils.clamp((speedKmh - 45) / 110, 0, 1);
      const dynFovChase = spdFracFov * spdFracFov * (3 - 2 * spdFracFov) * 11.0;
      const baseFov = camMode === 'Cockpit' ? ctx.seat.fov + head.fovAdd : (camMode === 'Hood' ? 64 + dynFovChase * 0.7 : (camMode === 'ChaseFar' ? 64 + dynFovChase : 62 + dynFovChase));
      const fovWant = player.active ? 60 : (baseFov + fovOffset);
      if (Math.abs(camera.fov - fovWant) > 0.02) { camera.fov = fovWant; camera.updateProjectionMatrix(); }

      const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(carQuat);
      const yawRad = Math.atan2(fwd.x, -fwd.z);

      const focusPos = player.active ? player.pos : carPos;
      let groundY = Math.max(0, focusPos.y - 0.55);
      { // mặt phẳng qua các điểm chạm đất của 4 bánh: vòng nước mưa nằm đúng mặt đường dốc
        const [a, b, c, d] = car.wheels.map((w) => (w.grounded ? w.hitPoint : null)), P = weather.plane;
        if (!player.active && a && b && c && d) {
          const ux = (b.x - a.x + d.x - c.x) / 2, uy = (b.y - a.y + d.y - c.y) / 2, uz = (b.z - a.z + d.z - c.z) / 2;
          const vx = (c.x - a.x + d.x - b.x) / 2, vy = (c.y - a.y + d.y - b.y) / 2, vz = (c.z - a.z + d.z - b.z) / 2, det = ux * vz - uz * vx;
          groundY = (a.y + b.y + c.y + d.y) / 4;
          if (Math.abs(det) > 0.5) P.set((a.x + b.x + c.x + d.x) / 4, (a.z + b.z + c.z + d.z) / 4, (uy * vz - uz * vy) / det, (ux * vy - uy * vx) / det);
        } else P.set(focusPos.x, focusPos.z, 0, 0);
      }
      weather.update(frameDt, focusPos, carLv, camera, map._timeMode || 'dawn', !player.active && camMode === 'Cockpit', paused, groundY);
      if (map.city?.setWetness) map.city.setWetness(weather.wetness, weather.rainIntensity, now / 1000, weather.sunMul);
      if (map.city?.setWind) map.city.setWind(now / 1000, 0.35 + weather.rainIntensity * 1.45);
      if (map.skyLayers?.setWeather) map.skyLayers.setWeather(weather.cloudBoost, weather.darken, weather.rainIntensity);
      if (scene.fog && map._baseFogDensity) scene.fog.density = map._baseFogDensity * weather.fogMult;
      // [SỬA] Chớp CỘNG THÊM lên độ sáng gốc của giờ hiện tại rồi trả lại (trước đây ghi đè và bỏ mặc → nắng/trăng sai mãi)
      if (map.sun) map.sun.intensity = map._baseSunIntensity * weather.sunMul + weather.lightningFlash * 9.5;
      if (map.ambient) map.ambient.intensity = map._baseHemi * (map._isNight ? Math.min(1, weather.ambMul) : weather.ambMul) + weather.lightningFlash * 1.2;
      weather.applyScene(map, scene, car);
      vfx.update(frameDt, weather.wetness, !!map._isNight, weather.rainIntensity, paused, curSurface);

      map.update(now / 1000, focusPos, camera, paused); // [SỬA chân thật] paused dừng cả xe AI, cờ, nước, mây!
      if (!paused && !player.active && missions) {
        missions.update(frameDt, car, carPos, smoothLongG, smoothLatG);
      }
      if (!player.active) dash.update(frameDt);
      ctx.speedKmh = speedKmh;
      ctx.hour = autoTimeCycle ? cycleHour : null; // giờ trong game cho màn hình giữa
      features.update(frameDt);
      const tDraw0 = performance.now();
      gpu.beginFrame();
      {
        const t = gpu.begin('gương');
        // vẽ ảnh trong 3 gương trước, rồi vẽ cảnh chính; ngoài khoang lái thì gương tắt (kính tối)
        mirrors.update(camera, !player.active && camMode === 'Cockpit');
        gpu.end(t);
      }
      // Phản chiếu gương mặt phẳng trên đường ướt Trần Phú (chỉ chạy khi đường ướt & đồ hoạ >= Vừa!)
      const wantRoadRefl = !postfx.atmos.ssrOn && weather.wetness > 0.42 && gfx.name !== 'Thap' && focusPos.x > NT_WEST_LIMIT && map.city?.getReflectHideList;
      if (wantRoadRefl) {
        const hideList = [...map.city.getReflectHideList(), weather.rainMesh, weather.splashMesh, vfx.smokePoints, vfx.skidMesh];
        const t = gpu.begin('phản chiếu đường');
        roadRefl.update(renderer, scene, camera, true, hideList, () => map.city.setRoadReflection(null, 0, 1, 1));
        gpu.end(t);
        map.city.setRoadReflection(
          roadRefl.active ? roadRefl.texture : null,
          roadRefl.active ? (map._isNight ? 0.92 : 0.65) : 0.0,
          postfx.mainSize.x,
          postfx.mainSize.y
        );
      } else if (map.city?.setRoadReflection) {
        roadRefl.active = false;
        map.city.setRoadReflection(null, 0, 1, 1);
      }
      postfx.updateSunGlare(map.sunDir, map.sunColor);
      postfx.grading.uniforms.uSunGlare.value *= weather.sunMul * weather.sunMul; // mây che thì hết quầng nắng
      postfx.motion.drive(player.active ? 0 : speedKmh, frameDt);
      postfx.setDrivingFX(player.active ? 0 : speedKmh, impactPulse, now / 1000);
      postfx.render(frameDt);
      perf.frame(frameDt, physMs, nSteps, performance.now() - tDraw0);
      gfx.update(frameDt, paused);
      if (gfx.name !== 'Thap') dynRes.update(frameDt, paused);

      audio.update(car, !player.active && camMode === 'Cockpit', {
        pos: focusPos,
        yawRad,
        wetness: weather.wetness,
        rain: weather.rainIntensity,
        onFoot: player.active,
        walkSpeed: player.speed || 0,
        dt: frameDt,
      });
      hud.update(car, focusPos, player.active ? -player.yaw : yawRad, steerMode);
      minimap.update(focusPos, player.active ? -player.yaw : yawRad, speedKmh, now);
    }

    await ctx.garage?.restore(); // lái lại xe đã chọn lần trước

    // Hide loading screen
    setProgress(100, 'Sẵn sàng!');
    setTimeout(() => overlayEl?.classList.add('hidden'), 220);
    lastTime = performance.now();

    requestAnimationFrame(animate);

    // ?perf=1: tự đo hiệu năng 3 góc × 3 chế độ (xem perf_bench.js)
    if (new URLSearchParams(location.search).get('perf') === '1') {
      import('./perf_bench.js')
        .then((m) => m.runPerfBench({ pacer, renderer, gpu, gfx, car, teleportTo, setCamMode, mainSize: () => postfx.mainSize }))
        .catch((e) => { window.__PERF_ERROR__ = String(e); console.error(e); });
    }
  } catch (err) {
    console.error('Simulator boot error:', err);
    if (statusEl) {
      statusEl.textContent = 'Lỗi khởi tạo: ' + (err?.message || String(err));
      statusEl.style.color = '#f87171';
    }
  }
}

boot();
