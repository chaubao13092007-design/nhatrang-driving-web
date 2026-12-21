// [PHASE 0.5] Đóng dấu phiên bản: importmap phủ đủ mọi module, không còn ?v= gõ tay, không module nào nạp 2 bản
import { assert, assertEquals } from "@std/assert";
import { frameStats, isSoftwareRenderer, parseArgs } from "../perf/stats.ts";

const ROOT = new URL("../../", import.meta.url);
const html = await Deno.readTextFile(new URL("index.html", ROOT));

async function listJs(dir: URL, prefix: string): Promise<string[]> {
  const out: string[] = [];
  for await (const e of Deno.readDir(dir)) {
    if (e.isDirectory) out.push(...await listJs(new URL(e.name + "/", dir), `${prefix}${e.name}/`));
    else if (e.name.endsWith(".js")) out.push(prefix + e.name);
  }
  return out;
}

function importMap(): Record<string, string> {
  const m = html.match(/<script type="importmap">([\s\S]*?)<\/script>/);
  assert(m, "index.html không có importmap");
  return JSON.parse(m[1]).imports;
}

Deno.test("importmap có đúng 1 mục ?v=<8 ký tự> cho mọi module trong src/", async () => {
  const imap = importMap();
  const modules = (await listJs(new URL("src/", ROOT), "src/")).filter((p) => p !== "src/engine-worklet.js").sort();
  const keys = Object.keys(imap).filter((k) => k.startsWith("./src/")).map((k) => k.slice(2)).sort();
  assertEquals(keys, modules);
  for (const p of modules) assert(/^\.\/src\/.+\.js\?v=[0-9a-f]{8}$/.test(imap["./" + p]), `${p} → ${imap["./" + p]}`);
  // giữ nguyên ánh xạ thư viện
  assertEquals(imap["three"], "./vendor/three.module.js");
  assertEquals(imap["three/addons/"], "./vendor/addons/");
  assertEquals(imap["@dimforge/rapier3d-compat"], "./vendor/rapier.es.js");
});

Deno.test("thẻ <script> main.js dùng cùng phiên bản với importmap (không nạp main.js 2 bản)", () => {
  const imap = importMap();
  const m = html.match(/<script type="module" src="(\.\/src\/main\.js\?v=[0-9a-f]{8})"><\/script>/);
  assert(m, "không thấy thẻ script main.js đã đóng dấu");
  assertEquals(m[1], imap["./src/main.js"]);
  assert(/<link rel="stylesheet" href="\.\/styles\.css\?v=[0-9a-f]{8}" \/>/.test(html));
});

Deno.test("không còn ?v= gõ tay trong src/ (trừ bảng tự sinh asset_versions.js)", async () => {
  for (const p of await listJs(new URL("src/", ROOT), "src/")) {
    if (p === "src/core/asset_versions.js") continue;
    const text = await Deno.readTextFile(new URL(p, ROOT));
    assert(!text.includes("?v="), `${p} còn "?v="`);
  }
});

Deno.test("asset_versions.js có mục cho mọi tài nguyên code đang nạp", async () => {
  const mod = await import("../../src/core/asset_versions.js");
  const { versioned, versionQuery } = mod;
  const ASSET_VERSIONS = mod.ASSET_VERSIONS as Record<string, string>;
  for (const k of [
    "assets/models/vios_15emt.glb",
    "assets/models/player_char.glb",
    "assets/models/nt_city_water.glb",
    "assets/textures/TP_Asphalt_Color.ktx2",
    "assets/textures/NT_ZoneMask.png",
    "assets/data/nt_city.json",
    "assets/data/nt_gen_houses.bin",
    "src/engine-worklet.js",
    "styles.css",
  ]) {
    assert(/^[0-9a-f]{8}$/.test(ASSET_VERSIONS[k] ?? ""), `thiếu ${k}`);
  }
  assertEquals(versioned("./assets/models/vios_15emt.glb"), `./assets/models/vios_15emt.glb?v=${ASSET_VERSIONS["assets/models/vios_15emt.glb"]}`);
  assertEquals(versioned("./assets/x.glb?v=1"), "./assets/x.glb?v=1");
  assertEquals(versioned("./khong/co.bin"), "./khong/co.bin");
  assertEquals(versionQuery("src/engine-worklet.js"), `?v=${ASSET_VERSIONS["src/engine-worklet.js"]}`);
  // mọi tài nguyên code tham chiếu bằng versioned('./assets/...') phải có trong bảng
  for (const p of await listJs(new URL("src/", ROOT), "src/")) {
    const text = await Deno.readTextFile(new URL(p, ROOT));
    for (const m of text.matchAll(/versioned\(['`](\.\/assets\/[^'`$]+)['`]\)/g)) {
      assert(ASSET_VERSIONS[m[1].slice(2)], `${p}: ${m[1]} không có trong asset_versions.js`);
    }
  }
});

Deno.test("stamp_versions.py --check: index.html và asset_versions.js đang khớp nội dung file", async () => {
  const py = Deno.env.get("STAMP_PYTHON") ?? (Deno.build.os === "windows"
    ? "C:\\Program Files\\Blender Foundation\\Blender 5.3\\5.3\\python\\bin\\python.exe"
    : "python3");
  let out: Deno.CommandOutput;
  try {
    out = await new Deno.Command(py, { args: ["tools/stamp_versions.py", "--check"], cwd: ROOT, stdout: "piped", stderr: "piped" }).output();
  } catch {
    console.warn(`  (bỏ qua: không chạy được ${py}; đặt STAMP_PYTHON để chỉ đường Python)`);
    return;
  }
  const msg = new TextDecoder().decode(out.stdout) + new TextDecoder().decode(out.stderr);
  assert(out.success, msg);
});

Deno.test("run_gpu.ts: nhận diện GPU phần mềm, thống kê khung hình, đọc tham số", () => {
  assert(isSoftwareRenderer("ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)"));
  assert(isSoftwareRenderer("llvmpipe (LLVM 15.0.7, 256 bits)"));
  assert(isSoftwareRenderer("ANGLE (Microsoft, Microsoft Basic Render Driver Direct3D11 vs_5_0 ps_5_0)"));
  assert(!isSoftwareRenderer("ANGLE (NVIDIA, NVIDIA GeForce RTX 4060 Laptop GPU Direct3D11 vs_5_0 ps_5_0, D3D11)"));
  assert(!isSoftwareRenderer("ANGLE (AMD, AMD Radeon(TM) 780M Graphics Direct3D11 vs_5_0 ps_5_0, D3D11)"));
  const ms = Array(99).fill(10).concat([50]);
  const s = frameStats(ms);
  assertEquals(s.frames, 100);
  assertEquals(s.ms_median, 10);
  assertEquals(s.low1_fps, 20); // 1% chậm nhất = khung 50 ms
  assertEquals(s.ms_max, 50);
  assertEquals(frameStats([]).frames, 0);
  const a = parseArgs(["--", "--uncap", "--preset", "Vua", "--seconds", "5"]);
  assertEquals([a.uncap, a.preset, a.seconds, a.out], [true, "Vua", 5, "test/perf/baseline.json"]);
});
