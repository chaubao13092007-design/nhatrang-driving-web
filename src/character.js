import * as THREE from 'three';
import { versioned } from './core/asset_versions.js';

const WALK_SPEED = 2.1;
const RUN_SPEED = 5.1;
const GRAVITY = 14.5;
const JUMP_SPEED = 5.1;
const STEP_UP = 0.52;
const BODY_RADIUS = 0.34;
const CAM_DIST = 3.6;
const CAM_TARGET_Y = 1.46;
const EYE_Y = 1.60;

function wrapAngleDiff(target, cur) {
  let d = (target - cur) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}

export class PlayerCharacter {
  constructor({ RAPIER, world, scene, car, map }) {
    this.RAPIER = RAPIER;
    this.world = world;
    this.scene = scene;
    this.car = car;
    this.map = map;

    this.root = new THREE.Group();
    this.root.name = 'PlayerCharacter';
    this.root.visible = false;
    this.scene.add(this.root);

    this.model = null;
    this.mixer = null;
    this.actions = {};
    this.curAction = null;
    this.curAnim = 'Idle';
    this.loaded = false;
    this.loadingPromise = null;

    this.active = false;
    this.pos = new THREE.Vector3();
    this.yaw = 0; // rad, 0 = facing -Z (matches Three.js / ViosVehicle)
    this.vy = 0;
    this.grounded = true;
    this.speed = 0;

    this.camYaw = 0;
    this.camPitch = 14; // deg
    this.firstPerson = false;

    this._lastPrep = new THREE.Vector3(1e9, 0, 1e9);
    this._tmpOrigin = { x: 0, y: 0, z: 0 };
    this._tmpDir = { x: 0, y: -1, z: 0 };
    this._tmpRay = new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 });
    this._camGoal = new THREE.Vector3();
    this._camTarget = new THREE.Vector3();
  }

  load(loader, url = versioned('./assets/models/player_char.glb')) {
    if (this.loadingPromise) return this.loadingPromise;
    this.loadingPromise = new Promise((resolve, reject) => {
      loader.load(
        url,
        (gltf) => {
          this.model = gltf.scene;
          this.model.traverse((o) => {
            if (o.isMesh) {
              o.castShadow = true;
              o.receiveShadow = true;
              if (o.isSkinnedMesh) o.frustumCulled = false;
              if (o.material) {
                o.material.side = THREE.FrontSide;
              }
            }
          });
          this.root.add(this.model);

          this.mixer = new THREE.AnimationMixer(this.model);
          for (const clip of gltf.animations || []) {
            const act = this.mixer.clipAction(clip);
            if (clip.name === 'Jump') {
              act.setLoop(THREE.LoopOnce, 1);
              act.clampWhenFinished = true;
            } else {
              act.setLoop(THREE.LoopRepeat, Infinity);
            }
            this.actions[clip.name] = act;
          }
          if (this.actions.Idle) {
            this.actions.Idle.play();
            this.curAction = this.actions.Idle;
            this.curAnim = 'Idle';
          }
          this.loaded = true;
          resolve(this);
        },
        undefined,
        reject
      );
    });
    return this.loadingPromise;
  }

  _castGround(x, startY, maxDist = 6.0) {
    const r = this._tmpRay;
    r.origin.x = x;
    r.origin.y = startY;
    r.origin.z = this.pos.z;
    r.dir.x = 0;
    r.dir.y = -1;
    r.dir.z = 0;
    const hit = this.world.castRay(r, maxDist, true);
    if (!hit) return null;
    const toi = hit.timeOfImpact ?? hit.toi ?? maxDist;
    return startY - toi;
  }

  _castRayXYZ(ox, oy, oz, dx, dy, dz, maxDist) {
    const r = this._tmpRay;
    r.origin.x = ox;
    r.origin.y = oy;
    r.origin.z = oz;
    r.dir.x = dx;
    r.dir.y = dy;
    r.dir.z = dz;
    const hit = this.world.castRay(r, maxDist, true);
    if (!hit) return null;
    return {
      toi: hit.timeOfImpact ?? hit.toi ?? maxDist,
      collider: hit.collider,
    };
  }

  _castGroundAt(x, z, startY, maxDist = 6.0) {
    const h = this._castRayXYZ(x, startY, z, 0, -1, 0, maxDist);
    return h ? startY - h.toi : null;
  }

  _isBlockedAt(x, y, z) {
    // Check 4 cardinal directions + short clearance at chest height
    const dirs = [
      [1, 0], [-1, 0], [0, 1], [0, -1],
    ];
    for (const [dx, dz] of dirs) {
      const h = this._castRayXYZ(x, y + 1.0, z, dx, 0, dz, BODY_RADIUS + 0.12);
      if (h && h.toi < BODY_RADIUS + 0.08) return true;
    }
    return false;
  }

  enterOnFoot() {
    if (!this.loaded) return { ok: false, msg: 'Đang tải mô hình nhân vật...' };
    const lv = this.car.body?.linvel?.();
    const hSpeed = lv ? Math.hypot(lv.x, lv.z) : Math.abs(this.car.speedMS);
    if (hSpeed > 1.4) {
      return { ok: false, msg: 'Hãy dừng hẳn xe trước khi xuống xe đi bộ!' };
    }
    this.car.parkingBrake = true;

    const cp = this.car.carGroup.position;
    const cq = this.car.carGroup.quaternion;
    const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(cq);
    const carYaw = Math.atan2(-fwd.x, -fwd.z);

    // Try driver side (left), then passenger side (right), then behind car
    const candidates = [
      new THREE.Vector3(-1.65, 0, -0.10),
      new THREE.Vector3(1.65, 0, -0.10),
      new THREE.Vector3(0, 0, 3.60),
      new THREE.Vector3(0, 0, -3.60),
    ];

    let chosen = null;
    for (const local of candidates) {
      const wp = local.clone().applyQuaternion(cq).add(cp);
      const gy = this._castGroundAt(wp.x, wp.z, cp.y + 2.2, 6.0);
      if (gy === null) continue;
      if (Math.abs(gy - cp.y) > 2.2) continue;
      if (!this._isBlockedAt(wp.x, gy, wp.z)) {
        chosen = new THREE.Vector3(wp.x, gy, wp.z);
        break;
      }
    }
    if (!chosen) {
      const fallback = candidates[0].clone().applyQuaternion(cq).add(cp);
      const gy = this._castGroundAt(fallback.x, fallback.z, cp.y + 2.5, 8.0);
      chosen = new THREE.Vector3(fallback.x, gy ?? cp.y, fallback.z);
    }

    this.pos.copy(chosen);
    this.yaw = carYaw;
    this.camYaw = carYaw;
    this.camPitch = 14;
    this.vy = 0;
    this.speed = 0;
    this.grounded = true;
    this.firstPerson = false;
    this.active = true;
    this._lastPrep.copy(this.pos);

    this.root.position.copy(this.pos);
    this.root.rotation.set(0, this.yaw, 0);
    this.root.visible = true;
    this._playAnim('Idle', 0.1, 1.0);
    return { ok: true };
  }

  exitOnFoot({ force = false } = {}) {
    if (!this.active) return { ok: true };
    if (!force) {
      const d = this.distanceToCar();
      if (d > 5.5) {
        return {
          ok: false,
          msg: `Cách xe ${Math.round(d)} m — lại gần xe hơn rồi bấm P (hoặc bấm R / phím 1–6 để về xe)`,
        };
      }
    }
    this.active = false;
    this.root.visible = false;
    this.speed = 0;
    return { ok: true };
  }

  distanceToCar() {
    const cp = this.car.carGroup.position;
    const dx = this.pos.x - cp.x;
    const dz = this.pos.z - cp.z;
    return Math.hypot(dx, dz);
  }

  _playAnim(name, fade = 0.16, timeScale = 1.0) {
    const next = this.actions[name] || this.actions.Idle;
    if (!next) return;
    if (this.curAction !== next) {
      next.reset();
      next.setEffectiveTimeScale(timeScale);
      next.setEffectiveWeight(1.0);
      next.play();
      if (this.curAction) this.curAction.crossFadeTo(next, fade, false);
      this.curAction = next;
      this.curAnim = name;
    } else {
      next.setEffectiveTimeScale(timeScale);
    }
  }

  _moveHorizontal(mx, mz) {
    const len = Math.hypot(mx, mz);
    if (len < 1e-5) return;
    const nx = mx / len;
    const nz = mz / len;
    const maxDist = len + BODY_RADIUS;

    // Check waist & chest heights so curbs don't block movement
    const hitW = this._castRayXYZ(this.pos.x, this.pos.y + 0.78, this.pos.z, nx, 0, nz, maxDist);
    const hitC = this._castRayXYZ(this.pos.x, this.pos.y + 1.30, this.pos.z, nx, 0, nz, maxDist);
    const blocked = (hitW && hitW.toi < maxDist) || (hitC && hitC.toi < maxDist);
    if (!blocked) {
      this.pos.x += mx;
      this.pos.z += mz;
      return;
    }
    // Slide along X or Z axis separately if blocked diagonally
    if (Math.abs(mx) > 1e-4) {
      const sx = Math.sign(mx);
      const dx = Math.abs(mx) + BODY_RADIUS;
      const hx = this._castRayXYZ(this.pos.x, this.pos.y + 0.90, this.pos.z, sx, 0, 0, dx);
      if (!hx || hx.toi >= dx) this.pos.x += mx;
    }
    if (Math.abs(mz) > 1e-4) {
      const sz = Math.sign(mz);
      const dz = Math.abs(mz) + BODY_RADIUS;
      const hz = this._castRayXYZ(this.pos.x, this.pos.y + 0.90, this.pos.z, 0, 0, sz, dz);
      if (!hz || hz.toi >= dz) this.pos.z += mz;
    }
  }

  step(dt, input, camera) {
    if (!this.active) return;

    // Orbit camera yaw/pitch
    this.camYaw -= input.orbitYawDelta || 0;
    this.camPitch = THREE.MathUtils.clamp(this.camPitch + (input.orbitPitchDelta || 0), -18, 62);

    if (!input.paused) {
      // Stream city tiles & colliders as player walks around Nha Trang
      if (this.pos.distanceToSquared(this._lastPrep) > 225 && this.map?.prepareAt) {
        this._lastPrep.copy(this.pos);
        this.map.prepareAt(this.pos.x, this.pos.z);
      }

      const fIn = input.fwd || 0;
      const rIn = input.right || 0;
      const mag = Math.min(1, Math.hypot(fIn, rIn));

      const camFwdX = -Math.sin(this.camYaw);
      const camFwdZ = -Math.cos(this.camYaw);
      const camRightX = Math.cos(this.camYaw);
      const camRightZ = -Math.sin(this.camYaw);

      let wishX = camFwdX * fIn + camRightX * rIn;
      let wishZ = camFwdZ * fIn + camRightZ * rIn;
      const wLen = Math.hypot(wishX, wishZ);
      if (wLen > 1e-4) { wishX /= wLen; wishZ /= wLen; }

      const targetSpeed = mag > 0.04 ? (input.sprint ? RUN_SPEED : WALK_SPEED) * mag : 0;
      const accel = this.grounded ? 14.0 : 5.0;
      this.speed += (targetSpeed - this.speed) * Math.min(1, dt * accel);

      if (this.speed > 0.03 && wLen > 1e-4) {
        this._moveHorizontal(wishX * this.speed * dt, wishZ * this.speed * dt);
        const targetYaw = Math.atan2(-wishX, -wishZ);
        this.yaw += wrapAngleDiff(targetYaw, this.yaw) * Math.min(1, dt * 12.0);
      } else if (this.firstPerson) {
        this.yaw = this.camYaw;
      }

      // Jump & gravity
      if (input.jump && this.grounded) {
        this.vy = JUMP_SPEED;
        this.grounded = false;
        this._playAnim('Jump', 0.08, 1.0);
      }
      this.vy -= GRAVITY * dt;
      this.pos.y += this.vy * dt;

      // Grounding raycast (handles curbs, sloped bridges, hills, sidewalks)
      const gy = this._castGroundAt(this.pos.x, this.pos.z, this.pos.y + STEP_UP + 0.65, 6.0);
      if (gy !== null && this.vy <= 0 && this.pos.y <= gy + (this.grounded ? STEP_UP * 0.85 : 0.14) && this.pos.y >= gy - 1.8) {
        this.pos.y = gy;
        this.vy = 0;
        this.grounded = true;
      } else if (gy === null || this.pos.y > gy + 0.25) {
        this.grounded = false;
      }

      // Safety net if somehow falling off map edge
      if (this.pos.y < this.car.carGroup.position.y - 30 || this.pos.y < -40) {
        this.enterOnFoot();
      }

      // Animation state machine
      if (!this.grounded) {
        this._playAnim('Jump', 0.1, 1.0);
      } else if (this.speed > 3.25) {
        this._playAnim('Run', 0.14, THREE.MathUtils.clamp(this.speed / RUN_SPEED, 0.78, 1.18));
      } else if (this.speed > 0.18) {
        this._playAnim('Walk', 0.16, THREE.MathUtils.clamp(this.speed / WALK_SPEED, 0.65, 1.35));
      } else {
        this._playAnim('Idle', 0.20, 1.0);
      }
      if (this.mixer) this.mixer.update(dt);
    }

    this.root.position.copy(this.pos);
    this.root.rotation.set(0, this.yaw, 0);
    this.root.visible = !this.firstPerson;

    // Camera placement
    if (this.firstPerson) {
      camera.position.set(this.pos.x, this.pos.y + EYE_Y, this.pos.z);
      const q = new THREE.Quaternion().setFromEuler(
        new THREE.Euler(THREE.MathUtils.degToRad(-this.camPitch + 8), this.camYaw, 0, 'YXZ')
      );
      camera.quaternion.copy(q);
    } else {
      const pitchRad = THREE.MathUtils.degToRad(this.camPitch);
      const cp = Math.cos(pitchRad);
      const sp = Math.sin(pitchRad);
      this._camTarget.set(this.pos.x, this.pos.y + CAM_TARGET_Y, this.pos.z);
      const dirX = Math.sin(this.camYaw) * cp;
      const dirY = sp;
      const dirZ = Math.cos(this.camYaw) * cp;

      // Wall pullback raycast so camera doesn't clip inside buildings
      let dist = CAM_DIST;
      const hit = this._castRayXYZ(
        this._camTarget.x, this._camTarget.y, this._camTarget.z,
        dirX, dirY, dirZ, CAM_DIST
      );
      if (hit && hit.toi > 0.45 && hit.toi < CAM_DIST) {
        dist = Math.max(0.65, hit.toi - 0.28);
      }
      this._camGoal.set(
        this._camTarget.x + dirX * dist,
        Math.max(this.pos.y + 0.35, this._camTarget.y + dirY * dist),
        this._camTarget.z + dirZ * dist
      );
      camera.position.lerp(this._camGoal, Math.min(1, 1 - Math.exp(-18 * dt)));
      camera.lookAt(this._camTarget);
    }
  }
}
