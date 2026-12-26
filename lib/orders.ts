/**
 * 관리자 주문 관리 화면의 표시 규칙, 필터 직렬화, 운송장 검증·일괄 등록 유틸리티.
 *
 * 금액·상태·권한 판정은 `order.api` 가 확정한 값을 그대로 신뢰하고, 화면에서는
 * 일관된 한국어 라벨과 입력 검증·오류 안내만 담당한다.
 *
 * @author leedohyun
 * @since 2026-12-24
 * @see {@link https://github.com/lee-dohyun/admin.front/issues/123}
 * @see {@link https://github.com/lee-dohyun/gateway/issues/329}
 */
import { serverTime, type AdminClaim } from "./claims";

export type AdminOrder = {
  id: number;
  customerEmail: string | null;
  ordererName: string;
  ordererPhone: string;
  status: string;
  totalPrice: number;
  itemCount: number;
  createdAt: string;
};

export type AdminOrderPage = {
  content: AdminOrder[];
  page: number;
  size: number;
  totalElements: number;
  totalPages: number;
};

export type OrderFilter = {
  status: string;
  from: string;
  to: string;
  q: string;
  page: number;
};

export type Shipment = {
  carrier: string;
  trackingNumber: string;
  status: string;
  shippedAt: string | null;
  deliveredAt: string | null;
};

export type Refund = {
  amount: number;
  reason: string | null;
  status: string;
  refundedAt: string | null;
};

export type OrderDetail = {
  id: number;
  ordererName: string;
  ordererPhone: string;
  recipientName: string | null;
  recipientPhone: string | null;
  zipCode: string | null;
  address1: string | null;
  address2: string | null;
  shippingAddress: string;
  status: string;
  totalPrice: number;
  subtotalPrice: number;
  discountAmount: number;
  shippingFee: number;
  shipment: Shipment | null;
  gradeCode: string | null;
  items: { orderItemId: number | null; productName: string; price: number; quantity: number; claimedQuantity: number | null }[];
  createdAt: string;
  paidAt: string | null;
  claims: AdminClaim[];
  refund: Refund | null;
};

/** 운송장 등록 창에서 다루는 주문별 입력 항목. 여러 건일 때도 주문마다 택배사와 운송장번호를 따로 보관한다. */
export type ShipmentTarget = {
  orderId: number;
  ordererName: string;
};

export type ShipmentDraft = {
  carrier: string;
  trackingNumber: string;
};

export type BulkShipmentFailure = {
  orderId: number;
  error: string;
};

export type BulkShipmentResult = {
  succeededIds: number[];
  failed: BulkShipmentFailure[];
};

export const orderStatusLabel: Record<string, string> = {
  CREATED: "결제 대기",
  PAID: "결제 완료",
  PREPARING: "배송 준비",
  SHIPPED: "배송중",
  DELIVERED: "배송완료",
  CANCELLED: "주문취소",
  REFUNDED: "환불완료",
};

export const orderStatusVariant: Record<string, "warning" | "success" | "accent" | "neutral" | "danger"> = {
  CREATED: "warning",
  PAID: "success",
  PREPARING: "accent",
  SHIPPED: "accent",
  DELIVERED: "success",
  CANCELLED: "danger",
  REFUNDED: "danger",
};

/** 주문 목록 상태 탭. `order.api` 가 단일 `OrderStatus` 만 받으므로 상태 enum 과 1:1 로 대응한다. */
export const orderStatusTabs: { status: string; label: string }[] = [
  { status: "", label: "전체" },
  { status: "CREATED", label: orderStatusLabel.CREATED },
  { status: "PAID", label: orderStatusLabel.PAID },
  { status: "PREPARING", label: orderStatusLabel.PREPARING },
  { status: "SHIPPED", label: orderStatusLabel.SHIPPED },
  { status: "DELIVERED", label: orderStatusLabel.DELIVERED },
  { status: "CANCELLED", label: orderStatusLabel.CANCELLED },
  { status: "REFUNDED", label: orderStatusLabel.REFUNDED },
];

/**
 * 목록 응답을 페이지 객체로 정규화한다.
 *
 * `order.api` 가 페이지 객체로 전환되기 전(배열 응답)과 따로 배포될 때 목록이 비지 않게 유지한다.
 *
 * @author leedohyun
 * @since 2026-12-24
 * @see {@link https://github.com/lee-dohyun/gateway/issues/329}
 */
export function toOrderPage(data: AdminOrderPage | AdminOrder[]): AdminOrderPage {
  if (Array.isArray(data)) {
    return { content: data, page: 0, size: data.length, totalElements: data.length, totalPages: 1 };
  }
  return data;
}

export const emptyFilter: OrderFilter = { status: "", from: "", to: "", q: "", page: 0 };

/** 화면 필터를 `order.api` 및 주소창 쿼리 문자열로 직렬화한다. 빈 조건은 생략한다. */
export function orderQuery(f: OrderFilter): string {
  const params = new URLSearchParams();
  if (f.status) params.set("status", f.status);
  if (f.from) params.set("from", f.from);
  if (f.to) params.set("to", f.to);
  if (f.q.trim()) params.set("q", f.q.trim());
  if (f.page > 0) params.set("page", String(f.page));
  return params.toString();
}

/** 주소창 쿼리를 화면 필터로 복원한다. 모르는 상태값·음수·소수 페이지는 버린다. */
export function parseOrderQuery(search: URLSearchParams): OrderFilter {
  const status = search.get("status") ?? "";
  const page = Number(search.get("page") ?? "0");
  return {
    status: status in orderStatusLabel ? status : "",
    from: search.get("from") ?? "",
    to: search.get("to") ?? "",
    q: search.get("q") ?? "",
    page: Number.isInteger(page) && page > 0 ? page : 0,
  };
}

/** 주문 목록 상태 탭 링크 주소를 만든다. 탭을 바꿀 때는 첫 페이지(0)로 되돌리고 검색어·기간은 유지한다. */
export function orderTabHref(filter: OrderFilter, status: string): string {
  const query = orderQuery({ ...filter, status, page: 0 });
  return query ? `/admin/orders?${query}` : "/admin/orders";
}

/** 기간이 거꾸로면 `order.api` 가 빈 목록을 주므로 조회 전에 안내한다. */
export function filterError(f: OrderFilter): string | null {
  if (f.from && f.to && f.from > f.to) return "시작일이 종료일보다 늦습니다.";
  return null;
}

/** `order.api` `createShipment` 와 같은 규칙 — 결제 완료 상태이고 운송장이 없는 주문만 등록할 수 있다. */
export function canRegisterShipment(status: string, shipment?: Shipment | null): boolean {
  return status === "PAID" && !shipment;
}

/**
 * `order.api` `markDelivered` 와 같은 규칙 — 주문과 운송장이 모두 배송중일 때만 배송완료로 바꿀 수 있다.
 * 배송 중 환불한 주문은 운송장이 SHIPPED 로 남으므로 운송장만 보면 안 된다(order.api#92).
 */
export function canMarkDelivered(status: string, shipment?: Shipment | null): boolean {
  return status === "SHIPPED" && (!shipment || shipment.status === "SHIPPED");
}

/** `order.api` `refundOrder` 와 같은 규칙 — 결제 이후이고 아직 취소·환불되지 않은 주문만 환불할 수 있다. */
export function canRefund(status: string): boolean {
  return status !== "CREATED" && status !== "CANCELLED" && status !== "REFUNDED";
}

/** 단건 운송장 입력값을 검사한다. */
export function shipmentError(carrier: string, trackingNumber: string): string | null {
  const c = carrier.trim();
  const t = trackingNumber.trim();
  if (!c || !t) return "택배사와 운송장번호를 입력하세요.";
  if (c.length > 50 || t.length > 50) return "택배사와 운송장번호는 50자 이내로 입력하세요.";
  return null;
}

/**
 * 주문별 운송장 입력값을 일괄 검사한다.
 *
 * 여러 주문을 한꺼번에 등록할 때 누락된 주문이 있으면 API 호출 전에 해당 주문번호와 함께 막는다.
 *
 * @author leedohyun
 * @since 2026-12-24
 * @see {@link https://github.com/lee-dohyun/admin.front/issues/123}
 */
export function validateBulkShipments(
  targets: ShipmentTarget[],
  drafts: Record<number, ShipmentDraft>,
): Record<number, string> {
  const errors: Record<number, string> = {};
  for (const target of targets) {
    const draft = drafts[target.orderId] ?? { carrier: "", trackingNumber: "" };
    const message = shipmentError(draft.carrier, draft.trackingNumber);
    if (message) errors[target.orderId] = message;
  }
  return errors;
}

/**
 * 비정상 HTTP 응답 본문에서 사용자가 읽을 수 있는 오류 문구를 뽑아낸다.
 *
 * @author leedohyun
 * @since 2026-12-24
 * @see {@link https://github.com/lee-dohyun/admin.front/issues/123}
 */
export async function extractApiError(res: Response, fallback: string): Promise<string> {
  try {
    const text = (await res.text()).trim();
    if (!text) return fallback;
    if (text.startsWith("{")) {
      const parsed = JSON.parse(text) as { message?: unknown; error?: unknown };
      if (typeof parsed.message === "string" && parsed.message.trim()) return parsed.message.trim();
      if (typeof parsed.error === "string" && parsed.error.trim()) return parsed.error.trim();
      return fallback;
    }
    return text;
  } catch {
    return fallback;
  }
}

/**
 * 선택한 주문들의 운송장을 기존 주문별 API 로 차례로 등록한다.
 *
 * 일괄 등록 전용 API 를 만들지 않고 기존 엔드포인트를 순차 호출하므로,
 * 일부 주문이 실패하더라도 이미 성공한 주문과 실패한 주문의 사유를 정확히 분리해 반환한다.
 *
 * @author leedohyun
 * @since 2026-12-24
 * @see {@link https://github.com/lee-dohyun/admin.front/issues/123}
 */
export async function submitBulkShipments(
  targets: ShipmentTarget[],
  drafts: Record<number, ShipmentDraft>,
  fetchImpl: typeof fetch = fetch,
): Promise<BulkShipmentResult> {
  const succeededIds: number[] = [];
  const failed: BulkShipmentFailure[] = [];

  for (const target of targets) {
    const draft = drafts[target.orderId] ?? { carrier: "", trackingNumber: "" };
    const payload = {
      carrier: draft.carrier.trim(),
      trackingNumber: draft.trackingNumber.trim(),
    };
    try {
      const res = await fetchImpl(`/api/admin/orders/${target.orderId}/shipment`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (res.ok) {
        succeededIds.push(target.orderId);
      } else {
        const message = await extractApiError(res, `배송 등록에 실패했습니다 (${res.status}).`);
        failed.push({ orderId: target.orderId, error: message });
      }
    } catch {
      failed.push({ orderId: target.orderId, error: "네트워크 오류로 배송 등록에 실패했습니다." });
    }
  }

  return { succeededIds, failed };
}

/** 환불 사유는 환불 안내 메일로 고객에게 간다(`refunds.reason VARCHAR(300)`). */
export function refundReasonError(reason: string): string | null {
  const trimmed = reason.trim();
  if (!trimmed) return "환불 사유를 입력하세요. 고객에게 보내는 환불 안내 메일에 들어갑니다.";
  if (trimmed.length > 300) return "환불 사유는 300자 이내로 입력하세요.";
  return null;
}

/**
 * 이미 상품별 취소·반품으로 돌려준 금액을 뺀, 이번 전체 환불로 나갈 금액.
 * 실제 금액은 `order.api` 가 다시 계산해 응답으로 주며, 이 값은 확인 창 안내용이다.
 */
export function remainingRefund(order: Pick<OrderDetail, "totalPrice" | "claims">): number {
  const refunded = order.claims.reduce((sum, c) => sum + (c.refundAmount ?? 0), 0);
  return Math.max(order.totalPrice - refunded, 0);
}

export type TimelineEvent = { at: Date; label: string };

/**
 * 진행 기록을 시간순으로 모은다.
 *
 * `order.api` 에는 상태 변경 이력 테이블이 없어 각 행이 가진 시각만 보이며, 누가 바꿨는지는 아직 남지 않는다.
 *
 * @author leedohyun
 * @since 2026-12-24
 * @see {@link https://github.com/lee-dohyun/gateway/issues/330}
 */
export function orderTimeline(order: OrderDetail): TimelineEvent[] {
  const events: TimelineEvent[] = [{ at: serverTime(order.createdAt), label: "주문 접수" }];
  if (order.paidAt) events.push({ at: serverTime(order.paidAt), label: "결제 완료" });
  if (order.shipment?.shippedAt) {
    events.push({
      at: serverTime(order.shipment.shippedAt),
      label: `출고 · ${order.shipment.carrier} ${order.shipment.trackingNumber}`,
    });
  }
  if (order.shipment?.deliveredAt) events.push({ at: serverTime(order.shipment.deliveredAt), label: "배송 완료" });
  for (const c of order.claims) {
    events.push({ at: serverTime(c.createdAt), label: `신청 #${c.id} 접수` });
    if (c.decidedAt) events.push({ at: serverTime(c.decidedAt), label: `신청 #${c.id} ${claimDecision(c.status)}` });
  }
  if (order.refund?.refundedAt) {
    events.push({ at: serverTime(order.refund.refundedAt), label: `전체 환불 ${won(order.refund.amount)}` });
  }
  return events.sort((a, b) => a.at.getTime() - b.at.getTime());
}

function claimDecision(status: string): string {
  if (status === "REJECTED") return "반려";
  if (status === "APPROVED") return "승인";
  return "완료";
}

export function won(n: number): string {
  return `${n.toLocaleString("ko-KR")}원`;
}

/** 목록 페이지 요약 문구(`128건 중 1–20`). */
export function orderRangeText(page: {
  page: number;
  size: number;
  totalElements: number;
  content: readonly unknown[];
}): string {
  if (page.totalElements === 0 || page.content.length === 0) return "0건";
  const pageSize = page.size > 0 ? page.size : page.content.length;
  const start = page.page * pageSize + 1;
  const end = Math.min(start + page.content.length - 1, page.totalElements);
  return `${page.totalElements.toLocaleString("ko-KR")}건 중 ${start.toLocaleString("ko-KR")}–${end.toLocaleString("ko-KR")}`;
}
