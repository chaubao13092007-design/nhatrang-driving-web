// =====================================================================================
// [PHASE 0.5] POST CHAIN — khung chuỗi hậu kỳ có thứ tự cố định (Phase 1, 2, 7 cắm pass vào đây)
// -------------------------------------------------------------------------------------
// Thứ tự chuẩn đã chốt trong MASTER_PLAN v3.1 (sửa lỗi #4: FSR 1 phải chạy SAU tone mapping):
//   100 SharedPrepass → 200 MainHDR → 300 GTAO/SSR/Volumetric → 400 TAA → 500 Bloom
//   → 600 ToneMap + LUT (HDR → LDR) → 700 FSR1 / SMAA → 800 Grain / Vignette / HUD overlay
//
// Mỗi pass khai báo `space`: 'hdr' (ảnh tuyến tính chưa nén sáng) hoặc 'ldr' (đã tone map).
// register() từ chối pass đặt sai chỗ (vd FSR1 'ldr' mà order < 600, TAA 'hdr' mà order > 600),
// để không Agent nào vô tình đưa FSR/RCAS lên trước AgX.
//
// Phase 0.5 CHỈ dựng khung, chưa nối vào postfx.js — hậu kỳ hiện tại (postfx.js) vẫn chạy y như cũ.
// Phase 1 chuyển postfx.js sang chuỗi này (MASTER_PLAN, Phase 1: "postfx.js chuyển sang post_chain").
// File này không phụ thuộc Three.js để test được ngoài trình duyệt.
// =====================================================================================

export const PASS_ORDER = Object.freeze({
  SHARED_PREPASS: 100,
  MAIN_HDR: 200,
  GTAO_SSR_VOLUMETRIC: 300,
  TAA: 400,
  BLOOM: 500,
  TONEMAP_LUT: 600,
  UPSCALE_AA: 700,
  GRAIN_OVERLAY: 800,
});

/** Pass có order nhỏ hơn mốc này làm việc trên HDR; lớn hơn là LDR. Đúng mốc là pass tone map. */
export const TONEMAP_ORDER = PASS_ORDER.TONEMAP_LUT;

/** Kiểm tra một khai báo pass, trả về danh sách lỗi. */
export function validatePass(pass) {
  const e = [];
  if (!pass || typeof pass !== 'object') return ['pass không phải đối tượng'];
  if (typeof pass.id !== 'string' || !pass.id) e.push('thiếu id');
  if (!Number.isFinite(pass.order) || pass.order < 0 || pass.order > 999) e.push(`"${pass.id}": order phải là số 0–999`);
  if (pass.space !== 'hdr' && pass.space !== 'ldr' && pass.space !== 'hdr->ldr') e.push(`"${pass.id}": space phải là 'hdr', 'ldr' hoặc 'hdr->ldr'`);
  if (Number.isFinite(pass.order)) {
    if (pass.space === 'hdr' && pass.order >= TONEMAP_ORDER) e.push(`"${pass.id}": pass HDR phải đứng trước tone map (order < ${TONEMAP_ORDER})`);
    if (pass.space === 'ldr' && pass.order <= TONEMAP_ORDER) e.push(`"${pass.id}": pass LDR phải đứng sau tone map (order > ${TONEMAP_ORDER})`);
    if (pass.space === 'hdr->ldr' && Math.floor(pass.order / 100) * 100 !== TONEMAP_ORDER) e.push(`"${pass.id}": pass tone map phải nằm trong khối ${TONEMAP_ORDER}–${TONEMAP_ORDER + 99}`);
  }
  for (const k of ['setup', 'render', 'setSize', 'dispose']) {
    if (pass[k] !== undefined && typeof pass[k] !== 'function') e.push(`"${pass.id}": ${k} phải là hàm`);
  }
  if (typeof pass.render !== 'function') e.push(`"${pass.id}": thiếu render()`);
  return e;
}

export class PostChain {
  constructor() {
    /** @type {Array<any>} */
    this.passes = [];
    this._seq = 0;
    this._ctx = null;
    this._size = null;
  }

  /**
   * @param {{id:string, order:number, space:'hdr'|'ldr'|'hdr->ldr', enabled?:boolean,
   *          setup?:Function, render:Function, setSize?:Function, dispose?:Function}} pass
   */
  register(pass) {
    const problems = validatePass(pass);
    if (problems.length) throw new Error('[post_chain] ' + problems.join('; '));
    if (this.passes.some((p) => p.id === pass.id)) throw new Error(`[post_chain] Trùng id pass "${pass.id}"`);
    // Kiểm tra theo pass tone map THẬT trong chuỗi (có thể ở bất kỳ đâu trong khối 600–699, vd 650):
    // chỉ một pass tone map; mọi pass LDR phải chạy SAU nó, mọi pass HDR TRƯỚC nó (cùng order cũng không được).
    const tm = pass.space === 'hdr->ldr' ? pass : this.passes.find((p) => p.space === 'hdr->ldr');
    if (pass.space === 'hdr->ldr' && this.passes.some((p) => p.space === 'hdr->ldr')) {
      throw new Error(`[post_chain] "${pass.id}": chuỗi đã có pass tone map, không thêm cái thứ hai`);
    }
    if (tm) {
      const others = pass.space === 'hdr->ldr' ? this.passes : [pass];
      for (const p of others) {
        if (p.space === 'ldr' && !(p.order > tm.order)) {
          throw new Error(`[post_chain] "${p.id}" (LDR, order ${p.order}) phải chạy sau pass tone map "${tm.id}" (order ${tm.order})`);
        }
        if (p.space === 'hdr' && !(p.order < tm.order)) {
          throw new Error(`[post_chain] "${p.id}" (HDR, order ${p.order}) phải chạy trước pass tone map "${tm.id}" (order ${tm.order})`);
        }
      }
    }
    const p = { enabled: true, ...pass, _seq: this._seq++ };
    this.passes.push(p);
    this.passes.sort((a, b) => (a.order - b.order) || (a._seq - b._seq));
    if (this._ctx) p.setup?.(this._ctx);
    if (this._size) p.setSize?.(this._size.w, this._size.h);
    return p;
  }

  unregister(id) {
    const i = this.passes.findIndex((p) => p.id === id);
    if (i < 0) return false;
    const [p] = this.passes.splice(i, 1);
    p.dispose?.();
    return true;
  }

  setEnabled(id, on) {
    const p = this.passes.find((x) => x.id === id);
    if (p) p.enabled = !!on;
    return !!p;
  }

  /** Thứ tự pass đang bật (để kiểm tra/hiển thị trong PerfPanel). */
  order() {
    return this.passes.filter((p) => p.enabled).map((p) => `${p.order}:${p.id}`);
  }

  setup(ctx) {
    this._ctx = ctx;
    for (const p of this.passes) p.setup?.(ctx);
  }

  setSize(w, h) {
    this._size = { w, h };
    for (const p of this.passes) p.setSize?.(w, h);
  }

  /**
   * Chạy các pass đang bật theo thứ tự. Mỗi pass nhận (frame, input) và trả về output cho pass sau
   * (thường là một render target; trả undefined thì giữ nguyên input).
   */
  render(frame) {
    let buf = frame?.input;
    for (const p of this.passes) {
      if (!p.enabled) continue;
      const out = p.render(frame, buf);
      if (out !== undefined) buf = out;
    }
    return buf;
  }

  dispose() {
    for (const p of [...this.passes].reverse()) p.dispose?.();
    this.passes.length = 0;
  }
}
