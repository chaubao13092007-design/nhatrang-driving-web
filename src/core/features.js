// =====================================================================================
// [PHASE 0.5] FEATURE REGISTRY — "ổ cắm" cho các Phase sau cắm tính năng mới vào game
// -------------------------------------------------------------------------------------
// Mỗi tính năng mới (Phase 1–11) là MỘT file trong src/features/, tự gọi registerFeature()
// rồi được thêm đúng 1 dòng import vào src/features/index.js. main.js không phải sửa thêm.
//
// Vòng đời một tính năng (mọi hàm đều tuỳ chọn):
//   init(ctx)                 gọi 1 lần sau khi thế giới, xe, camera, HUD đã sẵn sàng (có thể async)
//   fixedStep(dt, ctx)        gọi mỗi bước vật lý 120 Hz, NGAY SAU car.step + world.step
//   update(dt, ctx)           gọi mỗi khung hình, sau khi cập nhật xe/thế giới, trước khi vẽ gương và cảnh chính
//   onCameraModeChange(mode)  'Chase' | 'ChaseFar' | 'Hood' | 'Cockpit'
//   onPresetChange(preset)    'Thap' | 'Vua' | 'Cao' (Phase 1 thêm 'SieuThuc')
//   onVehicleChange(car)      khi đổi xe (lúc khởi động gọi 1 lần với xe Vios)
//   dispose()                 gỡ tính năng
//
// Thứ tự chạy theo `order` (nhỏ chạy trước; cùng order thì theo thứ tự đăng ký).
// Một tính năng bị lỗi chỉ bị tắt riêng nó (in lỗi ra console 1 lần), game vẫn chạy tiếp.
// Khi CHƯA có tính năng nào đăng ký (như ngay sau Phase 0.5), mọi hàm dưới đây không làm gì,
// nên game chạy y hệt trước.
// =====================================================================================

const HOOKS = ['init', 'update', 'fixedStep', 'onCameraModeChange', 'onPresetChange', 'onVehicleChange', 'dispose'];

/** @type {Array<{id:string, order:number, seq:number, disabled:boolean, [k:string]:any}>} */
const registry = [];
let seqCounter = 0;
let initialized = false;
let initCtx = null;
// Thời gian tối đa chờ init() của MỘT tính năng (ms). Quá hạn thì tắt riêng nó, game vẫn vào được.
const DEFAULT_INIT_TIMEOUT_MS = 15000;
let initTimeoutMs = DEFAULT_INIT_TIMEOUT_MS;
const TIMED_OUT = Symbol('timed-out');

function reportError(feature, hook, err) {
  if (feature.disabled) return;
  feature.disabled = true;
  console.error(`[features] Tính năng "${feature.id}" lỗi ở ${hook}() và đã được tắt riêng:`, err);
}

function sortRegistry() {
  registry.sort((a, b) => (a.order - b.order) || (a.seq - b.seq));
}

/**
 * Đăng ký một tính năng. Trả về đối tượng đã đăng ký.
 * @param {{id:string, order?:number, init?:Function, update?:Function, fixedStep?:Function,
 *          onCameraModeChange?:Function, onPresetChange?:Function, onVehicleChange?:Function, dispose?:Function}} def
 */
export function registerFeature(def) {
  if (!def || typeof def.id !== 'string' || !def.id.trim()) {
    throw new Error('[features] registerFeature cần { id: "ten-tinh-nang" }');
  }
  if (registry.some((f) => f.id === def.id)) {
    throw new Error(`[features] Trùng id tính năng "${def.id}"`);
  }
  for (const k of HOOKS) {
    if (def[k] !== undefined && typeof def[k] !== 'function') {
      throw new Error(`[features] "${def.id}".${k} phải là hàm`);
    }
  }
  const order = def.order === undefined ? 1000 : Number(def.order);
  if (!Number.isFinite(order)) throw new Error(`[features] "${def.id}".order phải là số`);
  const feature = { ...def, order, seq: seqCounter++, disabled: false, starting: false, ready: false };
  registry.push(feature);
  sortRegistry();
  // Đăng ký muộn (sau khi game đã chạy): khởi động ngay. Tính năng chỉ nhận update/fixedStep/...
  // khi init() đã chạy XONG (ready = true), kể cả khi init() là hàm async chạy lâu.
  if (initialized) {
    startFeature(feature, initCtx).then(() => {
      if (feature.ready && initCtx?.car) callHook(feature, 'onVehicleChange', [initCtx.car]);
    });
  }
  return feature;
}

/** Danh sách tính năng đang có (bản sao, chỉ để đọc / kiểm tra). */
export function listFeatures() {
  return registry.map((f) => ({ id: f.id, order: f.order, disabled: f.disabled }));
}

/**
 * Chạy init() của một tính năng (nếu có) rồi đánh dấu sẵn sàng. Không bao giờ ném lỗi ra ngoài.
 * Trước khi xong, runHook bỏ qua tính năng này, nên update()/fixedStep() không thể chạy trước init().
 */
async function startFeature(f, ctx, timeoutMs = initTimeoutMs) {
  f.starting = true;
  if (f.init) {
    const run = Promise.resolve().then(() => f.init(ctx));
    let timer = null;
    const timedOut = new Promise((resolve) => { timer = setTimeout(() => resolve(TIMED_OUT), timeoutMs); });
    let result;
    try {
      result = await Promise.race([run, timedOut]);
    } catch (err) {
      reportError(f, 'init', err);
      return;
    } finally {
      clearTimeout(timer);
    }
    if (result === TIMED_OUT) {
      // init() treo quá lâu: tắt riêng tính năng này để màn hình tải không chờ mãi.
      // Nếu sau này init() xong thì gọi dispose() để gỡ những gì nó đã kịp dựng.
      reportError(f, 'init', new Error(`init() chưa xong sau ${timeoutMs / 1000} s`));
      run.then(() => { try { f.dispose?.(); } catch (_) { /* bỏ qua */ } }, () => {});
      return;
    }
  }
  if (!f.disabled && registry.includes(f)) f.ready = true;
}

function callHook(f, hook, args) {
  const fn = f[hook];
  if (!fn || f.disabled || !f.ready) return;
  try {
    fn.apply(f, args);
  } catch (err) {
    reportError(f, hook, err);
  }
}

/** Gọi init() của mọi tính năng theo thứ tự (mỗi cái chờ tối đa timeoutMs), rồi onVehicleChange(ctx.car). */
export async function initFeatures(ctx, { timeoutMs = DEFAULT_INIT_TIMEOUT_MS } = {}) {
  initCtx = ctx;
  initTimeoutMs = timeoutMs;
  // Lặp đến khi hết tính năng chưa khởi động: một tính năng đăng ký trong lúc chờ init()
  // của tính năng khác cũng được khởi động, không bị bỏ sót.
  for (;;) {
    const pending = registry.filter((f) => !f.starting && !f.disabled);
    if (pending.length === 0) break;
    for (const f of pending) await startFeature(f, ctx);
  }
  initialized = true;
  if (ctx?.car) notifyVehicleChange(ctx.car);
}

function runHook(hook, ...args) {
  for (let i = 0; i < registry.length; i++) callHook(registry[i], hook, args);
}

export function updateFeatures(dt, ctx) {
  if (registry.length === 0 || !initialized) return;
  runHook('update', dt, ctx);
}

export function fixedStepFeatures(dt, ctx) {
  if (registry.length === 0 || !initialized) return;
  runHook('fixedStep', dt, ctx);
}

export function notifyCameraModeChange(mode) {
  if (registry.length === 0 || !initialized) return;
  runHook('onCameraModeChange', mode);
}

export function notifyPresetChange(preset) {
  if (registry.length === 0 || !initialized) return;
  runHook('onPresetChange', preset);
}

export function notifyVehicleChange(car) {
  if (registry.length === 0 || !initialized) return;
  runHook('onVehicleChange', car);
}

/** Gỡ toàn bộ tính năng (dùng cho test, hoặc khi tải lại trò chơi). */
export function disposeFeatures() {
  for (const f of [...registry].reverse()) {
    if (!f.dispose) continue;
    try {
      f.dispose();
    } catch (err) {
      console.error(`[features] "${f.id}" lỗi khi dispose():`, err);
    }
  }
  registry.length = 0;
  initialized = false;
  initCtx = null;
  initTimeoutMs = DEFAULT_INIT_TIMEOUT_MS;
}
