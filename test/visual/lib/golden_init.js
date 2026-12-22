// Chạy TRƯỚC mọi mã của trang (page.addInitScript) cho kịch bản golden: cố định ngẫu nhiên + đồng hồ, vòng lặp game
// (hàm `animate` trong main.js) chỉ chạy khi bộ thử gọi __golden.step(n), mỗi khung đúng 50 ms giả. Nhờ vậy ảnh không
// phụ thuộc máy vẽ nhanh hay chậm.
(cfg) => {
  let seed = 20261223;
  Math.random = () => { // mulberry32
    seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  Date.now = () => 1750000000000; // hạt giống giao thông lấy từ Date.now()
  try {
    localStorage.clear();
    localStorage.setItem('vios.gfx', cfg.gfx || 'Vua');
    localStorage.setItem('vios.gfxAuto', '0');
  } catch { /* trình duyệt chặn lưu */ }

  const raf = window.requestAnimationFrame.bind(window);
  const realNow = performance.now.bind(performance);
  let virtual = null, queue = [];
  performance.now = () => (virtual === null ? realNow() : virtual);
  window.requestAnimationFrame = (cb) => {
    if (cb.name !== 'animate') return raf(cb);
    queue.push(cb);
    return 1;
  };

  const G = window.__golden = {
    ready: () => !!(window.__SIM?.features && document.getElementById('loading-overlay')?.classList.contains('hidden') && queue.length),
    async step(n = 1) {
      for (let i = 0; i < n; i++) {
        virtual = virtual === null ? 1e6 : virtual + 50;
        const q = queue; queue = [];
        await new Promise((r) => raf(() => { q.forEach((cb) => cb(virtual)); r(); }));
      }
    },
    pick(id, v) {
      const s = document.getElementById(id);
      s.value = v;
      s.dispatchEvent(new Event('change'));
    },
    // freeze: bỏ giao thông, người đi bộ, bụi nắng, hải âu (cho kịch bản chụp ảnh)
    setup({ time = 'dawn', weather = 'clear', freeze = true, hideUi = true } = {}) {
      const { ctx } = window.__SIM.features;
      ctx.gfx.auto = false;
      G.pick('time-select', time);
      G.pick('weather-select', weather);
      ctx.weather.setMode(weather, true);
      if (freeze) {
        const H = window.__SIM.features.hooks;
        for (const k of Object.keys(H)) H[k] = H[k].filter((f) => f.id !== 'traffic' && f.id !== 'pedestrians');
        ctx.scene.remove(ctx.weather.dustPoints, ctx.weather.gullMesh);
      }
      if (hideUi) {
        const st = document.createElement('style');
        st.textContent = 'body > *:not(#canvas-container):not(script){display:none!important}';
        document.head.append(st);
      }
    },
    // camera cố định: eye/look trong toạ độ của `obj` (mặc định: xe đang lái), đặt lại mỗi khung sau camera của game
    camera(eye, look, fov = 55, obj = null) {
      const { ctx } = window.__SIM.features;
      const e = new ctx.THREE.Vector3(), l = new ctx.THREE.Vector3();
      window.__SIM.features.hooks.update.push({
        id: 'golden-cam',
        update() {
          const o = obj || window.__SIM.car.carGroup;
          o.updateMatrixWorld(true);
          ctx.camera.position.copy(e.fromArray(eye).applyMatrix4(o.matrixWorld));
          ctx.camera.lookAt(l.fromArray(look).applyMatrix4(o.matrixWorld));
          ctx.camera.fov = fov;
          ctx.camera.updateProjectionMatrix();
        },
      });
    },
    gpu() {
      const gl = window.__renderer__.getContext();
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      return String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
    },
  };
}
