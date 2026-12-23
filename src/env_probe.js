import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

// Phản chiếu cảnh thật quanh xe (nhà, cây, đèn, trời) lên sơn, kính, mâm: chụp 6 mặt cảnh từ chỗ xe đang đứng, mỗi khung
// 1 mặt cho khỏi khựng, khung thứ 7 lọc mờ theo độ nhám (PMREM), rồi hoà dần sang ảnh mới trong 0,3 giây.
const SIZE = 256, FADE = 0.3, MOVE = 3.5;

export class EnvProbe {
  constructor(renderer, scene) {
    this.renderer = renderer;
    this.scene = scene;
    this.cube = new THREE.WebGLCubeRenderTarget(SIZE, { type: THREE.HalfFloatType, generateMipmaps: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    this.cam = new THREE.CubeCamera(0.4, 900, this.cube);
    this.cam.coordinateSystem = renderer.coordinateSystem;
    this.cam.updateCoordinateSystem();
    this.pmrem = new THREE.PMREMGenerator(renderer);
    this.next = null; this.from = null; this.out = null;
    this.face = -1; // -1 nghỉ, 0–5 đang chụp, 6 lọc
    this.t = 1;
    this.last = new THREE.Vector3(1e9, 0, 0);
    this.age = 0;
    this.key = '';
    this.mix = new THREE.ShaderMaterial({
      uniforms: { a: { value: null }, b: { value: null }, k: { value: 1 } },
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: 'uniform sampler2D a, b; uniform float k; varying vec2 vUv; void main() { gl_FragColor = mix(texture2D(a, vUv), texture2D(b, vUv), k); }',
      depthTest: false, depthWrite: false, toneMapped: false, blending: THREE.NoBlending,
    });
    this.quad = new FullScreenQuad(this.mix);
  }

  get texture() { return this.out ? this.out.texture : null; }

  // key đổi (giờ, thời tiết) thì chụp lại dù xe đứng yên. hide: vật không được lọt vào ảnh (chính chiếc xe, mưa, khói...)
  update(dt, pos, key, hide, beforeFace) {
    this.age += dt;
    if (this.face < 0 && (this.last.distanceToSquared(pos) > MOVE * MOVE || key !== this.key || this.age > 5)) {
      this.last.copy(pos); this.key = key; this.age = 0; this.face = 0;
      this.cam.position.copy(pos); this.cam.updateMatrixWorld(true);
    }
    const r = this.renderer, prev = r.getRenderTarget();
    if (this.face >= 0 && this.face < 6) {
      const vis = hide.map((o) => o && o.visible);
      hide.forEach((o) => { if (o) o.visible = false; });
      beforeFace?.();
      const sh = r.shadowMap.autoUpdate;
      r.shadowMap.autoUpdate = false;
      const n = this.out ? 1 : 6; // lần đầu chụp đủ 6 mặt ngay
      for (let i = 0; i < n; i++, this.face++) {
        r.setRenderTarget(this.cube, this.face);
        r.clear();
        r.render(this.scene, this.cam.children[this.face]);
      }
      r.shadowMap.autoUpdate = sh;
      hide.forEach((o, i) => { if (o) o.visible = vis[i]; });
    } else if (this.face === 6) {
      this.next = this.pmrem.fromCubemap(this.cube.texture, this.next);
      if (!this.out) {
        this.out = this.next.clone(); this.from = this.next.clone();
        this.out.scissorTest = this.from.scissorTest = false;
        this._blend(this.next.texture, this.next.texture, 1, this.from);
      } else this._blend(this.out.texture, this.out.texture, 1, this.from);
      this.t = 0; this.face = -1;
    }
    if (this.out && this.t < 1) {
      this.t = Math.min(1, this.t + dt / FADE);
      this._blend(this.from.texture, this.next.texture, this.t, this.out);
    }
    r.setRenderTarget(prev);
  }

  _blend(a, b, k, target) {
    const u = this.mix.uniforms;
    u.a.value = a; u.b.value = b; u.k.value = k;
    target.viewport.set(0, 0, target.width, target.height);
    this.renderer.setRenderTarget(target);
    this.quad.render(this.renderer);
  }

  reset() { this.last.set(1e9, 0, 0); }
}
