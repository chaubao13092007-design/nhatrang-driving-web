// Chuỗi hậu kỳ theo số thứ tự cố định. Pass mới chỉ cần chain.add(id, ORDER.x, pass, 'nhãn F3'), không phải sửa postfx.js.
export const ORDER = {
  PREPASS: 100, // độ sâu + pháp tuyến + vận tốc dùng chung
  MAIN: 200, // cảnh chính HDR
  SCREEN_SPACE: 300, // GTAO / SSR / sương khối
  TAA: 400,
  BLOOM: 500,
  GRADE: 600, // tông màu + chỉnh màu
  AA_UPSCALE: 700, // SMAA / FSR1
  OUTPUT: 800, // hạt phim, xuất ra màn hình
};

export class PostChain {
  constructor(composer) {
    this.composer = composer;
    this.items = [];
    this.gpu = null; // GpuTimer, đo ms GPU từng đoạn khi F3 mở
    this.activeStage = null; // đoạn đang vẽ, để bảng F3 tách phần chính / GTAO / hậu kỳ
  }

  add(id, order, pass, stage = 'hậu kỳ') {
    if (this.items.some((it) => it.id === id)) throw new Error(`PostChain: trùng pass "${id}"`);
    const orig = pass.render.bind(pass);
    pass.render = (...args) => {
      const prev = this.activeStage;
      this.activeStage = stage;
      const t = this.gpu?.begin(stage);
      try { return orig(...args); } finally { this.gpu?.end(t); this.activeStage = prev; }
    };
    let at = this.items.findIndex((it) => it.order > order);
    if (at < 0) at = this.items.length;
    this.items.splice(at, 0, { id, order, pass, stage });
    this.composer.insertPass(pass, at);
    return pass;
  }

  remove(id) {
    const i = this.items.findIndex((it) => it.id === id);
    if (i < 0) return;
    this.composer.removePass(this.items[i].pass);
    this.items.splice(i, 1);
  }

  get(id) { return this.items.find((it) => it.id === id)?.pass || null; }
}
