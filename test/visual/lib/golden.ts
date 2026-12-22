// Kịch bản vàng: ảnh gốc cố định trong test/visual/golden/<tên>/<khung>.png (commit vào git), manifest.json ghi card đồ
// hoạ đã dựng ảnh. Hỏng khi: lỗi trang / console.error, một bước "check" không đạt, hoặc ảnh lệch quá ngưỡng trên CÙNG
// card đồ hoạ. Card khác thì báo "khác máy" và không so ảnh.
import { captureScenario } from "./capture.ts";
import { diffPngs } from "./diff.ts";
import type { Scenario } from "./types.ts";

const ROOT = "test/visual/golden";
const OUT = ".parallax/golden-out"; // ảnh mới + ảnh khác biệt khi hỏng (không commit)

interface GoldenManifest {
  scenario: string;
  renderer: string;
  viewport: { width: number; height: number } | null;
  keyframes: string[];
}

async function readJson<T>(path: string): Promise<T | null> {
  try {
    return JSON.parse(await Deno.readTextFile(path));
  } catch (err) {
    if (err instanceof Deno.errors.NotFound) return null;
    throw err;
  }
}

export async function runGolden(
  baseUrl: string,
  scenario: Scenario,
): Promise<boolean> {
  const t0 = Date.now();
  console.log(`\n▶ ${scenario.name}`);
  let result;
  try {
    result = await captureScenario(baseUrl, scenario);
  } catch (err) {
    console.log(`  HỎNG: ${(err as Error).message}`);
    return false;
  }
  const { shots, errors, checks, renderer } = result;
  let ok = true;
  for (const e of errors) console.log(`  HỎNG ${e}`);
  if (errors.length) ok = false;
  for (const c of checks) {
    console.log(`  ${c.ok ? "đạt" : "HỎNG"} kiểm tra ${JSON.stringify(c.info)}`);
    if (!c.ok) ok = false;
  }

  if (Object.keys(shots).length) {
    const dir = `${ROOT}/${scenario.name}`;
    const manifest = await readJson<GoldenManifest>(`${dir}/manifest.json`);
    if (manifest && manifest.renderer !== renderer) {
      console.log(
        `  khác máy: ảnh gốc dựng bằng "${manifest.renderer}", máy này "${renderer}" — không so ảnh`,
      );
    }
    for (const [name, png] of Object.entries(shots)) {
      if (!manifest?.keyframes.includes(name)) {
        // chỉ ghi ảnh gốc mới khi lần chạy sạch lỗi
        if (!ok) continue;
        await Deno.mkdir(dir, { recursive: true });
        await Deno.writeFile(`${dir}/${name}.png`, png);
        console.log(`  ${name}: ghi ảnh gốc mới`);
        continue;
      }
      await Deno.mkdir(`${OUT}/${scenario.name}`, { recursive: true });
      await Deno.writeFile(`${OUT}/${scenario.name}/${name}.png`, png);
      if (manifest.renderer !== renderer) continue;
      const { ratio, diffPng } = diffPngs(
        await Deno.readFile(`${dir}/${name}.png`),
        png,
      );
      const pass = ratio <= (scenario.threshold ?? 0.02);
      console.log(
        `  ${name}: ${pass ? "đạt" : "HỎNG"}, lệch ${(ratio * 100).toFixed(3)}%`,
      );
      if (!pass) {
        ok = false;
        await Deno.writeFile(`${OUT}/${scenario.name}/${name}.diff.png`, diffPng);
      }
    }
    const names = Object.keys(shots).filter((n) => ok || manifest?.keyframes.includes(n));
    if (!manifest && ok) {
      const m: GoldenManifest = {
        scenario: scenario.name,
        renderer: renderer!,
        viewport: scenario.device?.viewport ?? null,
        keyframes: names,
      };
      await Deno.writeTextFile(
        `${dir}/manifest.json`,
        JSON.stringify(m, null, 2) + "\n",
      );
    }
  }
  console.log(`  ${ok ? "ĐẠT" : "HỎNG"} (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
  return ok;
}

// `accept <tên> <khung>`: lấy ảnh mới nhất trong .parallax/golden-out làm ảnh gốc (đổi luôn card đồ hoạ trong manifest
// thì phải xoá thư mục ảnh gốc rồi chạy lại). Trả false nếu không phải kịch bản golden.
export async function acceptGolden(
  scenario: string,
  keyframe: string,
): Promise<boolean> {
  const dir = `${ROOT}/${scenario}`;
  if (!await readJson(`${dir}/manifest.json`)) return false;
  await Deno.copyFile(`${OUT}/${scenario}/${keyframe}.png`, `${dir}/${keyframe}.png`);
  console.log(`đã nhận ${scenario}/${keyframe} làm ảnh gốc mới`);
  return true;
}
