// [PHASE 0.5] Bảng phím (src/core/keymap.js) phải khớp 100% với phím thật trong src/main.js và gamepad.js.
// Chạy: deno task test:contracts
import { assert, assertEquals, assertThrows } from "@std/assert";
import {
  bindingForAction,
  bindingForCode,
  FORBIDDEN_BROWSER_KEYS,
  featureKeyDown,
  featureKeyUp,
  GAMEPAD_BUTTONS,
  KEY_BINDINGS,
  onKeyAction,
  validateKeymap,
} from "../../src/core/keymap.js";

const MAIN = await Deno.readTextFile(new URL("../../src/main.js", import.meta.url));
const GAMEPAD = await Deno.readTextFile(new URL("../../src/gamepad.js", import.meta.url));

/** Mọi mã phím (KeyboardEvent.code) mà main.js đang dùng. */
function codesUsedByMain(): Set<string> {
  const set = new Set<string>();
  const patterns = [
    /\bcode\s*===\s*'([A-Za-z0-9]+)'/g, // code === 'KeyP'
    /\bkeys\[\s*'([A-Za-z0-9]+)'\s*\]/g, // keys['KeyW']
    /\be\.code\s*===\s*'([A-Za-z0-9]+)'/g, // e.code === 'Space'
  ];
  for (const re of patterns) for (const m of MAIN.matchAll(re)) set.add(m[1]);
  return set;
}

type FakeEvent = { code: string; repeat?: boolean; altKey?: boolean; target?: unknown; prevented: boolean; preventDefault(): void };
function ev(code: string, extra: Partial<FakeEvent> = {}): FakeEvent {
  return { code, repeat: false, altKey: false, target: null, prevented: false, preventDefault() { this.prevented = true; }, ...extra };
}

Deno.test("bảng phím hợp lệ: không trùng phím, không dùng phím trình duyệt bị cấm", () => {
  assertEquals(validateKeymap(), []);
  for (const b of KEY_BINDINGS) for (const c of b.codes) assert(!FORBIDDEN_BROWSER_KEYS.includes(c), `${b.action} dùng ${c}`);
  for (const k of ["F1", "F5", "F6", "F7", "F10", "F11", "F12"]) assert(FORBIDDEN_BROWSER_KEYS.includes(k));
});

Deno.test("validateKeymap bắt được phím trùng và phím bị cấm", () => {
  const bad = [
    { action: "a", codes: ["KeyX"], owner: "x", status: "reserved", label: "" },
    { action: "b", codes: ["KeyX", "F5"], owner: "x", status: "reserved", label: "" },
  ];
  const p = validateKeymap(bad as never);
  assert(p.some((s: string) => s.includes("KeyX")));
  assert(p.some((s: string) => s.includes("F5")));
});

Deno.test("mọi phím main.js đang dùng đều có trong bảng (owner main.js), và ngược lại", () => {
  const used = codesUsedByMain();
  assert(used.size >= 40, `chỉ tìm thấy ${used.size} phím trong main.js — mẫu tìm kiếm hỏng?`);
  for (const code of used) {
    const b = bindingForCode(code);
    assert(b, `main.js dùng ${code} nhưng keymap.js chưa có`);
    assertEquals(b.owner, "main.js", `${code} là phím main.js nhưng keymap ghi owner ${b.owner}`);
  }
  for (const b of KEY_BINDINGS) {
    if (b.owner !== "main.js") continue;
    for (const c of b.codes) assert(used.has(c), `keymap ghi ${c} (${b.action}) là phím main.js nhưng main.js không dùng`);
  }
});

Deno.test("phím cũ quan trọng giữ nguyên nghĩa (I đề nổ, G còi, K kiểu lái, J pha, H khẩn cấp)", () => {
  assertEquals(bindingForCode("KeyI")?.action, "ignition");
  assertEquals(bindingForCode("KeyG")?.action, "horn");
  assertEquals(bindingForCode("KeyK")?.action, "toggleSteerMode");
  assertEquals(bindingForCode("KeyJ")?.action, "toggleHighBeam");
  assertEquals(bindingForCode("KeyH")?.action, "hazard");
  assert(/keys\['KeyG'\]/.test(MAIN) && /horn/.test(MAIN));
  assert(/keys\['KeyI'\]/.test(MAIN) && /ignitionHeld/.test(MAIN));
});

Deno.test("ô giữ chỗ cho Phase sau là phím trống thật (main.js không dùng)", () => {
  const used = codesUsedByMain();
  const reserved = ["F2", "F4", "KeyX", "KeyY", "Tab", "Digit7", "Backspace", "F8"];
  for (const c of reserved) {
    assertEquals(bindingForCode(c)?.status, "reserved", c);
    assert(!used.has(c), `${c} đã bị main.js dùng`);
  }
});

Deno.test("chưa có tính năng nhận phím: featureKeyDown không làm gì, không chặn trình duyệt", () => {
  for (const c of ["F2", "F4", "Tab", "Backspace", "KeyW", "Space"]) {
    const e = ev(c);
    assertEquals(featureKeyDown(e), false);
    assertEquals(e.prevented, false);
    assertEquals(featureKeyUp(e), false);
  }
});

Deno.test("không được nhận lại phím của main.js; nhận phím giữ chỗ thì hoạt động đúng", () => {
  assertThrows(() => onKeyAction("horn", { down() {} }));
  assertThrows(() => onKeyAction("khongCo", { down() {} }));
  let downs = 0, ups = 0;
  const off = onKeyAction("infotainmentTab", { down: () => downs++, up: () => ups++ });
  try {
    assertThrows(() => onKeyAction("infotainmentTab", { down() {} }));
    const e1 = ev("F2");
    assertEquals(featureKeyDown(e1), true);
    assertEquals(e1.prevented, true);
    const e2 = ev("F2", { repeat: true });
    assertEquals(featureKeyDown(e2), true); // giữ phím: vẫn chặn trình duyệt nhưng không gọi lại down
    assertEquals(downs, 1);
    assertEquals(featureKeyUp(ev("F2")), true);
    assertEquals(ups, 1);
    // phím khác vẫn không bị đụng
    assertEquals(featureKeyDown(ev("KeyW")), false);
  } finally {
    off();
  }
  assertEquals(featureKeyDown(ev("F2")), false);
});

Deno.test("F4 + Alt vẫn để trình duyệt đóng cửa sổ; Tab/Backspace trong ô nhập không bị chặn", () => {
  const offs = [
    onKeyAction("seatMirrorAdjust", { down() {} }),
    onKeyAction("garage", { down() {} }),
    onKeyAction("rewind", { down() {} }),
  ];
  try {
    const alt = ev("F4", { altKey: true });
    assertEquals(featureKeyDown(alt), false);
    assertEquals(alt.prevented, false);
    const f4 = ev("F4");
    assertEquals(featureKeyDown(f4), true);
    assert(f4.prevented);
    featureKeyUp(ev("F4"));
    const input = { tagName: "INPUT" };
    const tab = ev("Tab", { target: input });
    assertEquals(featureKeyDown(tab), false);
    assertEquals(tab.prevented, false);
    const bs = ev("Backspace", { target: { tagName: "DIV", isContentEditable: true } });
    assertEquals(featureKeyDown(bs), false);
    const tab2 = ev("Tab", { target: { tagName: "CANVAS" } });
    assertEquals(featureKeyDown(tab2), true);
    assert(tab2.prevented);
    featureKeyUp(ev("Tab"));
  } finally {
    offs.forEach((f) => f());
  }
});

Deno.test("bảng tay cầm khớp các nút gamepad.js đang dùng", () => {
  const num = (re: RegExp) => {
    const m = GAMEPAD.match(re);
    assert(m, `không tìm thấy ${re}`);
    return [Number(m[1]), Number(m[2])];
  };
  // [kiểu 2, kiểu 1]
  assertEquals(num(/const UP = this\.layout === 2 \? (\d+) : (\d+);/), [1, 5]);
  assertEquals(num(/const DOWN = this\.layout === 2 \? (\d+) : (\d+);/), [2, 4]);
  assertEquals(num(/const LIGHT = this\.layout === 2 \? (\d+) : (\d+);/), [15, 1]);
  assertEquals(num(/const TRANS = this\.layout === 2 \? (\d+) : (\d+);/), [14, 2]);
  assertEquals(num(/const IND_L = this\.layout === 2 \? (\d+) : (\d+);/), [4, 14]);
  assertEquals(num(/const IND_R = this\.layout === 2 \? (\d+) : (\d+);/), [5, 15]);
  assert(/out\.horn = isDown\(10\)/.test(GAMEPAD));
  assert(/out\.ignitionHeld = isDown\(12\)/.test(GAMEPAD));
  assert(/isDown\(13\) && !this\.prevBtns\[13\]\) this\.actions\.parkingBrakePress/.test(GAMEPAD));
  assert(/9: \{ tap: \(\) => this\.actions\.toggleHazard/.test(GAMEPAD));
  assert(!/isDown\(11\)/.test(GAMEPAD), "R3 (nút 11) giờ đã được dùng — cập nhật GAMEPAD_BUTTONS");
  const byIdx = (i: number) => GAMEPAD_BUTTONS.find((b: { index: number }) => b.index === i);
  assert(byIdx(5)?.layout1.includes("Lên số") && byIdx(1)?.layout2.includes("Lên số"));
  assert(byIdx(4)?.layout1.includes("Về số") && byIdx(2)?.layout2.includes("Về số"));
  assert(byIdx(10)?.layout1.includes("Còi"));
  assert(byIdx(11)?.layout1.includes("trống"));
  assertEquals(GAMEPAD_BUTTONS.length, 16);
});

Deno.test("bindingForAction trả đúng dòng", () => {
  assertEquals(bindingForAction("replay")?.codes, ["F8"]);
  assertEquals(bindingForAction("khongCo"), null);
});
