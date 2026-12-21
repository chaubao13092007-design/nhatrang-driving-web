// [PHASE 0.5] Hàm thuần của run_gpu.ts (không cần trình duyệt) — tách riêng để test được ở mọi máy.

export type Args = {
  uncap: boolean;
  url: string | null;
  port: number;
  preset: string | null;
  seconds: number;
  warmup: number;
  width: number;
  height: number;
  chrome: string | null;
  out: string;
  strict: boolean;
};

export function parseArgs(argv: string[]): Args {
  const a: Args = {
    uncap: false,
    url: null,
    port: 8174,
    preset: "Cao",
    seconds: 10,
    warmup: 4,
    width: 1920,
    height: 1080,
    chrome: null,
    out: "test/perf/baseline.json",
    strict: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i];
    const v = () => {
      const x = argv[++i];
      if (x === undefined) throw new Error(`Thiếu giá trị cho ${k}`);
      return x;
    };
    if (k === "--uncap") a.uncap = true;
    else if (k === "--strict") a.strict = true;
    else if (k === "--url") a.url = v();
    else if (k === "--port") a.port = Number(v());
    else if (k === "--preset") a.preset = v();
    else if (k === "--no-preset") a.preset = null;
    else if (k === "--seconds") a.seconds = Number(v());
    else if (k === "--warmup") a.warmup = Number(v());
    else if (k === "--width") a.width = Number(v());
    else if (k === "--height") a.height = Number(v());
    else if (k === "--chrome") a.chrome = v();
    else if (k === "--out") a.out = v();
    else if (k === "--") continue;
    else throw new Error(`Tham số lạ: ${k}`);
  }
  return a;
}

/** Renderer phần mềm (CPU) — đo trên đây là vô nghĩa. */
export function isSoftwareRenderer(renderer: string): boolean {
  return /swiftshader|llvmpipe|softpipe|microsoft basic render|software rasterizer/i.test(renderer);
}

export type FrameStats = {
  frames: number;
  fps_avg: number;
  ms_avg: number;
  ms_median: number;
  ms_p95: number;
  ms_p99: number;
  ms_max: number;
  low1_fps: number; // trung bình 1% khung hình chậm nhất, đổi ra FPS
  low01_fps: number; // 0,1% low
};

/** Thống kê từ danh sách thời gian từng khung hình (ms). */
export function frameStats(ms: number[]): FrameStats {
  const n = ms.length;
  if (n === 0) {
    return { frames: 0, fps_avg: 0, ms_avg: 0, ms_median: 0, ms_p95: 0, ms_p99: 0, ms_max: 0, low1_fps: 0, low01_fps: 0 };
  }
  const sorted = [...ms].sort((x, y) => x - y);
  const sum = ms.reduce((s, x) => s + x, 0);
  const pct = (p: number) => sorted[Math.min(n - 1, Math.max(0, Math.ceil(p * n) - 1))];
  const worstAvg = (frac: number) => {
    const k = Math.max(1, Math.round(n * frac));
    const worst = sorted.slice(n - k);
    return worst.reduce((s, x) => s + x, 0) / worst.length;
  };
  const r2 = (x: number) => Math.round(x * 100) / 100;
  return {
    frames: n,
    fps_avg: r2(1000 * n / sum),
    ms_avg: r2(sum / n),
    ms_median: r2(pct(0.5)),
    ms_p95: r2(pct(0.95)),
    ms_p99: r2(pct(0.99)),
    ms_max: r2(sorted[n - 1]),
    low1_fps: r2(1000 / worstAvg(0.01)),
    low01_fps: r2(1000 / worstAvg(0.001)),
  };
}
