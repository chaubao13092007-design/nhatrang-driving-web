/// <reference lib="deno.ns" />
/// <reference lib="dom" />
// Đo hiệu năng trên GPU THẬT: mở Chrome có cửa sổ, chạy game ở ?perf=1 (src/perf_bench.js) rồi ghi baseline.json.
//   deno task perf:gpu             đo có VSync (xem 1% low, độ đều khung)
//   deno task perf:gpu --uncap     bỏ VSync (xem FPS trần và ms GPU)
// Tuỳ chọn: --dpr=1  --warm=4  --dur=5  --url=http://127.0.0.1:3100/  --out=...  --headless (chỉ để kiểm thử script)
// Biến môi trường PERF_CHROME = đường dẫn trình duyệt riêng; PERF_CHROME_ARGS = thêm cờ.
import { chromium, type LaunchOptions } from "playwright";

const SOFTWARE = /swiftshader|llvmpipe|basic render|software/i;
const ROOT = new URL("../../", import.meta.url);
const TYPES: Record<string, string> = {
  html: "text/html; charset=utf-8", js: "application/javascript; charset=utf-8",
  css: "text/css; charset=utf-8", json: "application/json; charset=utf-8", wasm: "application/wasm",
  glb: "model/gltf-binary", ktx2: "image/ktx2", png: "image/png", jpg: "image/jpeg",
};

const flag = (n: string) => Deno.args.includes(`--${n}`);
const opt = (n: string, d: string) =>
  Deno.args.find((a) => a.startsWith(`--${n}=`))?.slice(n.length + 3) ?? d;

// Máy chủ tĩnh tí hon (không cần Python)
function serve() {
  const server = Deno.serve({ hostname: "127.0.0.1", port: 0, onListen: () => {} }, async (req) => {
    let path = new URL(req.url).pathname; // URL() đã chuẩn hoá ".." 
    if (path.endsWith("/")) path += "index.html";
    if (/%2e|%2f|%5c|\\/i.test(path)) return new Response("bad path", { status: 400 });
    try {
      const body = await Deno.readFile(new URL("." + path, ROOT));
      const type = TYPES[path.split(".").pop()!] ?? "application/octet-stream";
      return new Response(body, { headers: { "content-type": type, "cache-control": "no-cache" } });
    } catch {
      return new Response("not found", { status: 404 });
    }
  });
  return { server, url: `http://127.0.0.1:${server.addr.port}/` };
}

async function git(...args: string[]) {
  try {
    const r = await new Deno.Command("git", { args, cwd: ROOT }).output();
    return r.success ? new TextDecoder().decode(r.stdout).trim() : null;
  } catch {
    return null;
  }
}

async function launch() {
  const args = [
    "--window-size=1920,1080",
    "--force-high-performance-gpu", // laptop 2 card: dùng card rời
    "--disable-backgrounding-occluded-windows",
    "--disable-renderer-backgrounding",
    ...(flag("uncap") ? ["--disable-gpu-vsync", "--disable-frame-rate-limit"] : []),
    ...(Deno.env.get("PERF_CHROME_ARGS")?.split(" ").filter(Boolean) ?? []),
  ];
  const base: LaunchOptions = { headless: flag("headless"), args };
  const exe = Deno.env.get("PERF_CHROME");
  const tries: LaunchOptions[] = exe
    ? [{ ...base, executablePath: exe }]
    : [{ ...base, channel: "chrome" }, { ...base, channel: "msedge" }, base];
  let last: unknown;
  for (const o of tries) {
    try {
      return await chromium.launch(o);
    } catch (e) {
      last = e;
    }
  }
  throw last;
}

async function main(): Promise<number> {
  const local = opt("url", "") ? null : serve();
  const url = new URL(opt("url", local?.url ?? ""));
  url.searchParams.set("perf", "1");
  url.searchParams.set("perfWarm", opt("warm", "4"));
  url.searchParams.set("perfDur", opt("dur", "5"));
  const browser = await launch();
  try {
    const context = await browser.newContext({
      viewport: { width: 1920, height: 1080 },
      deviceScaleFactor: Number(opt("dpr", "1")),
    });
    const page = await context.newPage();

    // Chặn sớm nếu đang vẽ bằng phần mềm (số đo vô nghĩa)
    const gpu = await page.evaluate(() => {
      const gl = document.createElement("canvas").getContext("webgl2", { powerPreference: "high-performance" });
      if (!gl) return null;
      const ext = gl.getExtension("WEBGL_debug_renderer_info");
      return String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
    });
    if (!gpu || SOFTWARE.test(gpu)) {
      console.error(`TỪ CHỐI ĐO: không có GPU thật (renderer: ${gpu ?? "không tạo được WebGL2"}).`);
      return 2;
    }
    console.log(`GPU: ${gpu}\nĐang đo (vài phút) — đừng thu nhỏ cửa sổ Chrome...`);

    page.on("pageerror", (e) => console.error("Lỗi trang:", e.message));
    await page.goto(url.href);
    await page.waitForFunction("window.__PERF_RESULT__ || window.__PERF_ERROR__", undefined, {
      timeout: 15 * 60_000,
      polling: 1000,
    });
    const { result, error } = await page.evaluate(() => ({
      // deno-lint-ignore no-explicit-any
      result: (window as any).__PERF_RESULT__, error: (window as any).__PERF_ERROR__,
    }));
    if (!result || result.software) {
      console.error("Đo thất bại:", error ?? `renderer phần mềm: ${result?.renderer}`);
      return 1;
    }

    // baseline.json giữ cả hai kiểu đo: "vsync" và "uncap"
    const out = opt("out", "") || new URL("test/perf/baseline.json", ROOT);
    let data: Record<string, unknown> = {};
    try {
      data = JSON.parse(await Deno.readTextFile(out));
    } catch { /* chưa có file */ }
    const dirty = await git("status", "--porcelain", "--untracked-files=no");
    data[flag("uncap") ? "uncap" : "vsync"] = {
      commit: await git("rev-parse", "HEAD"),
      dirty: dirty === null ? null : dirty !== "",
      browser: browser.version(),
      ...result,
    };
    await Deno.writeTextFile(out, JSON.stringify(data, null, 2) + "\n");
    console.table(result.results.map((r: Record<string, unknown>) => ({
      "chế độ": r.mode, "góc": r.view, fps: r.fps, "1% low": r.low1, "GPU ms": r.gpuTotalMs,
    })));
    console.log("Đã ghi", String(out));
    return 0;
  } finally {
    await browser.close();
    await local?.server.shutdown();
  }
}

Deno.exit(await main());
