import { describe, expect, it, vi } from "vitest";
import {
  type OrderDetail,
  canMarkDelivered,
  canRefund,
  canRegisterShipment,
  emptyFilter,
  extractApiError,
  filterError,
  orderQuery,
  orderRangeText,
  orderTabHref,
  orderTimeline,
  parseOrderQuery,
  refundReasonError,
  remainingRefund,
  shipmentError,
  submitBulkShipments,
  toOrderPage,
  validateBulkShipments,
} from "./orders";

describe("orderQuery / parseOrderQuery", () => {
  it("빈 조건은 싣지 않는다", () => {
    expect(orderQuery(emptyFilter)).toBe("");
  });
  it("검색어는 앞뒤 공백을 빼고, 첫 페이지는 싣지 않는다", () => {
    expect(orderQuery({ status: "PAID", from: "2026-10-01", to: "2026-10-24", q: " 김철수 ", page: 0 })).toBe(
      "status=PAID&from=2026-10-01&to=2026-10-24&q=%EA%B9%80%EC%B2%A0%EC%88%98",
    );
    expect(orderQuery({ ...emptyFilter, page: 2 })).toBe("page=2");
  });
  it("주소창 → 필터 왕복", () => {
    const f = { status: "SHIPPED", from: "2026-10-01", to: "", q: "010-1234", page: 3 };
    expect(parseOrderQuery(new URLSearchParams(orderQuery(f)))).toEqual(f);
  });
  it("모르는 상태값·음수·소수 페이지는 버린다", () => {
    expect(parseOrderQuery(new URLSearchParams("status=HACKED&page=-1"))).toEqual(emptyFilter);
    expect(parseOrderQuery(new URLSearchParams("page=1.5")).page).toBe(0);
  });
  it("탭 링크는 검색어·기간을 유지하고 첫 페이지로 되돌린다", () => {
    const f = { status: "PAID", from: "2026-10-01", to: "2026-10-31", q: "김하나", page: 2 };
    expect(orderTabHref(f, "SHIPPED")).toBe(
      "/admin/orders?status=SHIPPED&from=2026-10-01&to=2026-10-31&q=%EA%B9%80%ED%95%98%EB%82%98",
    );
    expect(orderTabHref(emptyFilter, "")).toBe("/admin/orders");
  });
});

describe("filterError", () => {
  it("시작일이 종료일보다 늦으면 거부", () => {
    expect(filterError({ ...emptyFilter, from: "2026-10-24", to: "2026-10-01" })).toBe("시작일이 종료일보다 늦습니다.");
  });
  it("같은 날·한쪽만은 통과", () => {
    expect(filterError({ ...emptyFilter, from: "2026-10-24", to: "2026-10-24" })).toBeNull();
    expect(filterError({ ...emptyFilter, from: "2026-10-24" })).toBeNull();
  });
});

describe("toOrderPage", () => {
  it("배열(이전 응답)도 한 페이지로 받는다", () => {
    expect(toOrderPage([])).toEqual({ content: [], page: 0, size: 0, totalElements: 0, totalPages: 1 });
  });
  it("페이지 객체는 그대로", () => {
    const page = { content: [], page: 1, size: 20, totalElements: 25, totalPages: 2 };
    expect(toOrderPage(page)).toBe(page);
  });
});

describe("상태별 액션 가능 여부", () => {
  it("운송장 등록은 결제 완료이고 기존 운송장이 없을 때만 가능하다", () => {
    expect(canRegisterShipment("PAID", null)).toBe(true);
    expect(canRegisterShipment("PAID", { carrier: "CJ", trackingNumber: "1", status: "SHIPPED", shippedAt: null, deliveredAt: null })).toBe(false);
    expect(canRegisterShipment("PREPARING", null)).toBe(false);
    expect(canRegisterShipment("SHIPPED", null)).toBe(false);
  });
  it("배송완료 처리는 배송중 상태에서만 가능하다", () => {
    expect(canMarkDelivered("SHIPPED", null)).toBe(true);
    expect(canMarkDelivered("PAID", null)).toBe(false);
    expect(canMarkDelivered("SHIPPED", { carrier: "CJ", trackingNumber: "1", status: "DELIVERED", shippedAt: null, deliveredAt: null })).toBe(false);
  });
  it("환불·취소된 주문은 운송장이 배송중으로 남아 있어도 배송완료 처리를 막는다 (order.api#92)", () => {
    const shipped = { carrier: "CJ", trackingNumber: "1", status: "SHIPPED", shippedAt: null, deliveredAt: null };
    expect(canMarkDelivered("SHIPPED", shipped)).toBe(true);
    expect(["REFUNDED", "CANCELLED"].map((s) => canMarkDelivered(s, shipped))).toEqual([false, false]);
  });
  it("결제 전·취소·환불 완료는 환불을 막는다 — order.api refundOrder 와 같은 규칙", () => {
    expect(["CREATED", "CANCELLED", "REFUNDED"].map(canRefund)).toEqual([false, false, false]);
    expect(["PAID", "SHIPPED", "DELIVERED"].map(canRefund)).toEqual([true, true, true]);
  });
});

describe("운송장 검증·일괄 등록", () => {
  it("택배사와 운송장번호는 필수이며 50자 이내여야 한다", () => {
    expect(shipmentError(" ", "123")).toBe("택배사와 운송장번호를 입력하세요.");
    expect(shipmentError("CJ대한통운", " ")).toBe("택배사와 운송장번호를 입력하세요.");
    expect(shipmentError("가".repeat(51), "123")).toBe("택배사와 운송장번호는 50자 이내로 입력하세요.");
    expect(shipmentError("CJ대한통운", "1234567890")).toBeNull();
  });

  it("일괄 검증은 주문별 누락 오류를 분리해 돌려준다", () => {
    const errors = validateBulkShipments(
      [
        { orderId: 1, ordererName: "김하나" },
        { orderId: 2, ordererName: "이두리" },
      ],
      {
        1: { carrier: "CJ대한통운", trackingNumber: "111" },
        2: { carrier: "한진택배", trackingNumber: "" },
      },
    );
    expect(errors).toEqual({ 2: "택배사와 운송장번호를 입력하세요." });
  });

  it("extractApiError 는 JSON message·error·평문·빈 본문을 처리한다", async () => {
    expect(await extractApiError(new Response('{"message":"이미 출고됨"}', { status: 409 }), "기본")).toBe("이미 출고됨");
    expect(await extractApiError(new Response('{"error":"Conflict"}', { status: 409 }), "기본")).toBe("Conflict");
    expect(await extractApiError(new Response("평문 오류", { status: 400 }), "기본")).toBe("평문 오류");
    expect(await extractApiError(new Response("", { status: 500 }), "기본")).toBe("기본");
  });

  it("submitBulkShipments 는 주문별 운송장을 각각 호출하고 부분 실패를 분리한다", async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response("{}", { status: 200 }))
      .mockResolvedValueOnce(new Response('{"message":"이미 배송이 등록된 주문입니다."}', { status: 409 }));

    const result = await submitBulkShipments(
      [
        { orderId: 101, ordererName: "김하나" },
        { orderId: 102, ordererName: "이두리" },
      ],
      {
        101: { carrier: " CJ대한통운 ", trackingNumber: " 1111 " },
        102: { carrier: " 한진택배 ", trackingNumber: " 2222 " },
      },
      fetchMock,
    );

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock).toHaveBeenNthCalledWith(1, "/api/admin/orders/101/shipment", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ carrier: "CJ대한통운", trackingNumber: "1111" }),
    });
    expect(fetchMock).toHaveBeenNthCalledWith(2, "/api/admin/orders/102/shipment", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ carrier: "한진택배", trackingNumber: "2222" }),
    });
    expect(result).toEqual({
      succeededIds: [101],
      failed: [{ orderId: 102, error: "이미 배송이 등록된 주문입니다." }],
    });
  });
});

describe("refundReasonError", () => {
  it("비우면 거부", () => {
    expect(refundReasonError(" ")).toBe("환불 사유를 입력하세요. 고객에게 보내는 환불 안내 메일에 들어갑니다.");
  });
  it("300자 초과면 거부", () => {
    expect(refundReasonError("가".repeat(301))).toBe("환불 사유는 300자 이내로 입력하세요.");
  });
  it("정상", () => {
    expect(refundReasonError("품절로 전체 환불")).toBeNull();
  });
});

describe("orderRangeText", () => {
  it("전체 건수와 현재 범위를 표기한다", () => {
    expect(orderRangeText({ page: 0, size: 20, totalElements: 0, content: [] })).toBe("0건");
    expect(
      orderRangeText({
        page: 1,
        size: 20,
        totalElements: 25,
        content: Array.from({ length: 5 }, (_, i) => ({
          id: i,
          customerEmail: null,
          ordererName: "a",
          ordererPhone: "010",
          status: "PAID",
          totalPrice: 1000,
          itemCount: 1,
          createdAt: "2026-12-24T00:00:00",
        })),
      }),
    ).toBe("25건 중 21–25");
  });
});

const baseOrder: OrderDetail = {
  id: 7,
  ordererName: "김철수",
  ordererPhone: "010-1234-5678",
  recipientName: null,
  recipientPhone: null,
  zipCode: null,
  address1: null,
  address2: null,
  shippingAddress: "서울",
  status: "PAID",
  totalPrice: 49000,
  subtotalPrice: 50000,
  discountAmount: 1000,
  shippingFee: 0,
  shipment: null,
  gradeCode: null,
  items: [],
  createdAt: "2026-10-24T01:00:00",
  paidAt: "2026-10-24T01:01:00",
  claims: [],
  refund: null,
};

describe("remainingRefund", () => {
  it("상품별로 이미 돌려준 금액을 뺀다", () => {
    const claim = { refundAmount: 19600 } as OrderDetail["claims"][number];
    expect(remainingRefund({ ...baseOrder, claims: [claim, { ...claim, refundAmount: null }] })).toBe(29400);
  });
  it("음수가 되지 않는다", () => {
    const claim = { refundAmount: 60000 } as OrderDetail["claims"][number];
    expect(remainingRefund({ ...baseOrder, claims: [claim] })).toBe(0);
  });
});

describe("orderTimeline", () => {
  it("시각순으로 모은다 — 서버 시각은 UTC", () => {
    const events = orderTimeline({
      ...baseOrder,
      status: "REFUNDED",
      shipment: {
        carrier: "CJ대한통운",
        trackingNumber: "123",
        status: "SHIPPED",
        shippedAt: "2026-10-24T03:00:00",
        deliveredAt: null,
      },
      refund: { amount: 49000, reason: "요청", status: "COMPLETED", refundedAt: "2026-10-24T02:00:00" },
    });
    expect(events.map((e) => e.label)).toEqual(["주문 접수", "결제 완료", "전체 환불 49,000원", "출고 · CJ대한통운 123"]);
    expect(events[0].at.toISOString()).toBe("2026-10-24T01:00:00.000Z");
  });
  it("신청 접수·결정을 함께 넣는다", () => {
    const claim = {
      id: 3,
      status: "REJECTED",
      createdAt: "2026-10-24T05:00:00",
      decidedAt: "2026-10-24T06:00:00",
    } as OrderDetail["claims"][number];
    expect(orderTimeline({ ...baseOrder, claims: [claim] }).map((e) => e.label)).toEqual([
      "주문 접수",
      "결제 완료",
      "신청 #3 접수",
      "신청 #3 반려",
    ]);
  });
});
