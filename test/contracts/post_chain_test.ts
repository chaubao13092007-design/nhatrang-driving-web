// [PHASE 0.5] Chuỗi hậu kỳ (src/core/post_chain.js): thứ tự cố định, FSR1 phải sau tone map
import { assertEquals, assertThrows } from "@std/assert";
import { PASS_ORDER, PostChain, validatePass } from "../../src/core/post_chain.js";

Deno.test("thứ tự chuẩn v3.1", () => {
  assertEquals(PASS_ORDER, {
    SHARED_PREPASS: 100,
    MAIN_HDR: 200,
    GTAO_SSR_VOLUMETRIC: 300,
    TAA: 400,
    BLOOM: 500,
    TONEMAP_LUT: 600,
    UPSCALE_AA: 700,
    GRAIN_OVERLAY: 800,
  });
});

Deno.test("pass được sắp theo order dù đăng ký lộn xộn, chuyền buffer cho nhau", () => {
  const chain = new PostChain();
  const seen: string[] = [];
  type Space = "hdr" | "ldr" | "hdr->ldr";
  const pass = (id: string, order: number, space: Space) => ({
    id,
    order,
    space,
    render: (_f: unknown, input: string) => {
      seen.push(id);
      return `${input}>${id}`;
    },
  });
  chain.register(pass("fsr1", PASS_ORDER.UPSCALE_AA, "ldr"));
  chain.register(pass("taa", PASS_ORDER.TAA, "hdr"));
  chain.register(pass("agx", PASS_ORDER.TONEMAP_LUT, "hdr->ldr"));
  chain.register(pass("bloom", PASS_ORDER.BLOOM, "hdr"));
  chain.register(pass("grain", PASS_ORDER.GRAIN_OVERLAY, "ldr"));
  assertEquals(chain.order(), ["400:taa", "500:bloom", "600:agx", "700:fsr1", "800:grain"]);
  assertEquals(chain.render({ input: "hdr" }), "hdr>taa>bloom>agx>fsr1>grain");
  chain.setEnabled("bloom", false);
  assertEquals(chain.render({ input: "x" }), "x>taa>agx>fsr1>grain");
  assertEquals(chain.unregister("taa"), true);
  assertEquals(chain.order(), ["600:agx", "700:fsr1", "800:grain"]);
});

Deno.test("từ chối FSR1/RCAS (LDR) đặt trước tone map và TAA (HDR) đặt sau tone map", () => {
  const chain = new PostChain();
  assertThrows(() => chain.register({ id: "fsr-sai", order: 450, space: "ldr", render() {} }));
  assertThrows(() => chain.register({ id: "taa-sai", order: 650, space: "hdr", render() {} }));
  assertThrows(() => chain.register({ id: "tm-sai", order: 500, space: "hdr->ldr", render() {} }));
  assertThrows(() => chain.register({ id: "khong-render", order: 100, space: "hdr" } as never));
  chain.register({ id: "ok", order: 610, space: "hdr->ldr", render() {} });
  assertThrows(() => chain.register({ id: "ok", order: 610, space: "hdr->ldr", render() {} }));
});

Deno.test("setup / setSize gọi cho cả pass đăng ký muộn", () => {
  const chain = new PostChain();
  const log: string[] = [];
  chain.register({ id: "a", order: 200, space: "hdr", render() {}, setup: () => log.push("a.setup"), setSize: (w: number) => log.push(`a.size${w}`) });
  chain.setup({});
  chain.setSize(1920, 1080);
  chain.register({ id: "b", order: 300, space: "hdr", render() {}, setup: () => log.push("b.setup"), setSize: (w: number) => log.push(`b.size${w}`) });
  assertEquals(log, ["a.setup", "a.size1920", "b.setup", "b.size1920"]);
});

Deno.test("validatePass báo lỗi rõ ràng", () => {
  assertEquals(validatePass({ id: "x", order: 200, space: "hdr", render() {} }), []);
  assertEquals(validatePass({ id: "x", order: 2000, space: "hdr", render() {} }).length > 0, true);
});
