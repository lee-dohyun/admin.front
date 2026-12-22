import { describe, expect, it } from "vitest";
import { EMPTY_AUDIT_FILTER, auditActionLabel, auditFilterError, auditQuery, auditRoles, auditTime, isDate } from "./audit-logs";

describe("감사 기록 조회 조건(gateway#416)", () => {
  it("빈 조건은 빼고 앞뒤 공백을 지운다", () => {
    expect(auditQuery("order", EMPTY_AUDIT_FILTER, 0, 20)).toBe("service=order&page=0&size=20");
    expect(auditQuery("auth", { ...EMPTY_AUDIT_FILTER, from: "2026-12-01", actor: " a b " }, 2, 20)).toBe(
      "service=auth&page=2&size=20&from=2026-12-01&actor=a+b",
    );
  });

  it("거꾸로 된 기간만 막는다", () => {
    expect(auditFilterError({ ...EMPTY_AUDIT_FILTER, from: "2026-12-02", to: "2026-12-01" })).not.toBeNull();
    expect(auditFilterError({ ...EMPTY_AUDIT_FILTER, from: "2026-12-01", to: "2026-12-01" })).toBeNull();
    expect(auditFilterError({ ...EMPTY_AUDIT_FILTER, from: "2026-12-02" })).toBeNull();
  });

  it("없는 날짜를 거부한다", () => {
    expect(isDate("2026-12-22")).toBe(true);
    for (const raw of ["2026-02-30", "2026-13-01", "20261222", "x"]) expect(isDate(raw)).toBe(false);
  });

  it("모르는 행위는 코드 그대로, 시각은 한국 시간으로 보여 준다", () => {
    expect(auditActionLabel("order", "ORDER_REFUND")).toBe("전체 환불");
    expect(auditActionLabel("auth", "FAQ_DELETE")).toBe("FAQ 삭제");
    expect(auditActionLabel("order", "NEW_ACTION")).toBe("NEW_ACTION");
    expect(auditRoles("ORDER_MANAGER,default-roles-staff,offline_access,uma_authorization")).toBe("ORDER_MANAGER");
    expect(auditRoles("PARTNER(sellerId=7)")).toBe("PARTNER(sellerId=7)");
    expect(auditRoles(null)).toBe("");
    expect(auditTime("2026-12-21T15:30:00Z")).toContain("2026. 12. 22.");
  });
});
