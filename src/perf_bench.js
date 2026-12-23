// =====================================================================================
// ĐO HIỆU NĂNG TRONG GAME: mở trang với ?perf=1 — tự chạy 5 cảnh × 4 chế độ đồ hoạ, hiện JSON + nút Sao chép.
// Không cần cài gì. test/perf/run_gpu.ts cũng dùng đúng mã này (đọc window.__PERF_RESULT__).
// Tuỳ chọn: ?perf=1&perfWarm=4&perfDur=5 (giây chờ nạp / giây đo mỗi mẫu).
// =====================================================================================
import { gpuAverage } from './gpu_timer.js';

const VIEWS = [
  { id: 'tranphu', label: 'Trần Phú – Tháp Trầm Hương', tp: 'nhatrang', cam: 'Chase' },
  { id: 'khanhle', label: 'Đèo Khánh Lê', tp: 'pass', cam: 'Chase' },
  { id: 'cockpit', label: 'Khoang lái (Trần Phú)', tp: 'nhatrang', cam: 'Cockpit' },
  { id: 'demmua', label: 'Trần Phú đêm mưa', tp: 'nhatrang', cam: 'Chase', time: 'night', weather: 'rain' }, // phản chiếu + sương + lưới đèn
  { id: 'honba', label: 'Rừng Hòn Bà', tp: 'honba', cam: 'Chase' }, // khu nạp khi đi tới
];
const pick = (id, v) => { const s = document.getElementById(id); if (s && s.value !== v) { s.value = v; s.dispatchEvent(new Event('change')); } };
let wasHidden = false; // khi ẩn thẻ trình duyệt ngừng vẽ, khung đầu tiên lúc quay lại dài hàng phút
document.addEventListener('visibilitychange', () => { if (document.hidden) wasHidden = true; });
const MODES = ['Thap', 'Vua', 'Cao', 'SieuThuc'];
const MIN_FRAMES = 5;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const nextFrame = () => new Promise((r) => requestAnimationFrame(r));

function rendererName(gl) {
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  return String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
}

async function sample(durS) {
  const dts = [];
  let prev = await nextFrame(), total = 0;
  while (total < durS * 1000 || dts.length < MIN_FRAMES) {
    const t = await nextFrame();
    if (document.hidden || wasHidden || t - prev > 3000) { wasHidden = false; dts.length = 0; total = 0; prev = t; continue; } // cửa sổ vừa bị ẩn / máy vừa ngủ: đo lại
    dts.push(t - prev);
    total += t - prev;
    prev = t;
  }
  const worst = [...dts].sort((a, b) => b - a).slice(0, Math.max(1, Math.ceil(dts.length * 0.01)));
  return {
    frames: dts.length,
    fps: +(1000 * dts.length / total).toFixed(1),
    worstMs: +worst[0].toFixed(1),
    low1: +(1000 * worst.length / worst.reduce((s, v) => s + v, 0)).toFixed(1),
    frameMsAvg: +(total / dts.length).toFixed(2),
  };
}

function makeBox() {
  const box = document.createElement('div');
  box.id = 'perf-bench';
  box.style.cssText = 'position:fixed;right:12px;bottom:12px;z-index:100;width:min(520px,92vw);padding:10px;' +
    'font:13px/1.45 Consolas,monospace;color:#e2e8f0;background:rgba(2,6,23,0.92);border:1px solid #38bdf8;border-radius:8px;';
  const status = document.createElement('div');
  box.appendChild(status);
  document.body.appendChild(box);
  return { box, status };
}

function showResult({ box, status }, result) {
  const json = JSON.stringify(result, null, 2);
  status.textContent = result.software
    ? `CẢNH BÁO: đang vẽ bằng phần mềm (${result.renderer}) — số đo KHÔNG đại diện cho máy thật.`
    : `Đo xong trên: ${result.renderer}`;
  status.style.color = result.software ? '#f87171' : '#86efac';
  const area = document.createElement('textarea');
  area.readOnly = true;
  area.value = json;
  area.style.cssText = 'width:100%;height:40vh;margin:8px 0;font:11px Consolas,monospace;';
  const btn = document.createElement('button');
  btn.textContent = 'Sao chép';
  btn.className = 'ctrl-btn';
  btn.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(json);
    } catch (_) {
      area.select();
      document.execCommand('copy');
    }
    btn.textContent = 'Đã sao chép ✓';
  });
  box.append(area, btn);
}

export async function runPerfBench({ pacer, renderer, gpu, gfx, car, teleportTo, setCamMode, mainSize }) {
  const q = new URLSearchParams(location.search);
  const num = (k, d) => (q.has(k) && Number(q.get(k)) >= 0 ? Number(q.get(k)) : d);
  const warmS = num('perfWarm', 4), durS = num('perfDur', 5);
  const ui = makeBox();
  const name = rendererName(renderer.getContext());
  const result = {
    date: new Date().toISOString(),
    renderer: name,
    software: /swiftshader|llvmpipe|basic render|software/i.test(name),
    userAgent: navigator.userAgent,
    build: new URL(document.querySelector('script[type="module"][src*="main.js"]').src).searchParams.get('v'),
    devicePixelRatio: window.devicePixelRatio,
    window: [window.innerWidth, window.innerHeight],
    gpuTimer: gpu.supported,
    warmS,
    durS,
    results: [],
  };
  const before = { name: gfx.name, auto: gfx.auto };
  const dynOn = gfx.dyn?.enabled;
  if (gfx.dyn) gfx.dyn.enabled = false; // đo ở độ phân giải gốc của từng chế độ
  const paced = pacer?.enabled; if (pacer) pacer.enabled = false; // đo tốc độ tối đa
  gfx.auto = false; // không cho tự hạ đồ hoạ giữa lúc đo (không lưu vào trình duyệt)
  try {
    let i = 0;
    for (const mode of MODES) {
      gfx.set(mode, { persist: false });
      for (const view of VIEWS) {
        ui.status.textContent = `Đang đo ${++i}/${MODES.length * VIEWS.length}: ${gfx.label} • ${view.label} — đừng bấm gì, giữ cửa sổ hiện.`;
        pick('time-select', view.time || 'dawn'); pick('weather-select', view.weather || 'clear');
        car.headlightsOn = view.time === 'night';
        await window.__SIM.TELEPORTS[view.tp].load?.(); // Hòn Bà: chờ dựng xong rồi mới dịch chuyển (dựng xong thì hết `load`)
        teleportTo(view.tp, true);
        setCamMode(view.cam);
        car.parkingBrake = true; // xe đứng yên trên dốc đèo
        await sleep(warmS * 1000);
        const sink = gpu.open();
        const stats = await sample(durS);
        for (let k = 0; k < 6; k++) await nextFrame(); // chờ kết quả GPU về trễ
        const g = gpuAverage(sink);
        gpu.close(sink);
        const c = renderer.domElement, m = mainSize();
        result.results.push({
          mode: gfx.label,
          view: view.id,
          ...stats,
          gpuMs: g ? g.passes : null,
          gpuTotalMs: g ? g.total : null,
          gpuFrames: g ? g.frames : 0,
          drawingBuffer: [c.width, c.height],
          megapixels: +((c.width * c.height) / 1e6).toFixed(2),
          pixelRatio: renderer.getPixelRatio(),
          renderSize: [m.x, m.y], // cỡ vẽ cảnh thật, trước khi FSR phóng lên
        });
      }
    }
    window.__PERF_RESULT__ = result;
    showResult(ui, result);
  } catch (err) {
    window.__PERF_ERROR__ = String(err?.stack || err);
    ui.status.textContent = 'Đo lỗi: ' + (err?.message || err);
    console.error(err);
  } finally {
    gfx.set(before.name, { persist: false });
    gfx.auto = before.auto;
    if (gfx.dyn) gfx.dyn.enabled = dynOn;
    if (pacer) pacer.enabled = paced;
    pick('time-select', 'dawn'); pick('weather-select', 'clear');
    setCamMode('Chase');
    teleportTo('nhatrang', true);
  }
}
