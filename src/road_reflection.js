import * as THREE from 'three';

// Phản chiếu gương mặt phẳng (Planar Mirror Reflection) độ phân giải 1/3 cho mặt đường Trần Phú ướt/đêm.
// Chỉ chạy khi đường ướt > 0.42, đồ hoạ != Thấp và xe đang ở Nha Trang → cực nhẹ (~1–2 ms), 0 feedback loop!

export class PlanarRoadReflection {
  constructor(scale = 0.34) {
    this.scale = scale;
    this.active = false;
    this.rt = null;
    this.reflectCam = new THREE.PerspectiveCamera();
    this._fwd = new THREE.Vector3();
    this._look = new THREE.Vector3();
    this._bufSize = new THREE.Vector2(1280, 720);
    this._ensureRT(window.innerWidth || 1280, window.innerHeight || 720);
  }

  _ensureRT(w, h) {
    const rw = Math.max(128, Math.floor(w * this.scale));
    const rh = Math.max(72, Math.floor(h * this.scale));
    if (this.rt && this.rt.width === rw && this.rt.height === rh) return;
    if (this.rt) this.rt.dispose();
    this.rt = new THREE.WebGLRenderTarget(rw, rh, {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      type: THREE.HalfFloatType,
      depthBuffer: true,
      stencilBuffer: false,
    });
    this.rt.texture.generateMipmaps = false;
  }

  setSize(w, h) {
    this._ensureRT(w, h);
  }

  get texture() {
    return this.rt ? this.rt.texture : null;
  }

  update(renderer, scene, mainCam, wantActive, hideList = [], onDisableRoadUniform = null) {
    this.active = false;
    if (!wantActive || !renderer || !scene || !mainCam || !this.rt) return false;
    if (mainCam.position.y < 0.15) return false;

    renderer.getDrawingBufferSize(this._bufSize);
    const rc = this.reflectCam;
    rc.fov = mainCam.fov;
    rc.aspect = mainCam.aspect;
    rc.near = Math.max(0.25, mainCam.near);
    rc.far = Math.min(2600, mainCam.far);
    rc.layers.mask = mainCam.layers.mask;
    rc.updateProjectionMatrix();

    mainCam.getWorldDirection(this._fwd);
    rc.position.set(mainCam.position.x, -mainCam.position.y, mainCam.position.z);
    this._look.set(
      mainCam.position.x + this._fwd.x * 60,
      -(mainCam.position.y + this._fwd.y * 60),
      mainCam.position.z + this._fwd.z * 60
    );
    rc.up.set(0, 1, 0);
    rc.lookAt(this._look);
    rc.updateMatrixWorld(true);

    // Ẩn mặt đường, mặt nước, mưa & hạt để tránh WebGL framebuffer feedback loop và giữ 60 FPS!
    const prevVis = [];
    for (let i = 0; i < hideList.length; i++) {
      const o = hideList[i];
      if (!o) continue;
      prevVis.push([o, o.visible]);
      o.visible = false;
    }
    if (onDisableRoadUniform) onDisableRoadUniform();

    const prevRT = renderer.getRenderTarget();
    const prevAutoClear = renderer.autoClear;
    const prevShadow = renderer.shadowMap.autoUpdate;
    renderer.shadowMap.autoUpdate = false;
    renderer.autoClear = true;
    renderer.setRenderTarget(this.rt);
    renderer.clear(true, true, false);
    renderer.render(scene, rc);
    renderer.setRenderTarget(prevRT);
    renderer.autoClear = prevAutoClear;
    renderer.shadowMap.autoUpdate = prevShadow;

    for (let i = 0; i < prevVis.length; i++) prevVis[i][0].visible = prevVis[i][1];
    this.active = true;
    return true;
  }

  get drawingBufferSize() {
    return this._bufSize;
  }
}
