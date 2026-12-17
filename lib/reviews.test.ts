import { describe, expect, it } from "vitest";
import {
  HIDDEN_REASON_MAX,
  buildAdminReviewsQuery,
  formatRatingStars,
  isValidReviewId,
  parseBoundedInt,
  parseReportedOnly,
  parseReviewStatusFilter,
  parseVisibilityPayload,
} from "./reviews";

describe("parseReviewStatusFilter", () => {
  it("빈 값·null·ALL 은 전체 조회(null)로 본다", () => {
    expect(parseReviewStatusFilter(null)).toBeNull();
    expect(parseReviewStatusFilter("")).toBeNull();
    expect(parseReviewStatusFilter("ALL")).toBeNull();
  });

  it("VISIBLE·HIDDEN 은 그대로 통과한다", () => {
    expect(parseReviewStatusFilter("VISIBLE")).toBe("VISIBLE");
    expect(parseReviewStatusFilter("HIDDEN")).toBe("HIDDEN");
  });

  it("알 수 없는 상태값은 invalid 를 반환한다", () => {
    expect(parseReviewStatusFilter("DELETED")).toBe("invalid");
    expect(parseReviewStatusFilter("visible")).toBe("invalid");
  });
});

describe("parseReportedOnly", () => {
  it("빈 값·null 은 null, true/false 는 boolean 으로 파싱한다", () => {
    expect(parseReportedOnly(null)).toBeNull();
    expect(parseReportedOnly("")).toBeNull();
    expect(parseReportedOnly("true")).toBe(true);
    expect(parseReportedOnly("false")).toBe(false);
  });

  it("그 외 문자열은 invalid 를 반환한다", () => {
    expect(parseReportedOnly("1")).toBe("invalid");
    expect(parseReportedOnly("yes")).toBe("invalid");
  });
});

describe("parseBoundedInt", () => {
  it("빈 값이면 기본값을, 범위 내 정수는 숫자로 반환한다", () => {
    expect(parseBoundedInt(null, 0, 0)).toBe(0);
    expect(parseBoundedInt("", 20, 1, 100)).toBe(20);
    expect(parseBoundedInt("3", 0, 0)).toBe(3);
    expect(parseBoundedInt("100", 20, 1, 100)).toBe(100);
  });

  it("음수·소수·비숫자·범위 초과는 invalid 를 반환한다", () => {
    expect(parseBoundedInt("-1", 0, 0)).toBe("invalid");
    expect(parseBoundedInt("1.5", 0, 0)).toBe("invalid");
    expect(parseBoundedInt("abc", 0, 0)).toBe("invalid");
    expect(parseBoundedInt("0", 20, 1, 100)).toBe("invalid");
    expect(parseBoundedInt("101", 20, 1, 100)).toBe("invalid");
  });
});

describe("isValidReviewId", () => {
  it("양의 정수만 허용한다", () => {
    expect(isValidReviewId("1")).toBe(true);
    expect(isValidReviewId("123456")).toBe(true);
    expect(isValidReviewId("0")).toBe(false);
    expect(isValidReviewId("-5")).toBe(false);
    expect(isValidReviewId("12/../../admin")).toBe(false);
  });
});

describe("parseVisibilityPayload", () => {
  it("HIDDEN 과 선택 사유를 트림하여 허용한다", () => {
    expect(parseVisibilityPayload({ status: "HIDDEN", reason: "  욕설 포함  " })).toEqual({
      ok: true,
      status: "HIDDEN",
      reason: "욕설 포함",
    });
  });

  it("사유가 비어 있거나 공백만 있으면 생략한다", () => {
    expect(parseVisibilityPayload({ status: "VISIBLE" })).toEqual({
      ok: true,
      status: "VISIBLE",
    });
    expect(parseVisibilityPayload({ status: "HIDDEN", reason: "   " })).toEqual({
      ok: true,
      status: "HIDDEN",
    });
  });

  it("허용되지 않은 상태·타입·길이 초과를 거부한다", () => {
    expect(parseVisibilityPayload(null).ok).toBe(false);
    expect(parseVisibilityPayload({ status: "DELETED" }).ok).toBe(false);
    expect(parseVisibilityPayload({ status: "HIDDEN", reason: 123 }).ok).toBe(false);
    expect(
      parseVisibilityPayload({ status: "HIDDEN", reason: "a".repeat(HIDDEN_REASON_MAX + 1) }).ok,
    ).toBe(false);
  });
});

describe("buildAdminReviewsQuery", () => {
  it("ALL 상태와 reportedOnly=false 는 생략하고 page/size 는 포함한다", () => {
    expect(buildAdminReviewsQuery({ status: "ALL", reportedOnly: false, page: 0, size: 20 })).toBe(
      "page=0&size=20",
    );
  });

  it("상태와 reportedOnly=true 를 쿼리스트링에 포함한다", () => {
    expect(buildAdminReviewsQuery({ status: "HIDDEN", reportedOnly: true, page: 2, size: 10 })).toBe(
      "status=HIDDEN&reportedOnly=true&page=2&size=10",
    );
  });
});

describe("formatRatingStars", () => {
  it("평점 0~5 범위에 맞춰 별 문자열을 반환한다", () => {
    expect(formatRatingStars(5)).toBe("★★★★★");
    expect(formatRatingStars(3)).toBe("★★★☆☆");
    expect(formatRatingStars(0)).toBe("☆☆☆☆☆");
    expect(formatRatingStars(7)).toBe("★★★★★");
  });
});
