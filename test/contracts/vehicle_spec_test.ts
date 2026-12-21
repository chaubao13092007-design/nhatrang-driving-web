// [PHASE 0.5] VehicleSpec: Vios lấy thẳng VIOS_CONFIG, không gõ lại số
import { assert, assertEquals, assertStrictEquals, assertThrows } from "@std/assert";
import { VIOS_CONFIG } from "../../src/physics.js";
import {
  getVehicleSpec,
  listVehicleSpecs,
  registerVehicleSpec,
  specDrivesFront,
  specDrivesRear,
  specRedline,
  validateVehicleSpec,
  VIOS_SPEC,
} from "../../src/core/vehicle_spec.js";

Deno.test("Vios spec dùng CHÍNH đối tượng VIOS_CONFIG (không sao chép, không gõ lại số)", () => {
  assertStrictEquals(VIOS_SPEC.physics, VIOS_CONFIG);
  assertEquals(validateVehicleSpec(VIOS_SPEC), []);
  assertEquals(specRedline(VIOS_SPEC), VIOS_CONFIG.redlineRPM);
  assertEquals(VIOS_SPEC.drivetrain, "FWD");
  assert(specDrivesFront(VIOS_SPEC) && !specDrivesRear(VIOS_SPEC));
  assertStrictEquals(getVehicleSpec("vios_15emt"), VIOS_SPEC);
});

Deno.test("vehicle_spec.js không chứa số vật lý gõ tay", async () => {
  const src = await Deno.readTextFile(new URL("../../src/core/vehicle_spec.js", import.meta.url));
  for (const k of ["mass", "redlineRPM", "finalDrive", "brakeForce", "gears"]) {
    assert(!new RegExp(`\\b${k}\\s*:\\s*[\\d\\[]`).test(src), `vehicle_spec.js gõ lại ${k}`);
  }
});

Deno.test("spec sai bị bắt lỗi", () => {
  const bad = {
    ...VIOS_SPEC,
    id: "Sai Ten",
    drivetrain: "4WD",
    modelUrl: "./x.glb?v=1",
    physics: { ...VIOS_CONFIG, mass: -1, gears: [1, 2], stallRPM: 900, torqueCurve: [[3000, 100], [2000, 90]] },
  };
  const e = validateVehicleSpec(bad);
  for (const needle of ["id", "drivetrain", "modelUrl", "mass", "gears", "stallRPM", "torqueCurve"]) {
    assert(e.some((s: string) => s.includes(needle)), `không bắt được lỗi ${needle}: ${e.join(" | ")}`);
  }
  assertThrows(() => registerVehicleSpec(bad));
});

Deno.test("đăng ký xe mới hợp lệ (siêu xe RWD giả lập cho Phase 3)", () => {
  const before = listVehicleSpecs().length;
  const supercar = {
    id: "test_rwd_9000",
    name: "Xe thử RWD",
    kind: "supercar",
    drivetrain: "RWD",
    transmissions: ["Manual"],
    modelUrl: "./assets/models/test.glb",
    physics: { ...VIOS_CONFIG, redlineRPM: 9000, idleRPM: 1000, stallRPM: 600 },
  };
  registerVehicleSpec(supercar);
  assertEquals(listVehicleSpecs().length, before + 1);
  assertEquals(specRedline(supercar), 9000);
  assert(specDrivesRear(supercar) && !specDrivesFront(supercar));
  assertThrows(() => registerVehicleSpec(supercar));
  // VIOS_CONFIG không bị đụng
  assertEquals(VIOS_CONFIG.redlineRPM, 6300);
});
