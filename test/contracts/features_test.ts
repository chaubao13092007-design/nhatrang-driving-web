// [PHASE 0.5] Registry tính năng (src/core/features.js)
import { assert, assertEquals, assertThrows } from "@std/assert";
import {
  disposeFeatures,
  fixedStepFeatures,
  initFeatures,
  listFeatures,
  notifyCameraModeChange,
  notifyPresetChange,
  notifyVehicleChange,
  registerFeature,
  updateFeatures,
} from "../../src/core/features.js";

function quietConsole<T>(fn: () => T): T {
  const orig = console.error;
  console.error = () => {};
  try {
    return fn();
  } finally {
    console.error = orig;
  }
}

Deno.test("chưa có tính năng: mọi hàm chạy không lỗi, không làm gì", async () => {
  disposeFeatures();
  await initFeatures({ car: {} });
  updateFeatures(0.016, {});
  fixedStepFeatures(1 / 120, {});
  notifyCameraModeChange("Cockpit");
  notifyPresetChange("Cao");
  assertEquals(listFeatures(), []);
  disposeFeatures();
});

Deno.test("chạy theo order, đủ vòng đời, gỡ được", async () => {
  disposeFeatures();
  const log: string[] = [];
  const mk = (id: string, order?: number) => ({
    id,
    order,
    init: (ctx: { tag: string }) => log.push(`${id}.init:${ctx.tag}`),
    update: (dt: number) => log.push(`${id}.update:${dt}`),
    fixedStep: () => log.push(`${id}.fixed`),
    onCameraModeChange: (m: string) => log.push(`${id}.cam:${m}`),
    onPresetChange: (p: string) => log.push(`${id}.preset:${p}`),
    onVehicleChange: (c: { id: string }) => log.push(`${id}.car:${c.id}`),
    dispose: () => log.push(`${id}.dispose`),
  });
  registerFeature(mk("b", 200));
  registerFeature(mk("a", 100));
  registerFeature(mk("c")); // mặc định 1000
  assertEquals(listFeatures().map((f) => f.id), ["a", "b", "c"]);
  // trước init thì update chưa chạy
  updateFeatures(1, {});
  assertEquals(log, []);
  await initFeatures({ tag: "ctx", car: { id: "vios" } });
  assertEquals(log.splice(0), ["a.init:ctx", "b.init:ctx", "c.init:ctx", "a.car:vios", "b.car:vios", "c.car:vios"]);
  updateFeatures(0.5, {});
  fixedStepFeatures(1 / 120, {});
  notifyCameraModeChange("Hood");
  notifyPresetChange("Vua");
  notifyVehicleChange({ id: "x" });
  assertEquals(log.splice(0), [
    "a.update:0.5", "b.update:0.5", "c.update:0.5",
    "a.fixed", "b.fixed", "c.fixed",
    "a.cam:Hood", "b.cam:Hood", "c.cam:Hood",
    "a.preset:Vua", "b.preset:Vua", "c.preset:Vua",
    "a.car:x", "b.car:x", "c.car:x",
  ]);
  disposeFeatures();
  assertEquals(log, ["c.dispose", "b.dispose", "a.dispose"]);
  assertEquals(listFeatures(), []);
});

Deno.test("tính năng lỗi chỉ tắt riêng nó, cái khác vẫn chạy", async () => {
  disposeFeatures();
  let good = 0;
  registerFeature({ id: "hong", update() { throw new Error("bum"); } });
  registerFeature({ id: "tot", update() { good++; } });
  await initFeatures({});
  quietConsole(() => {
    updateFeatures(0.016, {});
    updateFeatures(0.016, {});
  });
  assertEquals(good, 2);
  assertEquals(listFeatures().find((f) => f.id === "hong")?.disabled, true);
  disposeFeatures();
});

Deno.test("init lỗi không chặn khởi động", async () => {
  disposeFeatures();
  let ran = false;
  registerFeature({ id: "x", init() { throw new Error("init hỏng"); }, update() { ran = true; } });
  registerFeature({ id: "y", init: async () => {}, update() {} });
  const orig = console.error;
  console.error = () => {};
  try {
    await initFeatures({});
  } finally {
    console.error = orig;
  }
  updateFeatures(0.016, {});
  assertEquals(ran, false);
  assertEquals(listFeatures().find((f) => f.id === "y")?.disabled, false);
  disposeFeatures();
});

Deno.test("khai báo sai bị từ chối", () => {
  disposeFeatures();
  assertThrows(() => registerFeature({} as never));
  assertThrows(() => registerFeature({ id: "a", update: 5 } as never));
  assertThrows(() => registerFeature({ id: "a", order: "x" } as never));
  registerFeature({ id: "a" });
  assertThrows(() => registerFeature({ id: "a" }));
  disposeFeatures();
});

Deno.test("đăng ký muộn (sau khi game chạy) được khởi động ngay", async () => {
  disposeFeatures();
  await initFeatures({ car: { id: "vios" } });
  const log: string[] = [];
  registerFeature({ id: "late", init: () => { log.push("init"); }, onVehicleChange: () => { log.push("car"); } });
  await new Promise((r) => setTimeout(r, 0));
  assertEquals(log, ["init", "car"]);
  assert(listFeatures().some((f) => f.id === "late"));
  disposeFeatures();
});
