import { describe, expect, it } from "vitest";
import { validateStaffSignup } from "./staff-signup-form";

const valid = { name: "김직원", password: "long-password-1", passwordConfirm: "long-password-1", privacyConsent: true };

describe("validateStaffSignup", () => {
  it("모두 채우면 통과한다", () => {
    expect(validateStaffSignup(valid, "a@example.com")).toEqual({});
  });

  it.each([
    [{ name: " " }, "name"],
    [{ password: "short1" }, "password"],
    [{ password: "STAFF@example.com" }, "password"],
    [{ passwordConfirm: "different" }, "passwordConfirm"],
    [{ privacyConsent: false }, "privacyConsent"],
  ])("%o 이면 %s 칸에 오류를 보인다", (change, field) => {
    expect(Object.keys(validateStaffSignup({ ...valid, ...change }, "staff@example.com"))).toEqual([field]);
  });
});
