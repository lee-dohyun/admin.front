import { describe, expect, it } from "vitest";
import {
  ANSWER_CONTENT_MAX,
  DEFAULT_PAGE_SIZE,
  buildAdminInquiriesQuery,
  getInquiryCategoryLabel,
  isValidInquiryId,
  parseAnswerPayload,
  parseBoundedInt,
  parseInquiryStatusFilter,
} from "./inquiries";

describe("parseInquiryStatusFilter", () => {
  it("빈 값·null·ALL 은 null(전체 조회)을 반환한다", () => {
    expect(parseInquiryStatusFilter(null)).toBeNull();
    expect(parseInquiryStatusFilter("")).toBeNull();
    expect(parseInquiryStatusFilter("ALL")).toBeNull();
  });

  it("허용된 상태값(OPEN, ANSWERED)만 그대로 반환한다", () => {
    expect(parseInquiryStatusFilter("OPEN")).toBe("OPEN");
    expect(parseInquiryStatusFilter("ANSWERED")).toBe("ANSWERED");
  });

  it("허용 목록 밖의 문자열은 invalid 를 반환한다", () => {
    expect(parseInquiryStatusFilter("CLOSED")).toBe("invalid");
    expect(parseInquiryStatusFilter("open")).toBe("invalid");
  });
});

describe("parseBoundedInt", () => {
  it("비어 있으면 fallback 을 반환한다", () => {
    expect(parseBoundedInt(null, 0, 0)).toBe(0);
    expect(parseBoundedInt("", DEFAULT_PAGE_SIZE, 1, 100)).toBe(DEFAULT_PAGE_SIZE);
  });

  it("범위 내 정수는 파싱하고 범위 밖·비정수는 invalid 를 반환한다", () => {
    expect(parseBoundedInt("2", 0, 0)).toBe(2);
    expect(parseBoundedInt("100", 20, 1, 100)).toBe(100);
    expect(parseBoundedInt("-1", 0, 0)).toBe("invalid");
    expect(parseBoundedInt("0", 20, 1, 100)).toBe("invalid");
    expect(parseBoundedInt("101", 20, 1, 100)).toBe("invalid");
    expect(parseBoundedInt("abc", 0, 0)).toBe("invalid");
  });
});

describe("isValidInquiryId", () => {
  it("양의 정수 문자열만 허용한다", () => {
    expect(isValidInquiryId("1")).toBe(true);
    expect(isValidInquiryId("987654321")).toBe(true);
    expect(isValidInquiryId("0")).toBe(false);
    expect(isValidInquiryId("-5")).toBe(false);
    expect(isValidInquiryId("abc")).toBe(false);
  });
});

describe("parseAnswerPayload", () => {
  it("앞뒤 공백을 제거한 유효한 답변을 허용한다", () => {
    expect(parseAnswerPayload({ answerContent: "  확인 후 안내드립니다.  " })).toEqual({
      ok: true,
      answerContent: "확인 후 안내드립니다.",
    });
  });

  it("빈 문자열·공백·비객체·길이 초과는 거부한다", () => {
    expect(parseAnswerPayload(null).ok).toBe(false);
    expect(parseAnswerPayload({}).ok).toBe(false);
    expect(parseAnswerPayload({ answerContent: "   " }).ok).toBe(false);
    expect(parseAnswerPayload({ answerContent: 123 }).ok).toBe(false);
    expect(parseAnswerPayload({ answerContent: "a".repeat(ANSWER_CONTENT_MAX + 1) }).ok).toBe(
      false,
    );
  });
});

describe("buildAdminInquiriesQuery", () => {
  it("ALL 이나 미지정 status 는 생략하고 기본 page/size 를 채운다", () => {
    expect(buildAdminInquiriesQuery({})).toBe("page=0&size=20");
    expect(buildAdminInquiriesQuery({ status: "ALL", page: 1, size: 10 })).toBe("page=1&size=10");
  });

  it("OPEN/ANSWERED 필터를 쿼리에 포함한다", () => {
    expect(buildAdminInquiriesQuery({ status: "OPEN", page: 2, size: 15 })).toBe(
      "status=OPEN&page=2&size=15",
    );
  });
});

describe("getInquiryCategoryLabel", () => {
  it("알려진 유형은 한국어 라벨로, 알 수 없는 유형은 원문으로 반환한다", () => {
    expect(getInquiryCategoryLabel("ORDER")).toBe("주문");
    expect(getInquiryCategoryLabel("DELIVERY")).toBe("배송");
    expect(getInquiryCategoryLabel("PRODUCT")).toBe("상품");
    expect(getInquiryCategoryLabel("PAYMENT")).toBe("결제");
    expect(getInquiryCategoryLabel("ACCOUNT")).toBe("계정");
    expect(getInquiryCategoryLabel("OTHER")).toBe("기타");
    expect(getInquiryCategoryLabel("UNKNOWN")).toBe("UNKNOWN");
  });
});
