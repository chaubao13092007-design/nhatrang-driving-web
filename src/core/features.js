// Sổ đăng ký tính năng: mỗi tính năng mới là 1 tệp trong src/features/, tự gọi registerFeature(), và được thêm
// đúng 1 dòng import vào src/features/index.js. Không ai phải sửa vòng lặp trong main.js nữa.
//
// registerFeature({
//   id: 'wiper',            // bắt buộc, không trùng
//   order: 100,             // nhỏ chạy trước (mặc định 100)
//   init(ctx) {},           // chạy 1 lần sau khi thế giới + xe đã sẵn sàng (được phép async)
//   fixedStep(dt, ctx) {},  // 120 Hz, NGAY SAU car.step() + world.step(); không chạy khi tạm dừng
//   update(dt, ctx) {},     // mỗi khung hình, sau khi xe + camera đã cập nhật, trước khi vẽ (kiểm ctx.paused nếu cần)
//   onCameraModeChange(mode, ctx) {}, onPresetChange(preset, ctx) {}, onVehicleChange(car, ctx) {},
//   dispose(ctx) {},
// });
//
// Tính năng nào ném lỗi thì chỉ tính năng đó bị tắt (báo 1 lần ra console), game vẫn chạy.

const HOOKS = ['fixedStep', 'update', 'onCameraModeChange', 'onPresetChange', 'onVehicleChange'];
const defs = new Map();

export function registerFeature(def) {
  if (!def || !def.id) throw new Error('registerFeature: thiếu id');
  if (defs.has(def.id)) throw new Error(`registerFeature: trùng id "${def.id}"`);
  defs.set(def.id, def);
  return def;
}

export class FeatureHost {
  constructor(ctx) {
    this.ctx = ctx;
    this.active = [];
    this.hooks = Object.fromEntries(HOOKS.map((h) => [h, []]));
  }

  async initAll() {
    const list = [...defs.values()].sort((a, b) => (a.order ?? 100) - (b.order ?? 100));
    for (const f of list) {
      try {
        await f.init?.(this.ctx);
        this.active.push(f);
      } catch (err) {
        console.error(`[tính năng ${f.id}] lỗi khởi tạo, đã tắt:`, err);
      }
    }
    this._rebuild();
  }

  _rebuild() {
    for (const h of HOOKS) this.hooks[h] = this.active.filter((f) => typeof f[h] === 'function');
  }

  _disable(f, hook, err) {
    console.error(`[tính năng ${f.id}] lỗi ở ${hook}, đã tắt:`, err);
    this.active = this.active.filter((x) => x !== f);
    this._rebuild();
    try { f.dispose?.(this.ctx); } catch { /* đang tắt vì lỗi, bỏ qua */ }
  }

  // Không cấp phát bộ nhớ mỗi khung hình: duyệt mảng dựng sẵn.
  _run(hook, arg) {
    const list = this.hooks[hook];
    for (let i = 0; i < list.length; i++) {
      try { list[i][hook](arg, this.ctx); } catch (err) { this._disable(list[i], hook, err); }
    }
  }

  fixedStep(dt) { this._run('fixedStep', dt); }
  update(dt) { this._run('update', dt); }
  cameraMode(mode) { this._run('onCameraModeChange', mode); }
  preset(name) { this._run('onPresetChange', name); }
  vehicle(car) { this._run('onVehicleChange', car); }

  get(id) { return this.active.find((f) => f.id === id) || null; }
}
