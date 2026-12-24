import { describe, expect, it } from "vitest";
import {
  type AdminClaim,
  approvableReasons,
  approveBody,
  claimItemText,
  claimQuery,
  claimTabHref,
  emptyClaimFilter,
  exchangeShipmentError,
  filterClaims,
  paginateClaims,
  parseClaimQuery,
  rejectReasonError,
  serverTime,
} from "./claims";

const sampleClaims: AdminClaim[] = [
  {
    id: 1,
    orderId: 101,
    type: "RETURN",
    status: "REQUESTED",
    reasonType: "CHANGE_OF_MIND",
    reasonDetail: "사이즈가 작습니다",
    items: [{ orderItemId: 11, productName: "린넨 셔츠", quantity: 1 }],
    itemAmount: null,
    discountShare: null,
    shippingRefund: null,
    returnShippingFee: null,
    refundAmount: null,
    rejectReason: null,
    createdAt: "2026-12-24T01:00:00",
    decidedAt: null,
  },
  {
    id: 2,
    orderId: 102,
    type: "EXCHANGE",
    status: "APPROVED",
    reasonType: "DEFECTIVE",
    reasonDetail: null,
    items: [{ orderItemId: 12, productName: "티셔츠", quantity: 1, exchangeOptionLabel: "블랙 / L" }],
    itemAmount: null,
    discountShare: null,
    shippingRefund: null,
    returnShippingFee: null,
    refundAmount: null,
    rejectReason: null,
    createdAt: "2026-12-24T02:00:00",
    decidedAt: "2026-12-24T03:00:00",
  },
];

describe("approveBody", () => {
  it("고객 사유 그대로면 사유를 싣지 않는다", () => {
    expect(approveBody("CHANGE_OF_MIND", "CHANGE_OF_MIND")).toBe("{}");
  });
  it("바꾸면 바꾼 사유를 싣는다 — 하자로 바꾸면 반품 배송비를 빼지 않는다", () => {
    expect(approveBody("CHANGE_OF_MIND", "DEFECTIVE")).toBe('{"reasonType":"DEFECTIVE"}');
  });
});

describe("rejectReasonError", () => {
  it("비우면 거부", () => {
    expect(rejectReasonError("  ")).toBe("반려 사유를 입력하세요. 고객 화면에 그대로 보입니다.");
  });
  it("300자 초과면 거부", () => {
    expect(rejectReasonError("가".repeat(301))).toBe("반려 사유는 300자 이내로 입력하세요.");
  });
  it("정상", () => {
    expect(rejectReasonError("사용 흔적이 있습니다")).toBeNull();
  });
});

describe("serverTime", () => {
  it("오프셋 없는 시각은 UTC", () => {
    expect(serverTime("2026-10-14T03:00:00").toISOString()).toBe("2026-10-14T03:00:00.000Z");
  });
});

describe("교환 (gateway#320)", () => {
  it("교환은 판매자 사유로만 승인한다", () => {
    expect(approvableReasons("EXCHANGE")).toEqual(["DEFECTIVE", "WRONG_ITEM"]);
    expect(approvableReasons("RETURN")).toContain("CHANGE_OF_MIND");
  });
  it("교환 옵션을 함께 보여 준다", () => {
    expect(claimItemText({ orderItemId: 1, productName: "티셔츠", quantity: 1, exchangeOptionLabel: "블랙 / L" })).toBe("티셔츠 × 1 → 블랙 / L");
    expect(claimItemText({ orderItemId: 1, productName: "티셔츠", quantity: 2 })).toBe("티셔츠 × 2");
  });
  it("교환 운송장은 둘 다 필수", () => {
    expect(exchangeShipmentError("CJ대한통운", " ")).toBe("택배사와 운송장 번호를 입력하세요.");
    expect(exchangeShipmentError("CJ대한통운", "123")).toBeNull();
  });
});

describe("claimQuery / parseClaimQuery / filterClaims / paginateClaims", () => {
  it("기본 탭과 첫 페이지는 쿼리에서 생략한다", () => {
    expect(claimQuery(emptyClaimFilter)).toBe("");
    expect(claimQuery({ status: "APPROVED", q: " 티셔츠 ", page: 2 })).toBe("status=APPROVED&q=%ED%8B%B0%EC%85%94%EC%B8%A0&page=2");
  });
  it("잘못된 상태값과 음수 페이지를 기본값으로 복원한다", () => {
    expect(parseClaimQuery(new URLSearchParams("status=UNKNOWN&page=-3&q=101"))).toEqual({
      status: "REQUESTED",
      q: "101",
      page: 0,
    });
  });
  it("탭 링크는 검색어를 유지하고 첫 페이지로 이동한다", () => {
    expect(claimTabHref({ status: "REQUESTED", q: "린넨", page: 3 }, "COMPLETED")).toBe(
      "/admin/orders/claims?status=COMPLETED&q=%EB%A6%B0%EB%84%A8",
    );
  });
  it("주문번호·상품명·옵션·사유 기준으로 검색한다", () => {
    expect(filterClaims(sampleClaims, "#101").map((c) => c.id)).toEqual([1]);
    expect(filterClaims(sampleClaims, "블랙 / L").map((c) => c.id)).toEqual([2]);
    expect(filterClaims(sampleClaims, "사이즈").map((c) => c.id)).toEqual([1]);
    expect(filterClaims(sampleClaims, "없는검색어")).toEqual([]);
  });
  it("범위 밖 페이지는 마지막 유효 페이지로 보정한다", () => {
    const paged = paginateClaims(sampleClaims, 5, 1);
    expect(paged.page).toBe(1);
    expect(paged.totalPages).toBe(2);
    expect(paged.content.map((c) => c.id)).toEqual([2]);
  });
});
