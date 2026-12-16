import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { ViosVehicle } from './physics.js';
import { OpenWorldMap } from './world.js';
import { RealMirrorSystem } from './mirrors.js';
import { VehicleAudio } from './audio.js';
import { VehicleHUD } from './hud.js';
import { RobloxGamepadController } from './gamepad.js';

const TELEPORTS = {
  nhatrang: { x: -34.5, y: 0.65, z: 36.0, yaw: -16, label: 'Đã dịch chuyển về Đường Trần Phú & Tháp Trầm Hương (Nha Trang)' },
  pass:     { x: -206.0, y: 2.35, z: -150.0, yaw: 58, label: 'Đã dịch chuyển tới Đèo Khánh Lê QL.27C (cua tay áo)' },
  dalat:    { x: -838.0, y: 46.8, z: -124.0, yaw: 68, label: 'Đã dịch chuyển lên Đường Trần Quốc Toản & Quảng trường Lâm Viên (Đà Lạt)' },
  hanoi:    { x: -53.26, y: 0.72, z: -840.0, yaw: 0, label: 'Đã dịch chuyển ra Cổng Thủ đô Hà Nội (Hồ Hoàn Kiếm & Ba Đình)' },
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

    // WebGL2 Renderer with ACES Filmic PBR Tone Mapping & Soft Shadows
    const container = document.getElementById('canvas-container');
    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.12, 3200);

    window.addEventListener('resize', () => {
      camera.aspect = window.innerWidth / window.innerHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(window.innerWidth, window.innerHeight);
    });

    // Build World + Load GLBs (pass renderer for live PMREM Sky Environment Reflections!)
    const map = new OpenWorldMap(RAPIER, world, scene, renderer);
    await map.buildAll(setProgress);

    // Load Toyota Vios 1.5E MT GLB & Physics
    setProgress(97, 'Đang lắp ráp xe Toyota Vios 1.5E MT (số sàn 5 cấp)...');
    const car = new ViosVehicle(RAPIER, world, scene);
    const viosGltf = await map.loadGLB('./assets/models/vios_15emt.glb');
    car.attachGLB(viosGltf.scene);
    car.teleport(TELEPORTS.nhatrang.x, TELEPORTS.nhatrang.y, TELEPORTS.nhatrang.z, TELEPORTS.nhatrang.yaw);

    const mirrors = new RealMirrorSystem(renderer, scene, car.carGroup);
    const audio = new VehicleAudio();
    const hud = new VehicleHUD();

    // Expose debug handle for automated browser verification & quick inspection
    window.__SIM = { car, map, mirrors, hud, TELEPORTS };

    // Input & Camera State
    const keys = {};
    let camMode = 'Chase'; // Press V or A (gamepad) to switch Cockpit <-> Chase
    let steerMode = 'Pad'; // 'Pad' = auto-return, 'Real' = hold-angle wheel (K)
    let steerModeChosen = false;
    let steerAngle = 0;
    let mouseYaw = 0;
    let mousePitch = 0;
    let lookPitch = 0;
    let fovOffset = 0;
    let rmbDown = false;

    const elBtnCam = document.getElementById('btn-cam');
    const elBtnTrans = document.getElementById('btn-trans');
    const elBtnAutoClutch = document.getElementById('btn-autoclutch');
    const elBtnMirrors = document.getElementById('btn-mirrors');
    const elBtnHelp = document.getElementById('btn-help');
    const elHelpPanel = document.getElementById('help-panel');
    const elGpBadge = document.getElementById('gp-badge');

    const updateCamButton = () => {
      if (elBtnCam) {
        elBtnCam.textContent = camMode === 'Cockpit' ? '🎥 Góc nhìn: Khoang lái (V/A)' : '🎥 Góc nhìn: Sau xe (V/A)';
      }
    };
    updateCamButton();

    const toggleCam = () => {
      camMode = camMode === 'Cockpit' ? 'Chase' : 'Cockpit';
      mouseYaw = 0;
      mousePitch = 0;
      camera.fov = (camMode === 'Cockpit' ? 60 : 62) + fovOffset;
      camera.updateProjectionMatrix();
      updateCamButton();
    };

    const toggleTrans = () => {
      if (Math.abs(car.speedMS) > 0.8) {
        hud.showToast('Dừng hẳn xe rồi mới đổi kiểu hộp số!');
        return;
      }
      car.transmission = car.transmission === 'Manual' ? 'Auto' : 'Manual';
      car.gear = car.transmission === 'Manual' ? 0 : 1;
      car.selector = 'D';
      if (elBtnTrans) {
        elBtnTrans.textContent = car.transmission === 'Manual' ? '⚙️ Số sàn 5MT (M/X)' : '⚙️ Số tự động AT (M/X)';
        elBtnTrans.classList.toggle('active', car.transmission === 'Manual');
      }
      hud.showToast(car.transmission === 'Manual' ? 'Đã chuyển sang Hộp số SÀN 5 cấp (có côn)' : 'Đã chuyển sang Hộp số TỰ ĐỘNG (AT)');
    };

    const toggleAutoClutch = () => {
      car.autoClutch = !car.autoClutch;
      if (elBtnAutoClutch) {
        elBtnAutoClutch.textContent = `🦶 Hỗ trợ côn: ${car.autoClutch ? 'BẬT' : 'TẮT'} (U)`;
        elBtnAutoClutch.classList.toggle('active', car.autoClutch);
      }
      hud.showToast(car.autoClutch ? 'Đã BẬT hỗ trợ tự động đỡ côn' : 'Đã TẮT hỗ trợ côn — dùng côn thật 100%');
    };

    const resetCarInPlace = () => {
      const p = car.carGroup.position;
      const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(car.carGroup.quaternion);
      const yawDeg = THREE.MathUtils.radToDeg(Math.atan2(-fwd.x, -fwd.z));
      car.teleport(p.x, p.y + 1.2, p.z, yawDeg);
      hud.showToast('Đã đặt lại xe trên mặt đường');
    };

    // Exact 1:1 Roblox Studio Gamepad Controller (CarClient.client.lua)
    const gamepad = new RobloxGamepadController({
      onConnect: (gp) => {
        if (!steerModeChosen) steerMode = 'Pad';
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
      shiftUp: () => {
        audio.init();
        if (car.shiftUp()) audio.playShiftClunk();
      },
      shiftDown: () => {
        audio.init();
        if (car.shiftDown()) audio.playShiftClunk();
      },
      toggleParkingBrake: () => {
        audio.init();
        car.parkingBrake = !car.parkingBrake;
        audio.playClick(true);
        hud.showToast(car.parkingBrake ? 'Đã kéo phanh tay (P)' : 'Đã nhả phanh tay');
      },
      toggleCam: () => {
        audio.init();
        toggleCam();
      },
      toggleTCS: () => {
        car.tcs = !car.tcs;
        audio.playClick(true);
        hud.showToast(`TCS (Kiểm soát lực kéo): ${car.tcs ? 'BẬT' : 'TẮT'}`);
      },
      toggleHeadlight: () => {
        audio.init();
        car.headlightsOn = !car.headlightsOn;
        audio.playClick(true);
      },
      toggleABS: () => {
        car.abs = !car.abs;
        audio.playClick(true);
        hud.showToast(`ABS: ${car.abs ? 'BẬT' : 'TẮT'}`);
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
        car.turnSignal = car.turnSignal === dir ? 0 : dir;
        audio.playClick(true);
      },
      toggleHazard: () => {
        audio.init();
        car.turnSignal = car.turnSignal === 2 ? 0 : 2;
        audio.playClick(false);
        hud.showToast(car.turnSignal === 2 ? 'Đã bật đèn khẩn cấp (Hazard)' : 'Đã tắt đèn khẩn cấp');
      },
      playClick: (hi) => audio.playClick(hi),
      say: (msg) => hud.showToast(msg),
    });

    window.addEventListener('keydown', (e) => {
      audio.init();
      const code = e.code;
      if (keys[code]) return;
      keys[code] = true;

      if (code === 'Space') {
        e.preventDefault();
        car.parkingBrake = !car.parkingBrake;
        audio.playClick(true);
        hud.showToast(car.parkingBrake ? 'Đã kéo phanh tay (P)' : 'Đã nhả phanh tay');
      } else if (code === 'KeyE') {
        if (car.shiftUp()) audio.playShiftClunk();
      } else if (code === 'KeyQ') {
        if (car.shiftDown()) audio.playShiftClunk();
      } else if (code === 'KeyI') {
        // Handled continuously via updateIgnition(dt, held) just like Roblox Studio!
      } else if (code === 'KeyV') {
        toggleCam();
      } else if (code === 'KeyM') {
        toggleTrans();
      } else if (code === 'KeyU') {
        toggleAutoClutch();
      } else if (code === 'KeyK') {
        steerMode = steerMode === 'Real' ? 'Pad' : 'Real';
        steerModeChosen = true;
        hud.showToast(steerMode === 'Real' ? 'Vô lăng XOAY: giữ = xoay, buông = giữ góc' : 'Vô lăng TAY CẦM: buông = tự về giữa');
      } else if (code === 'KeyT') {
        car.tcs = !car.tcs;
        hud.showToast(`TCS: ${car.tcs ? 'BẬT' : 'TẮT'}`);
      } else if (code === 'BracketLeft' || code === 'BracketRight') {
        fovOffset = THREE.MathUtils.clamp(fovOffset + (code === 'BracketLeft' ? -5 : 5), -20, 25);
        camera.fov = (camMode === 'Cockpit' ? 60 : 62) + fovOffset;
        camera.updateProjectionMatrix();
        hud.showToast(`Góc nhìn FOV: ${Math.round(camera.fov)}°`);
      } else if (code === 'KeyL') {
        car.headlightsOn = !car.headlightsOn;
        audio.playClick(true);
      } else if (code === 'KeyZ') {
        car.turnSignal = car.turnSignal === -1 ? 0 : -1;
        audio.playClick(true);
      } else if (code === 'KeyC') {
        car.turnSignal = car.turnSignal === 1 ? 0 : 1;
        audio.playClick(true);
      } else if (code === 'KeyH') {
        car.turnSignal = car.turnSignal === 2 ? 0 : 2;
        audio.playClick(true);
      } else if (code === 'KeyB') {
        car.abs = !car.abs;
        hud.showToast(`ABS: ${car.abs ? 'BẬT' : 'TẮT'}`);
      } else if (code === 'KeyR') {
        resetCarInPlace();
      } else if (code === 'Digit1') {
        car.teleport(TELEPORTS.nhatrang.x, TELEPORTS.nhatrang.y, TELEPORTS.nhatrang.z, TELEPORTS.nhatrang.yaw);
        hud.showToast(TELEPORTS.nhatrang.label);
      } else if (code === 'Digit2') {
        car.teleport(TELEPORTS.pass.x, TELEPORTS.pass.y, TELEPORTS.pass.z, TELEPORTS.pass.yaw);
        hud.showToast(TELEPORTS.pass.label);
      } else if (code === 'Digit3') {
        car.teleport(TELEPORTS.dalat.x, TELEPORTS.dalat.y, TELEPORTS.dalat.z, TELEPORTS.dalat.yaw);
        hud.showToast(TELEPORTS.dalat.label);
      } else if (code === 'Digit4') {
        car.teleport(TELEPORTS.hanoi.x, TELEPORTS.hanoi.y, TELEPORTS.hanoi.z, TELEPORTS.hanoi.yaw);
        hud.showToast(TELEPORTS.hanoi.label);
      }
    });

    window.addEventListener('keyup', (e) => {
      keys[e.code] = false;
    });

    // Mouse Free-Look (Right Mouse Button drag)
    renderer.domElement.addEventListener('contextmenu', (e) => e.preventDefault());
    window.addEventListener('mousedown', (e) => {
      audio.init();
      if (e.button === 2) rmbDown = true;
    });
    window.addEventListener('mouseup', (e) => {
      if (e.button === 2) rmbDown = false;
    });
    window.addEventListener('mousemove', (e) => {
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
        if (tp) {
          car.teleport(tp.x, tp.y, tp.z, tp.yaw);
          const q = car.carGroup.quaternion;
          chaseCamPos.copy(car.carGroup.position).add(new THREE.Vector3(0, 2.3, 6.5).applyQuaternion(q));
          hud.showToast(tp.label);
        }
      });
    });

    if (elBtnCam) elBtnCam.addEventListener('click', toggleCam);
    if (elBtnTrans) elBtnTrans.addEventListener('click', toggleTrans);
    if (elBtnAutoClutch) elBtnAutoClutch.addEventListener('click', toggleAutoClutch);
    if (elBtnMirrors) {
      elBtnMirrors.addEventListener('click', () => {
        const next = !mirrors.enabled;
        mirrors.setEnabled(next);
        elBtnMirrors.classList.toggle('active', next);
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
    document.getElementById('time-select')?.addEventListener('change', (e) => {
      const isNight = map.setTimePreset(e.target.value);
      car.headlightsOn = isNight;
    });

    // Hide loading screen
    setProgress(100, 'Sẵn sàng!');
    setTimeout(() => overlayEl?.classList.add('hidden'), 220);

    // Main Fixed-Timestep Physics (120 Hz) + Render Loop
    const FIXED_DT = 1 / 120;
    world.timestep = FIXED_DT;
    let accumulator = 0;
    let lastTime = performance.now();
    const chaseCamPos = car.carGroup.position.clone().add(
      new THREE.Vector3(0, 2.3, 6.5).applyQuaternion(car.carGroup.quaternion)
    );
    const chaseLookAt = new THREE.Vector3();

    function animate(now) {
      requestAnimationFrame(animate);
      const frameDt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;

      // Poll Roblox-identical Gamepad + Keyboard inputs
      const gp = gamepad.poll(frameDt, car);
      if (gp.connected && elGpBadge && !elGpBadge.classList.contains('active')) {
        elGpBadge.textContent = '🎮 Tay cầm: ĐÃ KẾT NỐI';
        elGpBadge.classList.add('active');
      }

      const thr = Math.max((keys['KeyW'] || keys['ArrowUp']) ? 1 : 0, gp.throttle);
      const brk = Math.max((keys['KeyS'] || keys['ArrowDown']) ? 1 : 0, gp.brake);
      const clu = Math.max((keys['ShiftLeft'] || keys['ShiftRight']) ? 1 : 0, gp.clutch);
      const kbSteer = ((keys['KeyA'] || keys['ArrowLeft']) ? 1 : 0) - ((keys['KeyD'] || keys['ArrowRight']) ? 1 : 0);
      const strCmd = Math.abs(gp.steer) > Math.abs(kbSteer) ? gp.steer : kbSteer;
      const horn = !!keys['KeyG'] || gp.horn;
      const ignitionHeld = !!keys['KeyI'] || gp.ignitionHeld;

      // Head look: Right-stick mirror detents (38/56 deg) + Rear Look (-172 deg) + Keyboard , / . + Right-Mouse drag
      if (!rmbDown) {
        mouseYaw += THREE.MathUtils.clamp(-mouseYaw, -260 * frameDt, 260 * frameDt);
        mousePitch += THREE.MathUtils.clamp(-mousePitch, -200 * frameDt, 200 * frameDt);
      }
      const keyLook = (keys['Comma'] ? 82 : 0) - (keys['Period'] ? 82 : 0);
      const targetLookYaw = gp.targetLookYaw !== null ? gp.targetLookYaw : (keyLook !== 0 ? keyLook : mouseYaw);
      const smoothLookYaw = gamepad.stepLookYaw(frameDt, targetLookYaw);
      lookPitch += (mousePitch - lookPitch) * Math.min(1, frameDt * 12);

      // Speed-sensitive steering limit + Real/Pad steer modes
      const maxRad = THREE.MathUtils.degToRad(car.C.maxSteerDeg) / (1 + Math.max(0, Math.abs(car.speedMS) - 6) * 0.075);
      if (steerMode === 'Pad') {
        const target = strCmd * maxRad;
        const rate = (strCmd !== 0 ? 2.5 : 3.6) * frameDt;
        steerAngle += THREE.MathUtils.clamp(target - steerAngle, -rate, rate);
      } else {
        if (strCmd !== 0) {
          steerAngle = THREE.MathUtils.clamp(steerAngle + strCmd * 1.55 * frameDt, -maxRad, maxRad);
        } else if (Math.abs(car.speedMS) > 1.2) {
          const selfAlign = Math.min(1, Math.abs(car.speedMS) * 0.12) * 1.3 * frameDt;
          steerAngle += THREE.MathUtils.clamp(-steerAngle, -selfAlign, selfAlign);
        }
      }

      accumulator += frameDt;
      while (accumulator >= FIXED_DT) {
        car.step(FIXED_DT, {
          throttle: thr,
          brake: brk,
          clutch: clu,
          steerAngle,
          horn,
          ignitionHeld,
        });
        world.step();
        accumulator -= FIXED_DT;
      }
      car.syncVisuals();

      // Update Camera (1st-Person Driver Cockpit or Smooth 3rd-Person Chase)
      car.carGroup.updateMatrixWorld(true);
      const carPos = car.carGroup.position;
      const carQuat = car.carGroup.quaternion;

      if (camMode === 'Cockpit') {
        const eyeLocal = new THREE.Vector3(-0.34, 1.19 - car.comHeightOffset, -0.08);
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
        camera.quaternion.copy(carQuat).multiply(lookQ);
      } else {
        const yawLookRad = THREE.MathUtils.degToRad(smoothLookYaw);
        const offset = new THREE.Vector3(Math.sin(yawLookRad) * 6.4, 2.25 - lookPitch * 0.04, Math.cos(yawLookRad) * 6.4);
        offset.applyQuaternion(carQuat);
        const desired = carPos.clone().add(offset);
        chaseCamPos.lerp(desired, 1 - Math.exp(-8.5 * frameDt));
        camera.position.copy(chaseCamPos);
        chaseLookAt.copy(carPos).add(new THREE.Vector3(0, 0.72, 0));
        camera.lookAt(chaseLookAt);
      }

      const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(carQuat);
      const yawRad = Math.atan2(fwd.x, -fwd.z);

      map.update(now / 1000, carPos);
      mirrors.updateTargets(car.interiorGroup);
      renderer.render(scene, camera);
      mirrors.renderOverlay();

      audio.update(car);
      hud.update(car, carPos, yawRad, steerMode);
    }

    requestAnimationFrame(animate);
  } catch (err) {
    console.error('Simulator boot error:', err);
    if (statusEl) {
      statusEl.textContent = 'Lỗi khởi tạo: ' + (err?.message || String(err));
      statusEl.style.color = '#f87171';
    }
  }
}

boot();
