import * as THREE from 'three';

// Exact Toyota Vios 1.5E MT (2NR-FE 1.5L + C50 5-Speed Manual) parameters ported from Vios.lua & Config.lua
export const VIOS_CONFIG = {
  mass: 1110,
  wheelbase: 2.55,
  trackFront: 1.475,
  trackRear: 1.46,
  wheelRadius: 0.30,
  wheelInertia: 0.85,
  frontWeight: 0.61,

  // Suspension (1.26 Hz front / 1.39 Hz rear sedan ride)
  restLength: 0.38,
  maxJounce: 0.09,
  springKFront: 21000,
  springKRear: 17000,
  damperBumpFront: 1550,
  damperReboundFront: 2150,
  damperBumpRear: 1300,
  damperReboundRear: 1800,
  antiRollFront: 4200,
  antiRollRear: 1600,

  // Tires (185/60R15 eco touring)
  grip: 1.02,
  gripFront: 1.0,
  gripRear: 1.08,
  peakSlipRatio: 0.12,
  peakSlipAngleDegFront: 9.0,
  peakSlipAngleDegRear: 8.0,

  // Engine 2NR-FE 1.5L (107 hp @ 6000, 140 Nm @ 4200)
  engineInertia: 0.125,
  idleRPM: 800,
  stallRPM: 420,
  redlineRPM: 6300,
  frictionBase: 11,
  frictionPerRPM: 0.0065,
  idleGain: 0.58,
  idleTorqueMax: 88,
  throttleExp: 0.65,
  torqueCurve: [
    [1000, 98],
    [2000, 120],
    [3000, 130],
    [4200, 140],
    [5000, 137],
    [6000, 124],
    [6300, 114],
  ],

  // C50 5-Speed Manual Gearbox (FWD)
  gears: [3.545, 1.913, 1.310, 1.027, 0.850],
  reverseRatio: 3.214,
  finalDrive: 4.294,
  drivetrainEff: 0.91,
  clutchMaxTorque: 260,
  clutchBiteEnd: 0.68,
  clutchBiteStart: 0.28,
  clutchShiftMin: 0.78,

  // Brakes & Aero & Steering
  brakeForce: 16500,
  brakeBias: 0.64,
  handbrakeForce: 5800,
  dragCoef: 0.40,
  rollingResistance: 0.011,
  maxSteerDeg: 34.5,
  steeringRatio: 16.0,
};

function clamp(v, a, b) {
  return Math.max(a, Math.min(b, v));
}

function sampleCurve(curve, x) {
  if (x <= curve[0][0]) return curve[0][1];
  for (let i = 1; i < curve.length; i++) {
    const a = curve[i - 1];
    const b = curve[i];
    if (x <= b[0]) {
      return a[1] + ((b[1] - a[1]) * (x - a[0])) / (b[0] - a[0]);
    }
  }
  return curve[curve.length - 1][1];
}

function ackermann(steerRad, isLeft, wb, track) {
  const s = Math.abs(steerRad);
  if (s < 1e-4) return 0;
  const tanS = Math.tan(s);
  const inner = Math.atan((wb * tanS) / Math.max(wb - 0.5 * track * tanS, 0.3));
  const outer = Math.atan((wb * tanS) / (wb + 0.5 * track * tanS));
  // Positive steerRad = turn left (+Y rotation in Three.js where -Z is forward)
  const isInner = (steerRad > 0 && isLeft) || (steerRad < 0 && !isLeft);
  const raw = isInner ? inner : outer;
  return Math.sign(steerRad) * (s + (raw - s) * 0.85);
}

export class ViosVehicle {
  constructor(RAPIER, world, scene) {
    this.RAPIER = RAPIER;
    this.world = world;
    this.scene = scene;
    this.C = VIOS_CONFIG;

    // Visual Root tracking Rapier chassis RigidBody
    this.carGroup = new THREE.Group();
    this.carGroup.name = 'Vios_Root';
    this.scene.add(this.carGroup);

    this.interiorGroup = new THREE.Group();
    this.steeringPivot = null;
    this.lightMats = { head: [], brake: [], rev: [], turnL: [], turnR: [] };
    this.headSpotL = null;
    this.headSpotR = null;

    // Rapier Chassis RigidBody (center of mass ~0.52 m above ground)
    this.comHeightOffset = 0.52;
    const rbDesc = RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(-45.5, 1.2, 11.2)
      .setLinearDamping(0.05)
      .setAngularDamping(0.35)
      .setCanSleep(false);
    this.body = world.createRigidBody(rbDesc);

    // Upper chassis collider (raised slightly above wheels so suspension rays touch ground cleanly)
    const colDesc = RAPIER.ColliderDesc.cuboid(0.83, 0.44, 2.08)
      .setTranslation(0, 0.22, 0)
      .setMass(this.C.mass)
      .setFriction(0.35)
      .setRestitution(0.08);
    this.chassisCollider = world.createCollider(colDesc, this.body);

    // 4 Raycast Suspension Wheels (in carGroup local coords: -X Left, +X Right, +Y Up, -Z Forward, +Z Rear)
    const mountY = 0.04;
    const fZ = -this.C.wheelbase * 0.5;
    const rZ = +this.C.wheelbase * 0.5;
    const defs = [
      { name: 'FL', front: true, isLeft: true, mount: new THREE.Vector3(-this.C.trackFront * 0.5, mountY, fZ) },
      { name: 'FR', front: true, isLeft: false, mount: new THREE.Vector3(+this.C.trackFront * 0.5, mountY, fZ) },
      { name: 'RL', front: false, isLeft: true, mount: new THREE.Vector3(-this.C.trackRear * 0.5, mountY, rZ) },
      { name: 'RR', front: false, isLeft: false, mount: new THREE.Vector3(+this.C.trackRear * 0.5, mountY, rZ) },
    ];

    this.wheels = defs.map((d) => {
      const staticLoad = this.C.mass * 9.81 * (d.front ? this.C.frontWeight : 1 - this.C.frontWeight) * 0.5;
      const k = d.front ? this.C.springKFront : this.C.springKRear;
      const staticComp = clamp(staticLoad / k, 0.03, this.C.restLength * 0.7);
      const steerNode = new THREE.Group();
      const spinNode = new THREE.Group();
      steerNode.position.set(d.mount.x, mountY - (this.C.restLength - staticComp), d.mount.z);
      steerNode.add(spinNode);
      this.carGroup.add(steerNode);
      return {
        ...d,
        springK: k,
        damperBump: d.front ? this.C.damperBumpFront : this.C.damperBumpRear,
        damperRebound: d.front ? this.C.damperReboundFront : this.C.damperReboundRear,
        staticComp,
        comp: staticComp,
        lastComp: staticComp,
        grounded: false,
        omega: 0,
        spin: 0,
        steer: 0,
        fz: staticLoad,
        slip: 0,
        steerNode,
        spinNode,
      };
    });

    // Drivetrain & Control State (starts running in N with handbrake ON so new players can drive right away or practice clutch!)
    this.transmission = 'Manual'; // 'Manual' | 'Auto'
    this.autoClutch = false;
    this.gear = 0; // -1=R, 0=N, 1..5
    this.selector = 'D';
    this.engineOn = true;
    this.cranking = false;
    this.crankTimer = 0;
    this.rpm = this.C.idleRPM;
    this.engineOmega = (this.C.idleRPM * Math.PI * 2) / 60;

    this.throttle = 0;
    this.brakePedal = 0;
    this.clutchPedal = 0;
    this.clutchSlip = 0;
    this.parkingBrake = false;
    this.steerAngle = 0; // radians (+ = turn left)
    this.speedMS = 0;
    this.abs = true;
    this.absActive = false;
    this.tcs = false;
    this.tcsActive = false;
    this.tireSlip = 0;

    this.ignitionHeldTime = 0;
    this.ignitionUsed = false;

    this.turnSignal = 0; // -1 L, 0 off, 1 R, 2 hazard
    this.headlightsOn = false;
    this.horn = false;
    this.message = 'Máy đã nổ sẵn (số N) — Giữ Left Shift (côn) + nhấn E vào số 1 để lăn bánh!';
    this._msgSeq = 0;
  }

  say(msg) {
    this._msgSeq++;
    this.message = msg;
  }

  attachGLB(gltfScene) {
    // vios_15emt.glb has +Z = Front, +X = Left, +Y = Up, ground at Y = 0.
    // Rotating Y by PI aligns +Z -> -Z (Forward), +X -> -X (Left), +Y -> +Y (Up)!
    const modelWrap = new THREE.Group();
    modelWrap.rotation.y = Math.PI;
    modelWrap.position.y = -this.comHeightOffset;
    this.carGroup.add(modelWrap);

    const wheelMeshes = {};
    let steerMesh = null;

    gltfScene.traverse((obj) => {
      if (!obj.isMesh) return;
      obj.castShadow = true;
      obj.receiveShadow = true;

      // Upgrade PBR materials for glossy automotive clearcoat & crisp sky-reflective glass!
      if (obj.name === 'Vios_Glass') {
        obj.material = new THREE.MeshPhysicalMaterial({
          color: 0x162533,
          metalness: 0.12,
          roughness: 0.05,
          transmission: 0.68,
          transparent: true,
          opacity: 0.44,
          reflectivity: 1.0,
          clearcoat: 1.0,
          clearcoatRoughness: 0.04,
          envMapIntensity: 1.5,
          side: THREE.DoubleSide,
        });
      } else if (obj.name === 'Vios_LightGlass') {
        obj.material = new THREE.MeshPhysicalMaterial({
          color: 0xffffff,
          roughness: 0.04,
          clearcoat: 1.0,
          transparent: true,
          opacity: 0.32,
          envMapIntensity: 1.4,
        });
      } else if (obj.material) {
        const src = obj.material;
        if (obj.name.includes('Body')) {
          obj.material = new THREE.MeshPhysicalMaterial({
            map: src.map || null,
            color: src.color ? src.color.clone() : new THREE.Color(0xf8fafc),
            roughness: 0.18,
            metalness: 0.22,
            clearcoat: 1.0,
            clearcoatRoughness: 0.08,
            envMapIntensity: 1.35,
          });
        } else {
          obj.material = src.clone();
          if (obj.material.envMapIntensity !== undefined) obj.material.envMapIntensity = 1.0;
        }
      }

      if (obj.name.startsWith('Vios_Wheel_')) {
        wheelMeshes[obj.name.replace('Vios_Wheel_', '')] = obj;
      } else if (obj.name === 'Vios_SteeringWheel') {
        steerMesh = obj;
      } else if (obj.name.includes('Interior')) {
        // Track interior meshes so center rearview mirror can see cleanly out back glass
        obj.userData.isInterior = true;
      }

      if (obj.name === 'Vios_Lights_Head') this.lightMats.head.push(obj.material);
      if (obj.name === 'Vios_Lights_TailBrake') this.lightMats.brake.push(obj.material);
      if (obj.name === 'Vios_Lights_Reverse') this.lightMats.rev.push(obj.material);
      if (obj.name === 'Vios_Lights_TurnL') this.lightMats.turnL.push(obj.material);
      if (obj.name === 'Vios_Lights_TurnR') this.lightMats.turnR.push(obj.material);
    });

    modelWrap.add(gltfScene);
    modelWrap.updateMatrixWorld(true);

    // Move interior cabin meshes into a toggleable group inside modelWrap
    const intMeshes = [];
    gltfScene.traverse((o) => { if (o.isMesh && o.userData.isInterior) intMeshes.push(o); });
    this.interiorGroup = new THREE.Group();
    modelWrap.add(this.interiorGroup);
    intMeshes.forEach((m) => this.interiorGroup.attach(m));

    // Re-parent the 4 wheel meshes into our physics wheel spinNodes with exact centered geometry!
    for (const w of this.wheels) {
      const m = wheelMeshes[w.name];
      if (!m) continue;
      m.geometry = m.geometry.clone();
      m.geometry.computeBoundingBox();
      const center = new THREE.Vector3();
      m.geometry.boundingBox.getCenter(center);
      m.geometry.translate(-center.x, -center.y, -center.z);
      m.position.set(0, 0, 0);
      m.rotation.set(0, Math.PI, 0);
      w.spinNode.add(m);
    }

    // Center steering wheel pivot so it rotates cleanly around its column axis inside cockpit!
    if (steerMesh) {
      steerMesh.geometry = steerMesh.geometry.clone();
      steerMesh.geometry.computeBoundingBox();
      const center = new THREE.Vector3();
      steerMesh.geometry.boundingBox.getCenter(center);
      const worldPivot = center.clone().applyMatrix4(steerMesh.matrixWorld);
      this.carGroup.updateMatrixWorld(true);
      const localPivot = this.carGroup.worldToLocal(worldPivot.clone());

      steerMesh.geometry.translate(-center.x, -center.y, -center.z);
      this.steeringPivot = new THREE.Group();
      this.steeringPivot.position.copy(localPivot);
      // Tilt column ~22 deg like real Toyota Vios steering column
      this.steeringPivot.rotation.x = THREE.MathUtils.degToRad(-22);

      const inner = new THREE.Group();
      this.steeringPivot.add(inner);
      this.carGroup.add(this.steeringPivot);

      steerMesh.position.set(0, 0, 0);
      steerMesh.rotation.set(THREE.MathUtils.degToRad(22), Math.PI, 0);
      inner.add(steerMesh);
      this.steeringSpinner = inner;
    }

    // Add real dual headlight SpotLights for dusk/night driving!
    const mkHeadSpot = (x) => {
      const s = new THREE.SpotLight(0xfff6e0, 0, 95, Math.PI / 4.2, 0.45, 1.3);
      s.position.set(x, 0.22, -2.08);
      s.target.position.set(x * 0.8, -0.45, -24);
      this.carGroup.add(s);
      this.carGroup.add(s.target);
      return s;
    };
    this.headSpotL = mkHeadSpot(-0.62);
    this.headSpotR = mkHeadSpot(+0.62);
  }

  teleport(x, y, z, yawDeg = 0) {
    const yawRad = THREE.MathUtils.degToRad(yawDeg);
    const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yawRad);
    this.body.resetForces(true);
    this.body.resetTorques(true);
    this.body.setTranslation({ x, y, z }, true);
    this.body.setRotation({ x: q.x, y: q.y, z: q.z, w: q.w }, true);
    this.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    this.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    for (const w of this.wheels) {
      w.omega = 0;
      w.comp = w.staticComp;
      w.lastComp = w.staticComp;
    }
    this.speedMS = 0;
    if (this.transmission === 'Manual') this.gear = 0;
    this.syncVisuals(0);
  }

  getGearText() {
    if (this.transmission === 'Manual') {
      if (this.gear === -1) return 'R';
      if (this.gear === 0) return 'N';
      return String(this.gear);
    }
    if (this.selector === 'D') return `D${Math.max(1, this.gear)}`;
    return this.selector;
  }

  getRatio() {
    if (this.transmission === 'Manual') {
      if (this.gear === -1) return -this.C.reverseRatio;
      if (this.gear >= 1) return this.C.gears[this.gear - 1];
      return 0;
    }
    if (this.selector === 'D') return this.C.gears[Math.max(0, this.gear - 1)];
    if (this.selector === 'R') return -this.C.reverseRatio;
    return 0;
  }

  shiftUp() {
    const effClutch = this.autoClutch ? 1.0 : this.clutchPedal;
    if (this.transmission === 'Manual') {
      if (effClutch < this.C.clutchShiftMin) {
        this.say('⚠️ Đạp hết côn (Left Shift) rồi mới sang số!');
        return false;
      }
      if (this.gear === -1) {
        this.gear = 0;
      } else if (this.gear < this.C.gears.length) {
        if (this.gear === 0 && this.speedMS < -1.5) {
          this.say('Dừng hẳn xe lùi rồi mới vào số 1');
          return false;
        }
        this.gear++;
      }
      return true;
    } else {
      const order = ['P', 'R', 'N', 'D'];
      const idx = order.indexOf(this.selector);
      if (idx < order.length - 1) {
        this.selector = order[idx + 1];
        if (this.selector === 'D') this.gear = 1;
        return true;
      }
      return false;
    }
  }

  shiftDown() {
    const effClutch = this.autoClutch ? 1.0 : this.clutchPedal;
    if (this.transmission === 'Manual') {
      if (effClutch < this.C.clutchShiftMin) {
        this.say('⚠️ Đạp hết côn (Left Shift) rồi mới về số!');
        return false;
      }
      if (this.gear === 0) {
        if (Math.abs(this.speedMS) > 1.2) {
          this.say('Dừng hẳn xe rồi mới vào số lùi (R)');
          return false;
        }
        this.gear = -1;
      } else if (this.gear > -1) {
        this.gear--;
      }
      return true;
    } else {
      const order = ['P', 'R', 'N', 'D'];
      const idx = order.indexOf(this.selector);
      if (idx > 0) {
        if ((order[idx - 1] === 'R' || order[idx - 1] === 'P') && Math.abs(this.speedMS) > 1.2) {
          this.say('Dừng hẳn xe rồi mới chuyển về ' + order[idx - 1]);
          return false;
        }
        this.selector = order[idx - 1];
        return true;
      }
      return false;
    }
  }

  updateIgnition(dt, held) {
    if (held) {
      this.ignitionHeldTime += dt;
      if (!this.engineOn && !this.ignitionUsed) {
        const effClutch = this.autoClutch ? 1.0 : this.clutchPedal;
        const ok =
          this.transmission === 'Manual'
            ? this.gear === 0 || effClutch >= 0.8
            : (this.selector === 'P' || this.selector === 'N') && this.brakePedal >= 0.25;
        if (!ok) {
          this.cranking = false;
          if (this.ignitionHeldTime < dt * 2.5) {
            this.say(
              this.transmission === 'Manual'
                ? '⚠️ Đạp hết côn (kéo cần phải / Left Shift) hoặc về N rồi mới đề máy!'
                : '⚠️ Về P/N và đạp phanh rồi mới đề máy!'
            );
          }
        } else {
          this.cranking = true;
          this.rpm = 340;
          this.engineOmega = (340 * Math.PI * 2) / 60;
          if (this.ignitionHeldTime >= 0.48) {
            this.cranking = false;
            this.engineOn = true;
            this.ignitionUsed = true;
            this.rpm = this.C.idleRPM + 220;
            this.engineOmega = (this.rpm * Math.PI * 2) / 60;
            this.say('🟢 Máy đã nổ! Kéo cần phải (côn) + RB vào số 1.');
          }
        }
      } else if (this.engineOn && !this.ignitionUsed && this.ignitionHeldTime >= 1.0 && Math.abs(this.speedMS) < 1.0) {
        this.engineOn = false;
        this.ignitionUsed = true;
        this.rpm = 0;
        this.engineOmega = 0;
        this.say('Đã tắt máy.');
      }
    } else {
      this.cranking = false;
      this.ignitionHeldTime = 0;
      this.ignitionUsed = false;
    }
  }

  toggleIgnition() {
    if (this.engineOn) {
      if (Math.abs(this.speedMS) > 1.5) {
        this.say('Không tắt máy khi xe đang chạy!');
        return;
      }
      this.engineOn = false;
      this.rpm = 0;
      this.engineOmega = 0;
      this.say('Đã tắt máy.');
      return;
    }
    const effClutch = this.autoClutch ? 1.0 : this.clutchPedal;
    if (this.transmission === 'Manual' && this.gear !== 0 && effClutch < 0.8) {
      this.say('⚠️ Về số N hoặc đạp hết côn rồi mới đề máy!');
      return;
    }
    this.cranking = true;
    this.crankTimer = 0.48;
    this.rpm = 320;
    this.say('Đang đề máy...');
  }

  step(dt, controls) {
    // IMPORTANT: Clear persistent Rapier force/torque accumulators from previous step!
    this.body.resetForces(true);
    this.body.resetTorques(true);

    const C = this.C;
    this.throttle = clamp(controls.throttle, 0, 1);
    this.brakePedal = clamp(controls.brake, 0, 1);
    this.steerAngle = clamp(controls.steerAngle, -THREE.MathUtils.degToRad(C.maxSteerDeg), THREE.MathUtils.degToRad(C.maxSteerDeg));
    this.horn = !!controls.horn;

    // Auto-clutch assist option for smooth keyboard driving if toggled
    if (this.transmission === 'Manual') {
      if (this.autoClutch) {
        if (this.gear === 0) {
          this.clutchPedal = 0;
        } else {
          const targetBite = this.throttle > 0.05
            ? clamp(1.0 - (this.rpm - 950) / 850, 0, 0.72)
            : (Math.abs(this.speedMS) < 2.2 ? 1.0 : 0.0);
          this.clutchPedal += (targetBite - this.clutchPedal) * Math.min(1, dt * 10);
        }
      } else {
        this.clutchPedal = clamp(controls.clutch, 0, 1);
      }
    } else {
      this.clutchPedal = 0;
    }

    // Hold-to-crank / hold-to-stop ignition (D-pad Up / I key)
    if (controls.ignitionHeld !== undefined) {
      this.updateIgnition(dt, !!controls.ignitionHeld);
    }

    // TCS throttle trim when drive wheels spin excessively
    this.tcsActive = false;
    if (this.tcs && this.tireSlip > 0.32 && this.throttle > 0.2) {
      this.throttle *= 0.45;
      this.tcsActive = true;
    }

    // Starter cranking (from UI button click)
    if (this.cranking && this.crankTimer > 0) {
      this.crankTimer -= dt;
      this.rpm = 340;
      this.engineOmega = (340 * Math.PI * 2) / 60;
      if (this.crankTimer <= 0) {
        this.cranking = false;
        this.engineOn = true;
        this.rpm = C.idleRPM + 220;
        this.engineOmega = (this.rpm * Math.PI * 2) / 60;
        this.say('🟢 Máy đã nổ! Đạp côn (Left Shift) + E vào số 1.');
      }
    }

    // Read chassis pose & velocities from Rapier
    const t = this.body.translation();
    const r = this.body.rotation();
    const lv = this.body.linvel();
    const av = this.body.angvel();

    const q = new THREE.Quaternion(r.x, r.y, r.z, r.w);
    const pos = new THREE.Vector3(t.x, t.y, t.z);
    const linVel = new THREE.Vector3(lv.x, lv.y, lv.z);
    const angVel = new THREE.Vector3(av.x, av.y, av.z);

    const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(q);
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(q);
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(q);
    const down = up.clone().negate();

    this.speedMS = linVel.dot(forward);

    // Automatic transmission shift logic
    if (this.transmission === 'Auto' && this.selector === 'D' && this.engineOn) {
      if (this.rpm > 4800 && this.gear < C.gears.length) this.gear++;
      else if (this.rpm < 1550 && this.gear > 1) this.gear--;
    }

    // 1. Raycast Suspension for 4 Wheels
    const maxRay = C.restLength + C.wheelRadius + 0.12;
    for (const w of this.wheels) {
      w.steer = w.front ? ackermann(this.steerAngle, w.isLeft, C.wheelbase, C.trackFront) : 0;
      const worldMount = w.mount.clone().applyQuaternion(q).add(pos);
      const ray = new this.RAPIER.Ray(
        { x: worldMount.x, y: worldMount.y, z: worldMount.z },
        { x: down.x, y: down.y, z: down.z }
      );
      const hit = this.world.castRay(ray, maxRay, true, undefined, undefined, this.chassisCollider, this.body);
      w.lastComp = w.comp;
      if (hit && hit.timeOfImpact <= C.restLength + C.wheelRadius) {
        w.grounded = true;
        const suspLen = Math.max(0.10, hit.timeOfImpact - C.wheelRadius);
        w.comp = clamp(C.restLength - suspLen, 0, C.restLength - 0.10);
        w.hitPoint = worldMount.clone().addScaledVector(down, hit.timeOfImpact);
      } else {
        w.grounded = false;
        w.comp = 0;
        w.fz = 0;
        w.hitPoint = null;
      }
    }

    // Anti-roll bar forces (FL-FR and RL-RR)
    const arFront = (this.wheels[0].comp - this.wheels[1].comp) * C.antiRollFront;
    const arRear = (this.wheels[2].comp - this.wheels[3].comp) * C.antiRollRear;
    const arForces = [arFront, -arFront, arRear, -arRear];
    const maxWheelFz = C.mass * 9.81 * 1.35; // Prevent physics spike on teleport/curb impact

    for (let i = 0; i < 4; i++) {
      const w = this.wheels[i];
      if (!w.grounded) continue;
      const compVel = clamp((w.comp - w.lastComp) / dt, -3.5, 3.5);
      const dCoeff = compVel >= 0 ? w.damperBump : w.damperRebound;
      let fSusp = w.comp * w.springK + compVel * dCoeff + arForces[i];
      const over = w.comp - (w.staticComp + C.maxJounce * 0.75);
      if (over > 0) fSusp += over * 22000;
      w.fz = clamp(fSusp, 0, maxWheelFz);
    }

    // 2. Engine, Clutch & FWD Drivetrain
    const ratio = this.getRatio();
    const totalRatio = ratio * C.finalDrive;
    const frontOmegaAvg = (this.wheels[0].omega + this.wheels[1].omega) * 0.5;

    // Clutch engagement factor (0 = disengaged, 1 = fully locked)
    let clutchEngage = 0;
    if (this.transmission === 'Manual') {
      if (ratio !== 0) {
        clutchEngage = clamp((C.clutchBiteEnd - this.clutchPedal) / (C.clutchBiteEnd - C.clutchBiteStart), 0, 1);
      }
    } else if (this.selector === 'D' || this.selector === 'R') {
      // Torque converter coupling
      clutchEngage = clamp((this.rpm - 750) / 900, 0.14, 1.0);
    }

    let driveWheelTorqueEach = 0;
    if (this.engineOn) {
      const curRpm = Math.max(250, (this.engineOmega * 60) / (Math.PI * 2));
      const maxT = sampleCurve(C.torqueCurve, curRpm);
      const thrShaped = Math.pow(this.throttle, C.throttleExp);
      let engTorque = thrShaped * maxT;

      // Electronic idle air governor
      if (curRpm < C.idleRPM) {
        const idleBoost = clamp((C.idleRPM - curRpm) * C.idleGain, 0, C.idleTorqueMax);
        engTorque = Math.max(engTorque, idleBoost);
      }
      // Rev limiter at 6350 RPM
      if (curRpm > C.redlineRPM) {
        engTorque *= clamp(1 - (curRpm - C.redlineRPM) / 140, 0, 1);
      }
      const frictionT = C.frictionBase + curRpm * C.frictionPerRPM;
      const netEngineT = engTorque - frictionT;

      if (Math.abs(totalRatio) > 0.01 && clutchEngage > 0.005) {
        const coupledEngineOmega = frontOmegaAvg * totalRatio;
        const omegaDiff = this.engineOmega - coupledEngineOmega;
        const maxCap = clutchEngage * C.clutchMaxTorque;
        const clutchT = clamp(omegaDiff * 14.0 + netEngineT * clutchEngage, -maxCap, maxCap);
        this.clutchSlip = clamp(Math.abs(omegaDiff) / 120, 0, 1) * clutchEngage;

        this.engineOmega += ((netEngineT - clutchT) / C.engineInertia) * dt;
        const totalWheelT = clutchT * totalRatio * C.drivetrainEff;
        driveWheelTorqueEach = totalWheelT * 0.5;
      } else {
        this.clutchSlip = 0;
        this.engineOmega += (netEngineT / C.engineInertia) * dt;
      }

      this.rpm = (this.engineOmega * 60) / (Math.PI * 2);

      // Realistic Manual Stall check!
      if (this.transmission === 'Manual' && !this.autoClutch && this.rpm < C.stallRPM && clutchEngage > 0.35) {
        this.engineOn = false;
        this.engineOmega = 0;
        this.rpm = 0;
        this.say('💥 Chết máy! Nhả ga, đạp hết côn (Left Shift) hoặc về N rồi giữ I để đề lại.');
      } else {
        this.engineOmega = Math.max((380 * Math.PI * 2) / 60, this.engineOmega);
        this.rpm = (this.engineOmega * 60) / (Math.PI * 2);
      }
    } else {
      this.clutchSlip = 0;
      if (!this.cranking) {
        this.engineOmega = Math.max(0, this.engineOmega - 65 * dt);
        this.rpm = (this.engineOmega * 60) / (Math.PI * 2);
      }
    }

    // 3. Apply Suspension + Pacejka Tire Forces to Rapier Chassis
    this.absActive = false;
    let maxSlip = 0;

    for (const w of this.wheels) {
      if (!w.grounded) {
        w.omega *= 0.98;
        continue;
      }

      // Wheel contact velocity: v_point = v_cm + omega x r
      const rVec = w.hitPoint.clone().sub(pos);
      const ptVel = linVel.clone().add(new THREE.Vector3().crossVectors(angVel, rVec));

      // Wheel local horizontal axes
      const wForward = forward.clone().applyAxisAngle(up, w.steer).normalize();
      const wRight = new THREE.Vector3().crossVectors(wForward, up).normalize();

      const vx = ptVel.dot(wForward);
      const vy = ptVel.dot(wRight);

      // Braking torque with closed-loop ABS
      let brakeF = this.brakePedal * C.brakeForce * (w.front ? C.brakeBias : 1 - C.brakeBias) * 0.5;
      if (!w.front && this.parkingBrake) brakeF += C.handbrakeForce * 0.5;
      if (this.transmission === 'Auto' && this.selector === 'P' && w.front) brakeF += 6000;

      const wheelDriveT = w.front ? driveWheelTorqueEach : 0;
      const maxTireF = w.fz * C.grip * (w.front ? C.gripFront : C.gripRear);

      // Integrate wheel angular speed
      const freeRollingOmega = vx / C.wheelRadius;
      if (Math.abs(wheelDriveT) > 1 || brakeF > 5) {
        const slipSpeed = w.omega * C.wheelRadius - vx;
        const refV = Math.max(Math.abs(vx), 2.2);
        let kappa = slipSpeed / refV;

        // Closed-loop ABS prevents lockup under heavy braking
        if (this.abs && this.brakePedal > 0.1 && !this.parkingBrake && kappa < -C.peakSlipRatio * 1.18 && Math.abs(vx) > 2.0) {
          brakeF *= 0.25;
          this.absActive = true;
        }

        const fxNorm = Math.sin(1.45 * Math.atan(kappa / C.peakSlipRatio));
        let fx = clamp(fxNorm * maxTireF, -maxTireF, maxTireF);

        // Apply drive & brake torques to wheel angular velocity
        const brakeSign = Math.abs(w.omega) > 0.2 ? Math.sign(w.omega) : Math.sign(vx);
        const netWheelT = wheelDriveT - fx * C.wheelRadius - brakeSign * brakeF * C.wheelRadius;
        w.omega += (netWheelT / C.wheelInertia) * dt;

        // Clamp full stop lock when stationary with brake/handbrake
        if (brakeF > 400 && Math.abs(vx) < 0.7 && Math.abs(wheelDriveT) < 35) {
          w.omega = 0;
          fx = clamp(-vx * this.C.mass * 3.5, -brakeF, brakeF);
        }

        // Lateral cornering force (Pacejka)
        const peakAlpha = THREE.MathUtils.degToRad(w.front ? C.peakSlipAngleDegFront : C.peakSlipAngleDegRear);
        const alpha = Math.atan2(vy, Math.max(Math.abs(vx), 1.6));
        const fyNorm = -Math.sin(1.4 * Math.atan(alpha / peakAlpha));
        let fy = fyNorm * maxTireF;
        if (Math.abs(vx) < 0.8 && brakeF > 300) {
          fy = clamp(-vy * this.C.mass * 3.5, -maxTireF, maxTireF);
        }

        // Friction ellipse coupling
        const tot = Math.hypot(fx, fy);
        if (tot > maxTireF && tot > 1e-3) {
          const s = maxTireF / tot;
          fx *= s;
          fy *= s;
        }

        maxSlip = Math.max(maxSlip, Math.min(1, Math.hypot(kappa, alpha) * 1.4));

        // Rolling resistance
        const fRoll = -Math.sign(vx) * w.fz * C.rollingResistance * clamp(Math.abs(vx), 0, 1);

        const totalForce = up.clone().multiplyScalar(w.fz)
          .addScaledVector(wForward, fx + fRoll)
          .addScaledVector(wRight, fy);

        // Apply at lowered roll-center height near chassis to prevent artificial tip-over
        const forcePt = pos.clone()
          .addScaledVector(right, w.mount.x)
          .addScaledVector(forward, -w.mount.z)
          .addScaledVector(up, -0.16);

        this.body.addForceAtPoint(
          { x: totalForce.x, y: totalForce.y, z: totalForce.z },
          { x: forcePt.x, y: forcePt.y, z: forcePt.z },
          true
        );
      } else {
        w.omega += (freeRollingOmega - w.omega) * Math.min(1, dt * 18);
        const peakAlpha = THREE.MathUtils.degToRad(w.front ? C.peakSlipAngleDegFront : C.peakSlipAngleDegRear);
        const alpha = Math.atan2(vy, Math.max(Math.abs(vx), 1.6));
        const fy = -Math.sin(1.4 * Math.atan(alpha / peakAlpha)) * maxTireF;
        const fRoll = -vx * 18 - Math.sign(vx) * w.fz * C.rollingResistance * clamp(Math.abs(vx), 0, 1);

        maxSlip = Math.max(maxSlip, Math.min(1, Math.abs(alpha) * 1.6));

        const totalForce = up.clone().multiplyScalar(w.fz)
          .addScaledVector(wForward, fRoll)
          .addScaledVector(wRight, fy);

        const forcePt = pos.clone()
          .addScaledVector(right, w.mount.x)
          .addScaledVector(forward, -w.mount.z)
          .addScaledVector(up, -0.16);

        this.body.addForceAtPoint(
          { x: totalForce.x, y: totalForce.y, z: totalForce.z },
          { x: forcePt.x, y: forcePt.y, z: forcePt.z },
          true
        );
      }

      w.spin -= w.omega * dt;
    }

    this.tireSlip = maxSlip;

    // Aerodynamic drag
    const speedSq = linVel.lengthSq();
    if (speedSq > 0.1) {
      const dragVec = linVel.clone().normalize().multiplyScalar(-C.dragCoef * speedSq);
      this.body.addForce({ x: dragVec.x, y: dragVec.y, z: dragVec.z }, true);
    }

    this.syncVisuals(dt);
  }

  syncVisuals() {
    const t = this.body.translation();
    const r = this.body.rotation();
    this.carGroup.position.set(t.x, t.y, t.z);
    this.carGroup.quaternion.set(r.x, r.y, r.z, r.w);

    for (const w of this.wheels) {
      const suspExt = this.C.restLength - w.comp;
      w.steerNode.position.set(w.mount.x, w.mount.y - suspExt, w.mount.z);
      w.steerNode.rotation.y = w.steer;
      w.spinNode.rotation.x = w.spin;
    }

    if (this.steeringSpinner) {
      this.steeringSpinner.rotation.z = this.steerAngle * this.C.steeringRatio;
    }

    // Emissive Vehicle Lights
    const blinkOn = Math.floor(performance.now() / 360) % 2 === 0;
    const isBrake = this.brakePedal > 0.05;
    const isRev = (this.transmission === 'Manual' && this.gear === -1) || (this.transmission === 'Auto' && this.selector === 'R');
    const isTurnL = blinkOn && (this.turnSignal === -1 || this.turnSignal === 2);
    const isTurnR = blinkOn && (this.turnSignal === 1 || this.turnSignal === 2);

    this.lightMats.head.forEach((m) => {
      m.emissive = new THREE.Color(this.headlightsOn ? 0xfff8e0 : 0x000000);
      m.emissiveIntensity = this.headlightsOn ? 2.4 : 0;
    });
    if (this.headSpotL && this.headSpotR) {
      const inten = this.headlightsOn ? 55 : 0;
      this.headSpotL.intensity = inten;
      this.headSpotR.intensity = inten;
    }
    this.lightMats.brake.forEach((m) => {
      m.emissive = new THREE.Color(isBrake ? 0xff1e1e : (this.headlightsOn ? 0x660808 : 0x000000));
      m.emissiveIntensity = isBrake ? 2.8 : 0.9;
    });
    this.lightMats.rev.forEach((m) => {
      m.emissive = new THREE.Color(isRev ? 0xffffff : 0x000000);
      m.emissiveIntensity = isRev ? 2.0 : 0;
    });
    this.lightMats.turnL.forEach((m) => {
      m.emissive = new THREE.Color(isTurnL ? 0xff9900 : 0x000000);
      m.emissiveIntensity = isTurnL ? 2.5 : 0;
    });
    this.lightMats.turnR.forEach((m) => {
      m.emissive = new THREE.Color(isTurnR ? 0xff9900 : 0x000000);
      m.emissiveIntensity = isTurnR ? 2.5 : 0;
    });
  }
}
