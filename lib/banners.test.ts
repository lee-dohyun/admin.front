import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  BANNER_COLORS,
  EMPTY_BANNER_FORM,
  bannerState,
  formatPeriod,
  fromKstInput,
  isValidBannerId,
  toBannerBody,
  toKstInput,
  validateBannerForm,
} from "./banners";

describe("배경색 선택지", () => {
  it("전부 설치된 @posselect/ui tokens.css 에 정의된 토큰이다", () => {
    const css = readFileSync("node_modules/@posselect/ui/src/styles/tokens.css", "utf8");
    for (const { value } of BANNER_COLORS) {
      const token = /^var\((--[a-z0-9-]+)\)$/.exec(value)?.[1];
      expect(token, value).toBeDefined();
      expect(css, value).toMatch(new RegExp(`^\\s*${token}:\\s*#[0-9a-f]{6};`, "m"));
    }
  });
});

describe("노출 기간 변환", () => {
  it("입력은 한국 시간으로 읽고 다시 같은 값으로 보여 준다", () => {
    expect(fromKstInput("2027-01-01T09:00")).toBe("2027-01-01T00:00:00.000Z");
    expect(toKstInput("2027-01-01T00:00:00Z")).toBe("2027-01-01T09:00");
    expect(fromKstInput("")).toBeNull();
    expect(toKstInput(null)).toBe("");
  });

  it("한쪽만 정한 기간도 읽을 수 있게 표시한다", () => {
    expect(formatPeriod({ startsAt: null, endsAt: null })).toBe("제한 없음");
    expect(formatPeriod({ startsAt: "2027-01-01T00:00:00Z", endsAt: null })).toBe("2027-01-01 09:00 ~");
    expect(formatPeriod({ startsAt: null, endsAt: "2027-01-01T00:00:00Z" })).toBe("~ 2027-01-01 09:00");
  });
});

describe("bannerState", () => {
  const now = new Date("2027-01-01T00:00:00Z");
  const before = "2026-12-31T00:00:00Z";
  const after = "2027-01-02T00:00:00Z";
  it("사용 여부와 기간으로 노출 상태를 정한다", () => {
    expect(bannerState({ active: false, startsAt: null, endsAt: null }, now).label).toBe("사용 안 함");
    expect(bannerState({ active: true, startsAt: null, endsAt: null }, now).label).toBe("노출 중");
    expect(bannerState({ active: true, startsAt: before, endsAt: after }, now).label).toBe("노출 중");
    expect(bannerState({ active: true, startsAt: after, endsAt: null }, now).label).toBe("예정");
    expect(bannerState({ active: true, startsAt: null, endsAt: now.toISOString() }, now).label).toBe("종료");
  });
});

describe("validateBannerForm / toBannerBody", () => {
  const form = { ...EMPTY_BANNER_FORM, title: " 겨울 " };
  it("정상 입력은 통과하고 빈 선택 항목은 null 로 보낸다", () => {
    expect(validateBannerForm(form)).toBeNull();
    expect(toBannerBody(form)).toMatchObject({ title: "겨울", subtitle: null, imageUrl: null, sortOrder: 0, startsAt: null });
  });
  it("잘못된 입력은 사유를 돌려준다", () => {
    expect(validateBannerForm({ ...form, title: " " })).toContain("제목");
    expect(validateBannerForm({ ...form, link: "" })).toContain("연결 주소");
    expect(validateBannerForm({ ...form, bgColor: "var(--color-primary)" })).toContain("배경색");
    expect(validateBannerForm({ ...form, sortOrder: "1.5" })).toContain("정렬 순서");
    expect(validateBannerForm({ ...form, startsAt: "2027-01-02T00:00", endsAt: "2027-01-01T00:00" })).toContain("노출 종료");
  });
});

it("배너 id 는 양의 정수만 받는다", () => {
  expect(isValidBannerId("9001")).toBe(true);
  for (const bad of ["0", "-1", "abc", "1/../2", ""]) expect(isValidBannerId(bad)).toBe(false);
});
