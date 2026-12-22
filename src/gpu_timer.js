// =====================================================================================
// ĐO THỜI GIAN GPU TỪNG LƯỢT VẼ (EXT_disjoint_timer_query_webgl2)
// - Chỉ đo khi có "người nghe" (bảng F3 đang mở hoặc bộ đo ?perf=1); lúc chơi không tốn gì.
// - WebGL không cho lồng truy vấn: lượt bóng đổ nằm trong cảnh chính được tách bằng cách dừng rồi đo tiếp.
// - Kết quả về trễ vài khung; gặp GPU_DISJOINT (GPU đổi xung/bị ngắt) thì bỏ hết số đang chờ.
// =====================================================================================

export class GpuTimer {
  constructor(renderer) {
    this.gl = renderer.getContext();
    this.ext = this.gl.getExtension('EXT_disjoint_timer_query_webgl2');
    this.supported = !!this.ext;
    this.sinks = new Set();
    this.frames = []; // khung đã vẽ, đang chờ kết quả
    this.cur = null;  // truy vấn đang mở (tối đa 1)
    if (this.supported) this._hookShadow(renderer.shadowMap);
  }

  // Mở một bộ gom số liệu; trả về đối tượng { frames, ms: { nhãn: tổng ms } }
  open() {
    const sink = { frames: 0, ms: {} };
    this.sinks.add(sink);
    return sink;
  }

  close(sink) {
    this.sinks.delete(sink);
    if (!this.sinks.size) this._drop();
  }

  // Gọi 1 lần mỗi khung, trước lượt vẽ đầu tiên
  beginFrame() {
    if (!this.supported || !this.sinks.size) return;
    this._poll();
    this.frames.push({ queries: [], sinks: [...this.sinks] });
    // kết quả không về quá lâu (tab bị che...): bỏ khung cũ
    while (this.frames.length > 16) this._free(this.frames.shift());
  }

  // Trả về true nếu đã mở truy vấn (truyền lại cho end)
  begin(label) {
    const frame = this.frames[this.frames.length - 1];
    if (!frame || this.cur || !this.sinks.size) return false;
    const query = this.gl.createQuery();
    this.gl.beginQuery(this.ext.TIME_ELAPSED_EXT, query);
    this.cur = { query, label };
    frame.queries.push(this.cur);
    return true;
  }

  end(token) {
    if (!token || !this.cur) return;
    this.gl.endQuery(this.ext.TIME_ELAPSED_EXT);
    this.cur = null;
  }

  _poll() {
    const gl = this.gl;
    if (gl.getParameter(this.ext.GPU_DISJOINT_EXT)) { this._drop(); return; }
    while (this.frames.length) {
      const f = this.frames[0];
      if (!f.queries.every((q) => gl.getQueryParameter(q.query, gl.QUERY_RESULT_AVAILABLE))) return;
      const ms = {};
      for (const q of f.queries) ms[q.label] = (ms[q.label] || 0) + gl.getQueryParameter(q.query, gl.QUERY_RESULT) / 1e6;
      for (const sink of f.sinks) {
        sink.frames++;
        for (const k in ms) sink.ms[k] = (sink.ms[k] || 0) + ms[k];
      }
      this._free(this.frames.shift());
    }
  }

  _free(frame) {
    for (const q of frame.queries) this.gl.deleteQuery(q.query);
  }

  _drop() {
    this.end(true);
    for (const f of this.frames) this._free(f);
    this.frames.length = 0;
  }

  _hookShadow(shadowMap) {
    const orig = shadowMap.render.bind(shadowMap);
    shadowMap.render = (lights, scene, camera) => {
      const skip = !this.cur || !shadowMap.enabled || !lights.length || (!shadowMap.autoUpdate && !shadowMap.needsUpdate);
      if (skip) return orig(lights, scene, camera);
      const back = this.cur.label;
      this.end(true);
      const t = this.begin('bóng đổ');
      try {
        return orig(lights, scene, camera);
      } finally {
        this.end(t);
        this.begin(back);
      }
    };
  }
}

// Trung bình ms/khung của một bộ gom (null nếu chưa có khung nào)
export function gpuAverage(sink) {
  if (!sink || !sink.frames) return null;
  const passes = {};
  let total = 0;
  for (const k in sink.ms) {
    passes[k] = +(sink.ms[k] / sink.frames).toFixed(3);
    total += sink.ms[k] / sink.frames;
  }
  return { passes, total: +total.toFixed(3), frames: sink.frames };
}
