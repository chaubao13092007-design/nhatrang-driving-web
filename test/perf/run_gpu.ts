// =====================================================================================
// [PHASE 0.5] run_gpu.ts — đo hiệu năng trên GPU THẬT (Chrome có cửa sổ), xuất test/perf/baseline.json
// -------------------------------------------------------------------------------------
// MASTER_PLAN v3.1 (lỗi #6): Chrome trên Windows thường khoá VSync 60 Hz (4 ms hay 14 ms đều báo 60 FPS)
// và Playwright có thể âm thầm rơi về SwiftShader (vẽ bằng CPU). Vì vậy script này:
//   (a) Đọc UNMASKED_RENDERER_WEBGL; thấy SwiftShader / llvmpipe / Microsoft Basic Render là DỪNG, mã lỗi 1.
//   (b) Có 2 chế độ:
//        mặc định (VSync)  : đo nhịp khung hình thật người chơi thấy, quan trọng nhất là "1% low".
//        --uncap           : thêm --disable-gpu-vsync --disable-frame-rate-limit để đo FPS trần / ms GPU thật.
//   (c) Đo 3 góc cố định: Trần Phú – Tháp Trầm Hương (Chase), Đèo Khánh Lê (Chase), Cockpit Vios (Trần Phú).
//   (d) Ghi kết quả vào test/perf/baseline.json, giữ riêng khối "vsync" và "uncap" (chạy cả hai lệnh để có đủ).
//
// Cách chạy trên máy Windows có GPU (Chrome đã cài sẵn):
//   deno task perf:gpu            (VSync)
//   deno task perf:gpu -- --uncap (bỏ VSync)
// Tuỳ chọn: --url http://127.0.0.1:8173/ (dùng server có sẵn, mặc định script tự mở server tĩnh cổng 8174)
//           --preset Thap|Vua|Cao   --seconds 10   --warmup 4   --width 1920 --height 1080
//           --chrome "C:\...\chrome.exe" (mặc định dùng Chrome cài trên máy, kênh "chrome")
//           --out test/perf/baseline.json   --strict (có lỗi console cũng tính là FAIL)
// KHÔNG chạy headless, KHÔNG lấy số từ máy ảo/CI không GPU làm kết quả hiệu năng (Quy tắc 5).
// =====================================================================================

import { chromium } from "playwright";
import type { Browser, Page } from "playwright";
import { frameStats, isSoftwareRenderer, parseArgs } from "./stats.ts";

// ---------- Server tĩnh tối giản (giống server.py: no-cache, đúng MIME cho wasm/glb/ktx2) ----------
const MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".wasm": "application/wasm",
  ".glb": "model/gltf-binary",
  ".ktx2": "image/ktx2",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".bin": "application/octet-stream",
  ".svg": "image/svg+xml",
};

function startStaticServer(root: string, port: number): Deno.HttpServer {
  const rootUrl = new URL(`file://${root.replace(/\\/g, "/").replace(/\/?$/, "/")}`);
  return Deno.serve({ hostname: "127.0.0.1", port, onListen: () => {} }, async (req) => {
    const u = new URL(req.url);
    let path = decodeURIComponent(u.pathname);
    if (path.endsWith("/")) path += "index.html";
    if (path.includes("..")) return new Response("bad path", { status: 400 });
    const fileUrl = new URL("." + path, rootUrl);
    try {
      const body = await Deno.readFile(fileUrl);
      const ext = path.slice(path.lastIndexOf(".")).toLowerCase();
      return new Response(body, {
        headers: { "content-type": MIME[ext] ?? "application/octet-stream", "cache-control": "no-cache" },
      });
    } catch {
      return new Response("not found", { status: 404 });
    }
  });
}

// ---------- Đo trong trang ----------
// Gắn trước khi trang chạy: bọc requestAnimationFrame để (1) ghi thời điểm từng khung hình,
// (2) nếu có EXT_disjoint_timer_query_webgl2 thì đo thời gian GPU của toàn bộ lệnh vẽ trong khung hình.
const INIT_SCRIPT = `(() => {
  const P = window.__PERF = { recording: false, frameMs: [], gpuMs: [], last: 0, gpuSupported: null, pending: [] };
  const raf = window.requestAnimationFrame.bind(window);
  let gl = null, ext = null;
  const ensureGl = () => {
    if (gl || !window.__renderer__) return;
    gl = window.__renderer__.getContext();
    ext = gl && gl.getExtension('EXT_disjoint_timer_query_webgl2');
    P.gpuSupported = !!ext;
  };
  const pollGpu = () => {
    if (!ext || !P.pending.length) return;
    const disjoint = gl.getParameter(ext.GPU_DISJOINT_EXT);
    while (P.pending.length) {
      const q = P.pending[0];
      if (!gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE)) break;
      const ns = gl.getQueryParameter(q, gl.QUERY_RESULT);
      gl.deleteQuery(q);
      P.pending.shift();
      if (!disjoint && P.recording) P.gpuMs.push(ns / 1e6);
    }
  };
  window.requestAnimationFrame = (cb) => raf((t) => {
    ensureGl();
    if (P.recording) {
      if (P.last) P.frameMs.push(t - P.last);
      P.last = t;
    } else P.last = 0;
    let q = null;
    if (ext && P.recording && P.pending.length < 8) {
      q = gl.createQuery();
      gl.beginQuery(ext.TIME_ELAPSED_EXT, q);
    }
    try { cb(t); } finally {
      if (q) { gl.endQuery(ext.TIME_ELAPSED_EXT); P.pending.push(q); }
      pollGpu();
    }
  });
})();`;

type ViewDef = { id: string; label: string; teleport: string; cam: string };
const VIEWS: ViewDef[] = [
  { id: "tran-phu-tram-huong", label: "Trần Phú – Tháp Trầm Hương (Chase)", teleport: "nhatrang", cam: "Chase" },
  { id: "deo-khanh-le", label: "Đèo Khánh Lê (Chase)", teleport: "pass", cam: "Chase" },
  { id: "cockpit-vios", label: "Cockpit Vios tại Trần Phú", teleport: "nhatrang", cam: "Cockpit" },
];

async function measureView(page: Page, v: ViewDef, warmup: number, seconds: number) {
  await page.evaluate(({ tp, cam }) => {
    // deno-lint-ignore no-explicit-any
    const S = (globalThis as any).__SIM;
    S.setCinemaMode(false);
    S.teleportTo(tp, true);
    S.setCamMode(cam);
  }, { tp: v.teleport, cam: v.cam });
  await page.waitForTimeout(warmup * 1000); // chờ nạp ô bản đồ, đổ bóng, shader biên dịch xong
  await page.evaluate(() => {
    // deno-lint-ignore no-explicit-any
    const P = (globalThis as any).__PERF;
    P.frameMs = [];
    P.gpuMs = [];
    P.last = 0;
    P.recording = true;
  });
  await page.waitForTimeout(seconds * 1000);
  const raw = await page.evaluate(() => {
    // deno-lint-ignore no-explicit-any
    const g = globalThis as any;
    const P = g.__PERF;
    P.recording = false;
    const info = g.__renderer__?.info?.render ?? {};
    return {
      frameMs: P.frameMs as number[],
      gpuMs: P.gpuMs as number[],
      gpuSupported: P.gpuSupported as boolean | null,
      calls: info.calls ?? null,
      triangles: info.triangles ?? null,
      gfx: g.__SIM?.gfx?.name ?? null,
    };
  });
  const stats = frameStats(raw.frameMs);
  const gpu = raw.gpuMs.length ? frameStats(raw.gpuMs) : null;
  return {
    label: v.label,
    ...stats,
    gpu_ms_median: gpu ? gpu.ms_median : null,
    gpu_ms_p95: gpu ? gpu.ms_p95 : null,
    gpu_timer: raw.gpuSupported,
    draw_calls: raw.calls,
    triangles: raw.triangles,
    preset: raw.gfx,
  };
}

async function gitCommit(): Promise<string | null> {
  try {
    const out = await new Deno.Command("git", { args: ["rev-parse", "--short", "HEAD"], stdout: "piped", stderr: "null" }).output();
    return out.success ? new TextDecoder().decode(out.stdout).trim() : null;
  } catch {
    return null;
  }
}

async function main() {
  const args = parseArgs(Deno.args);
  const root = Deno.cwd();
  let server: Deno.HttpServer | null = null;
  const baseUrl = args.url ?? `http://127.0.0.1:${args.port}/`;
  if (!args.url) server = startStaticServer(root, args.port);

  const chromeArgs = ["--ignore-gpu-blocklist", "--enable-gpu-rasterization", `--window-size=${args.width},${args.height + 120}`];
  if (args.uncap) chromeArgs.push("--disable-gpu-vsync", "--disable-frame-rate-limit");

  let browser: Browser | null = null;
  let exitCode = 0;
  const consoleErrors: string[] = [];
  try {
    const launchOpts = { headless: false, args: chromeArgs } as Record<string, unknown>;
    if (args.chrome) launchOpts.executablePath = args.chrome;
    else launchOpts.channel = "chrome";
    try {
      browser = await chromium.launch(launchOpts);
    } catch (e) {
      if (args.chrome) throw e;
      console.warn("[perf] Không mở được Chrome cài trên máy, thử Chromium của Playwright:", String(e).split("\n")[0]);
      delete launchOpts.channel;
      browser = await chromium.launch(launchOpts);
    }
    const page = await browser.newPage({ viewport: { width: args.width, height: args.height } });
    page.on("console", (m) => {
      if (m.type() === "error") consoleErrors.push(m.text());
    });
    page.on("pageerror", (e) => consoleErrors.push(String(e)));
    await page.addInitScript(INIT_SCRIPT);
    await page.goto(baseUrl);

    // Kiểm tra GPU thật trước tiên (canvas WebGL2 riêng, chưa cần chờ game nạp xong)
    const gpu = await page.evaluate(() => {
      // deno-lint-ignore no-explicit-any
      const c = (globalThis as any).document.createElement("canvas");
      const gl = c.getContext("webgl2");
      if (!gl) return { renderer: "", vendor: "", ok: false };
      const ext = gl.getExtension("WEBGL_debug_renderer_info");
      return {
        renderer: String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)),
        vendor: String(ext ? gl.getParameter(ext.UNMASKED_VENDOR_WEBGL) : gl.getParameter(gl.VENDOR)),
        ok: !!ext,
      };
    });
    console.log(`[perf] GPU: ${gpu.renderer || "(không đọc được)"} — ${gpu.vendor}`);
    if (!gpu.renderer || !gpu.ok) {
      throw new Error("FAIL: không đọc được UNMASKED_RENDERER_WEBGL (thiếu WebGL2 hoặc WEBGL_debug_renderer_info) — không xác nhận được GPU thật");
    }
    if (isSoftwareRenderer(gpu.renderer)) {
      throw new Error(`FAIL: đang vẽ bằng phần mềm (${gpu.renderer}), không phải GPU thật — số đo vô nghĩa`);
    }

    console.log("[perf] Chờ game nạp xong (tối đa 4 phút)...");
    await page.waitForFunction(
      // deno-lint-ignore no-explicit-any
      () => (globalThis as any).__SIM?.teleportTo && (globalThis as any).__renderer__?.info?.render?.frame > 0 &&
        // deno-lint-ignore no-explicit-any
        (globalThis as any).document.getElementById("loading-overlay")?.classList.contains("hidden"),
      undefined,
      { timeout: 240_000, polling: 500 },
    );
    // Lựa chọn đồ hoạ người chơi đã lưu (localStorage) KHÔNG được đổi vì lần đo này:
    // nhớ giá trị cũ, đặt preset đo với persist:false, đo xong trả lại đúng như cũ.
    const savedGfx = await page.evaluate((preset) => {
      // deno-lint-ignore no-explicit-any
      const g = globalThis as any;
      const S = g.__SIM;
      const saved: Record<string, string | null> = {};
      for (const k of ["vios.gfx", "vios.gfxAuto"]) {
        try { saved[k] = g.localStorage?.getItem(k) ?? null; } catch { saved[k] = null; }
      }
      S.gfx?.setAuto?.(false); // không để game tự hạ đồ hoạ giữa lúc đo
      if (preset) S.gfx?.set?.(preset, { persist: false });
      return saved;
    }, args.preset);

    const views: Record<string, unknown> = {};
    try {
      for (const v of VIEWS) {
        console.log(`[perf] Đo: ${v.label} (${args.warmup} s chờ + ${args.seconds} s đo)`);
        const r = await measureView(page, v, args.warmup, args.seconds);
        views[v.id] = r;
        console.log(
          `        ${r.fps_avg} FPS TB · trung vị ${r.ms_median} ms · p99 ${r.ms_p99} ms · 1% low ${r.low1_fps} FPS` +
            (r.gpu_ms_median !== null ? ` · GPU ${r.gpu_ms_median} ms` : " · (không có bộ đếm GPU)"),
        );
      }
    } finally {
      await page.evaluate((saved) => {
        // deno-lint-ignore no-explicit-any
        const ls = (globalThis as any).localStorage;
        for (const [k, v] of Object.entries(saved)) {
          try { if (v === null) ls?.removeItem(k); else ls?.setItem(k, v); } catch { /* bỏ qua */ }
        }
      }, savedGfx).catch(() => {});
    }

    const chromeVersion = browser.version();
    const modeKey = args.uncap ? "uncap" : "vsync";
    const result = {
      date: new Date().toISOString(),
      commit: await gitCommit(),
      gpu: gpu.renderer,
      gpu_vendor: gpu.vendor,
      chrome: chromeVersion,
      viewport: `${args.width}x${args.height}`,
      preset: args.preset,
      warmup_s: args.warmup,
      seconds: args.seconds,
      console_errors: consoleErrors.length,
      views,
    };

    let baseline: Record<string, unknown> = {};
    try {
      baseline = JSON.parse(await Deno.readTextFile(args.out));
    } catch { /* chưa có file */ }
    baseline.schema = 1;
    baseline[modeKey] = result;
    await Deno.mkdir(args.out.replace(/[\\/][^\\/]*$/, "") || ".", { recursive: true });
    await Deno.writeTextFile(args.out, JSON.stringify(baseline, null, 2) + "\n");
    console.log(`[perf] Đã ghi ${args.out} (khối "${modeKey}")`);

    if (consoleErrors.length) {
      console.warn(`[perf] ${consoleErrors.length} lỗi console, ví dụ: ${consoleErrors.slice(0, 3).join(" | ")}`);
      if (args.strict) exitCode = 1;
    }
  } catch (e) {
    console.error(String(e instanceof Error ? e.message : e));
    exitCode = 1;
  } finally {
    await browser?.close();
    await server?.shutdown();
  }
  Deno.exit(exitCode);
}

if (import.meta.main) await main();
