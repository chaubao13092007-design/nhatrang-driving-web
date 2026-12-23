import { CLEAR_GLASS, dimInside } from './clear_glass.js';
// =====================================================================================
// [HIỆU NĂNG] CHẾ ĐỘ ĐỒ HOẠ (Thấp / Vừa / Cao) + BẢNG HIỆU NĂNG (F3)
// -------------------------------------------------------------------------------------
// Chế độ đồ hoạ chỉ đổi những thứ ở XA hoặc phụ (bán kính vẽ phố chi tiết, bán kính vẽ cây/đèn, tầm nhìn và độ phân
// giải gương, độ nét bóng đổ, tỉ lệ điểm ảnh). Vật lý, cảm giác lái và va chạm giống hệt nhau ở mọi chế độ.
// Lựa chọn được nhớ trong trình duyệt (localStorage). "Tự hạ khi giật": FPS trung bình < 45 trong 5 giây thì tự hạ
// một bậc (không tự nâng lại, không lưu lại lần tự hạ).
// =====================================================================================

import { gpuAverage } from './gpu_timer.js';

export const GFX_PRESETS = {
  Thap: {
    label: 'Thấp', drawRadius: 550, propRadius: 260, parkTrees: false,
    mirrorFar: 130, mirrorBudget: 1, mirrorScale: 0.65, mirrorSamples: 0, shadow: { cascades: [{ half: 58, ahead: 26 }], tile: 1536, samples: 8, temporal: false, softTexels: 1.4 }, pixelRatioMax: 1, renderScale: 1, realGlass: false,
  },
  Vua: {
    label: 'Vừa', drawRadius: 750, propRadius: 380, parkTrees: true,
    mirrorFar: 160, mirrorBudget: 2, mirrorScale: 0.85, mirrorSamples: 0, 
    shadow: { cascades: [{ half: 15, ahead: 6 }, { half: 85, ahead: 48 }], tile: 1536, samples: 8 }, pixelRatioMax: 1.5, renderScale: 0.83, realGlass: false,
  },
  Cao: {
    label: 'Cao', drawRadius: 1300, propRadius: 650, parkTrees: true,
    mirrorFar: 320, mirrorBudget: 2, mirrorScale: 1, mirrorSamples: 2, 
    shadow: { cascades: [{ half: 14, ahead: 5 }, { half: 62, ahead: 40 }, { half: 230, ahead: 170 }], tile: 1536, samples: 10, pcss: true }, pixelRatioMax: 2, renderScale: 0.82, realGlass: false,
  },
  SieuThuc: { // cho card rời (RTX 3060/4060 trở lên)
    label: 'Siêu thực', drawRadius: 1600, propRadius: 800, parkTrees: true,
    mirrorFar: 340, mirrorBudget: 2, mirrorScale: 1.15, mirrorSamples: 2, 
    shadow: { cascades: [{ half: 14, ahead: 5 }, { half: 62, ahead: 40 }, { half: 280, ahead: 210 }], tile: 2048, samples: 12, pcss: true }, pixelRatioMax: 2, renderScale: 0.94, realGlass: false, // kính "transmission" vẽ lại cả cảnh lần hai: 33 fps -> bỏ, dùng kính nhẹ như mức Cao
  },
};
const ORDER = ['Thap', 'Vua', 'Cao', 'SieuThuc'];
const LS_KEY = 'vios.gfx';
const LS_AUTO = 'vios.gfxAuto';

export class GraphicsQuality {
  constructor({ renderer, map, mirrors, onChange = () => {} }) {
    this.renderer = renderer;
    this.map = map;
    this.mirrors = mirrors;
    this.onChange = onChange;
    this.name = 'Vua';
    // Kính cửa xe: vật liệu "transmission" của mô hình bắt three.js vẽ lại TOÀN BỘ vật đục của cảnh thêm một lượt
    // (độ phân giải đầy đủ, khử răng cưa 4×, kèm chuỗi mipmap) mỗi khung hình — gần gấp đôi chi phí cảnh chính.
    // Chế độ Thấp/Vừa/Cao dùng kính trong suốt thường chỉnh cho cùng độ sáng/màu nhìn qua kính (đo: lệch ≤ 2/255 nhìn từ
    // ghế lái, ≤ 5/255 nhìn từ ngoài); từ 23/12/2026 mọi mức đều dùng kính nhẹ.
    this.glassMesh = mirrors.windowMesh || null;
    this.glassReal = this.glassMesh ? this.glassMesh.material : null;
    this.glassLite = null;
    if (this.glassReal && this.glassReal.transmission > 0) {
      const m = this.glassReal.clone();
      m.transmission = 0;
      m.opacity = 0.2; // kính ô tô cho qua ~75–80 %
      m.color.set(0x0b1012); m.metalness = 0; // không tán xạ: hết màng sữa phủ lên cảnh sau kính
      Object.assign(m, CLEAR_GLASS); dimInside(m);
      m.depthWrite = false;
      m.name = (this.glassReal.name || 'glass') + '_lite';
      this.glassLite = m;
    }
    this.auto = true;
    this.dyn = null; // DynamicResolution, main.js gắn
    let saved = null;
    try {
      saved = globalThis.localStorage?.getItem(LS_KEY);
      if (globalThis.localStorage?.getItem(LS_AUTO) === '0') this.auto = false;
    } catch (_) { /* trình duyệt chặn bộ nhớ: dùng mặc định */ }
    this._win = 0; // thời gian đã gom (s)
    this._frames = 0;
    this._cool = 0; // chờ sau khi đổi chế độ rồi mới xét tiếp
    // Người chơi chưa chọn gì mà máy có card rời mạnh thì vào thẳng mức Cao (chậm thì "Tự hạ khi giật" lo)
    let manh = false; try { const gl = renderer.getContext(), x = gl.getExtension('WEBGL_debug_renderer_info'); manh = !!x && /RTX [2-9]0|RTX 50|RX [6-9]\d{3}|Apple M[1-9] (Pro|Max|Ultra)/i.test(gl.getParameter(x.UNMASKED_RENDERER_WEBGL)); } catch (_) { /* không đọc được tên card */ }
    this.set(GFX_PRESETS[saved] ? saved : manh ? 'Cao' : 'Vua', { persist: false });
  }

  get preset() { return GFX_PRESETS[this.name]; }
  get label() { return this.preset.label; }

  set(name, { persist = true, reason = null } = {}) {
    const P = GFX_PRESETS[name];
    if (!P) return;
    this.name = name;
    const dpr = globalThis.devicePixelRatio || 1;
    this.renderer.setPixelRatio(Math.min(dpr, P.pixelRatioMax));
    this.map.setQuality(P);
    this.mirrors.setQuality({ far: P.mirrorFar, maxBudget: P.mirrorBudget, rtScale: P.mirrorScale, samples: P.mirrorSamples });
    if (this.glassMesh && this.glassLite) this.glassMesh.material = P.realGlass ? this.glassReal : this.glassLite;
    if (persist) {
      try { globalThis.localStorage?.setItem(LS_KEY, name); } catch (_) { /* bỏ qua */ }
    }
    this._win = 0; this._frames = 0; this._cool = 3;
    this.onChange(name, reason);
  }

  setAuto(on) {
    this.auto = !!on;
    try { globalThis.localStorage?.setItem(LS_AUTO, this.auto ? '1' : '0'); } catch (_) { /* bỏ qua */ }
    this._win = 0; this._frames = 0;
  }

  // Gọi mỗi khung hình. Bỏ qua khi tạm dừng/ẩn tab, và khi FPS < 10 (đang nạp, máy không có card đồ hoạ...).
  update(frameDt, paused = false) {
    if (!this.auto || paused || (typeof document !== 'undefined' && document.hidden)) { this._win = 0; this._frames = 0; return; }
    if (this._cool > 0) { this._cool -= frameDt; return; }
    this._win += frameDt;
    this._frames++;
    if (this._win < 5) return;
    const fps = this._frames / this._win;
    this._win = 0; this._frames = 0;
    if (fps >= 45 || fps < 10) return;
    if (this.dyn?.enabled && !this.dyn.atMin && this.name !== 'Thap') return; // độ phân giải tự chỉnh còn hạ được thì để nó lo trước
    const i = ORDER.indexOf(this.name);
    if (i <= 0) return;
    this.set(ORDER[i - 1], { persist: false, reason: `FPS trung bình ${Math.round(fps)}` });
    this._cool = 8;
  }
}

// Bảng hiệu năng: FPS, ms khung hình, ms vật lý, ms vẽ (phần JavaScript), lệnh vẽ và tam giác của từng lượt vẽ.
export class PerfPanel {
  constructor({ renderer, mirrors, map, gfx, world, postfx = null, assets = null, scene = null, gpu = null }) {
    this.gpu = gpu;
    this.gpuSink = null;
    this.renderer = renderer;
    this.mirrors = mirrors;
    this.map = map;
    this.gfx = gfx;
    this.world = world;
    this.postfx = postfx;
    this.assets = assets || map?.assets || null;
    this.scene = scene || map?.scene || null;
    this.visible = false;
    this.el = null;
    this.hooked = false;
    this.acc = this._blank();
    this.t = 0;
    this.pass = {};
  }

  _blank() {
    return { n: 0, frame: 0, frameMax: 0, phys: 0, steps: 0, draw: 0, passes: {} };
  }

  // Bọc renderer.render và lượt vẽ bóng để đếm lệnh vẽ/tam giác theo từng lượt (chỉ khi bảng được mở lần đầu)
  _hook() {
    if (this.hooked) return;
    this.hooked = true;
    const R = this.renderer, self = this;
    const orig = R.render.bind(R);
    let sc = 0, st = 0;
    R.render = function (scene, cam) {
      sc = 0; st = 0;
      orig(scene, cam);
      if (!self.visible) return;
      const tgt = R.getRenderTarget();
      let label = (self.postfx && self.postfx.activeStage) || 'chính';
      if (tgt) {
        const m = self.mirrors.mirrors.find((mm) => mm.rt === tgt);
        if (m) label = 'gương ' + ({ left: 'trái', right: 'phải', center: 'giữa' }[m.name] || m.name);
      }
      const p = self.acc.passes[label] || (self.acc.passes[label] = { n: 0, calls: 0, tris: 0, sCalls: 0, sTris: 0 });
      p.n++;
      p.calls += R.info.render.calls - sc;
      p.tris += R.info.render.triangles - st;
      p.sCalls += sc;
      p.sTris += st;
    };
    const sm = R.shadowMap, origSM = sm.render.bind(sm);
    sm.render = function (lights, scene, camera) {
      const c0 = R.info.render.calls, t0 = R.info.render.triangles;
      origSM(lights, scene, camera);
      sc = R.info.render.calls - c0;
      st = R.info.render.triangles - t0;
    };
  }

  _ensureEl() {
    if (this.el || typeof document === 'undefined') return;
    const el = document.createElement('pre');
    el.id = 'perf-panel';
    el.style.cssText = 'position:fixed;left:8px;top:64px;z-index:40;margin:0;padding:6px 9px;font:11px/1.45 Consolas,monospace;' +
      'color:#e2e8f0;background:rgba(2,6,23,0.78);border:1px solid rgba(56,189,248,0.4);border-radius:6px;pointer-events:none;white-space:pre;';
    document.body.appendChild(el);
    this.el = el;
  }

  toggle() {
    this.visible = !this.visible;
    this._hook();
    this._ensureEl();
    if (this.el) this.el.style.display = this.visible ? '' : 'none';
    this.acc = this._blank();
    this.t = 0;
    if (this.gpu) {
      if (this.visible) this.gpuSink = this.gpu.open();
      else { this.gpu.close(this.gpuSink); this.gpuSink = null; }
    }
    return this.visible;
  }

  // frameDt (s); physMs/drawMs: thời gian JavaScript của vật lý và của phần vẽ (gương + cảnh chính) trong khung này
  frame(frameDt, physMs, steps, drawMs) {
    if (!this.visible) return;
    const a = this.acc;
    a.n++;
    a.frame += frameDt * 1000;
    a.frameMax = Math.max(a.frameMax, frameDt * 1000);
    a.phys += physMs;
    a.steps += steps;
    a.draw += drawMs;
    this.t += frameDt;
    if (this.t < 0.5) return;
    const n = a.n;
    const k = (v) => (v >= 1e6 ? (v / 1e6).toFixed(2) + 'M' : v >= 1e3 ? Math.round(v / 1e3) + 'k' : String(Math.round(v)));
    const P = a.passes;
    const per = (p) => p ? { calls: p.calls / p.n, tris: p.tris / p.n, sCalls: p.sCalls / p.n, sTris: p.sTris / p.n, rate: p.n / n } : null;
    // Tách rõ cảnh chính (RenderPass), GTAO (lượt vẽ normal/AO) và hậu kỳ (Bloom/Grading/Output) theo từng KHUNG
    const byFrame = (lbl) => P[lbl] ? { calls: P[lbl].calls / n, tris: P[lbl].tris / n, sCalls: P[lbl].sCalls / n, sTris: P[lbl].sTris / n, rate: 1 } : null;
    const main = byFrame('chính');
    const gtao = byFrame('GTAO');
    const fx = byFrame('hậu kỳ');
    const mir = ['gương trái', 'gương giữa', 'gương phải'].map((l) => [l, per(P[l])]).filter(([, p]) => p);
    const st = this.map.city && this.map.city.streamStats ? this.map.city.streamStats() : null;
    const mem = performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) + ' MB' : '—';
    const vram = this.assets ? this.assets.estimateVRAM(this.scene, this.gfx.name) : null;
    const fmtTags = vram
      ? Object.entries(vram.formats).map(([fn, cnt]) => `${fn}:${cnt}`).join(' ')
      : '';
    // ms GPU trung bình mỗi khung theo từng lượt + kích thước khung vẽ thật
    let gpuLine = 'GPU: trình duyệt không hỗ trợ đo thời gian';
    if (this.gpu?.supported) {
      const g = gpuAverage(this.gpuSink);
      gpuLine = g
        ? `GPU ${g.total.toFixed(1)} ms/khung: ` + Object.entries(g.passes).map(([l, v]) => `${l} ${v.toFixed(1)}`).join(' • ')
        : 'GPU: đang chờ số đo...';
      if (this.gpuSink) { this.gpuSink.frames = 0; this.gpuSink.ms = {}; }
    }
    const cv = this.renderer.domElement;
    const lines = [
      `FPS ${(1000 * n / a.frame).toFixed(0)}  •  khung ${(a.frame / n).toFixed(1)} ms (chậm nhất ${a.frameMax.toFixed(1)})`,
      `Vật lý ${(a.phys / n).toFixed(2)} ms/khung (${(a.steps / n).toFixed(1)} bước)  •  Vẽ (JS) ${(a.draw / n).toFixed(2)} ms`,
      gpuLine,
      `Khung vẽ ${cv.width}×${cv.height} (${(cv.width * cv.height / 1e6).toFixed(2)} MP)`,
      main ? `Cảnh chính: ${k(main.calls)} lệnh vẽ, ${k(main.tris)} tam giác` : 'Cảnh chính: —',
      main ? `Bóng đổ:    ${k(main.sCalls)} lệnh vẽ, ${k(main.sTris)} tam giác` : '',
      gtao ? `GTAO:       ${k(gtao.calls)} lệnh vẽ, ${k(gtao.tris)} tam giác` : '',
      fx   ? `Hậu kỳ:     ${k(fx.calls)} lệnh vẽ, ${k(fx.tris)} tam giác` : '',
      ...mir.map(([l, p]) => `${l.padEnd(11)} ${k(p.calls)} lệnh vẽ, ${k(p.tris)} tam giác (${Math.round(p.rate * 100)}% số khung)`),
      `Đồ hoạ: ${this.gfx.label}${this.gfx.auto ? ' (tự hạ: bật)' : ''}  •  vẽ ${this.postfx ? `${this.postfx.mainSize.x}×${this.postfx.mainSize.y}` : ""} → màn hình ${this.renderer.domElement.width}×${this.renderer.domElement.height}`,
      vram ? `Textures: ${vram.rendererTextures} (${vram.ktx2Textures} KTX2)  •  Geometries: ${vram.rendererGeometries}` : '',
      vram ? `VRAM ước tính: ${vram.totalVramMB.toFixed(1)} MB / ${vram.budgetMB} MB (Tex ${vram.textureVramMB.toFixed(1)}, Geo ${vram.geometryVramMB.toFixed(1)})` : '',
      vram ? `KTX2+Meshopt: ${(vram.ktx2Enabled && vram.meshoptEnabled) ? 'ON' : 'OFF'}${fmtTags ? '  •  ' + fmtTags : ''}` : '',
      st ? `Ô phố chi tiết ${st.near}/${st.tiles}  •  ô có cây/đèn ${st.propsOn}  •  nạp ô lâu nhất ${Math.max(st.colBuildMaxMs, st.genBuildMaxMs)} ms` : '',
      `Va chạm ${this.world.colliders.len()}${st ? ` (ô ${st.colTiles}, trụ ${st.posts})` : ''}  •  bộ nhớ JS ${mem}`,
      'F3: ẩn bảng',
    ].filter(Boolean);
    if (this.el) this.el.textContent = lines.join('\n');
    this.acc = this._blank();
    this.t = 0;
  }
}
