/**
 * 고객 취소·반품 신청 검토 화면의 표시 규칙, 필터 직렬화, 클라이언트 검색·페이지네이션 유틸리티.
 *
 * 금액과 상태는 `order.api` 가 확정한 값을 그대로 보여 준다. 백엔드 신청 목록 API 는 `status` 만 받으므로
 * 검색어(`q`)와 쪽수(`page`)는 URL 과 동기화하되 클라이언트에서 필터·분할한다.
 *
 * @author leedohyun
 * @since 2026-12-24
 * @see {@link https://github.com/lee-dohyun/admin.front/issues/123}
 * @see {@link https://github.com/lee-dohyun/gateway/issues/320}
 */

export type ClaimItem = {
  orderItemId: number;
  productName: string;
  quantity: number;
  exchangeVariantId?: number | null;
  exchangeOptionLabel?: string | null;
};

export type AdminClaim = {
  id: number;
  orderId: number;
  type: string;
  status: string;
  reasonType: string;
  reasonDetail: string | null;
  items: ClaimItem[];
  itemAmount: number | null;
  discountShare: number | null;
  shippingRefund: number | null;
  returnShippingFee: number | null;
  refundAmount: number | null;
  rejectReason: string | null;
  createdAt: string;
  decidedAt: string | null;
  exchangeCarrier?: string | null;
  exchangeTrackingNumber?: string | null;
};

export type ClaimFilter = {
  status: string;
  q: string;
  page: number;
};

export const CLAIM_PAGE_SIZE = 20;

export const claimTypeLabel: Record<string, string> = { CANCEL: "취소", RETURN: "반품", EXCHANGE: "교환" };

/** 교환은 판매자 사유로만 승인한다(단순 변심 교환은 실결제 전까지 받지 않는다 — gateway#320). */
export const exchangeReasons = ["DEFECTIVE", "WRONG_ITEM"];

/** 승인 때 고를 수 있는 사유. 교환이면 판매자 사유만. */
export function approvableReasons(type: string): string[] {
  return type === "EXCHANGE" ? exchangeReasons : Object.keys(claimReasonLabel);
}

/** "상품 × 1" — 교환이면 "상품 × 1 → 블랙 / L". */
export function claimItemText(i: ClaimItem): string {
  const base = `${i.productName} × ${i.quantity}`;
  return i.exchangeOptionLabel ? base + " → " + i.exchangeOptionLabel : base;
}

/** 교환 운송장 입력 검사. */
export function exchangeShipmentError(carrier: string, trackingNumber: string): string | null {
  if (!carrier.trim() || !trackingNumber.trim()) return "택배사와 운송장 번호를 입력하세요.";
  if (carrier.trim().length > 50 || trackingNumber.trim().length > 50) return "택배사와 운송장 번호는 50자 이내로 입력하세요.";
  return null;
}

export const claimReasonLabel: Record<string, string> = {
  CHANGE_OF_MIND: "단순 변심",
  DEFECTIVE: "상품 불량·파손",
  WRONG_ITEM: "오배송",
};

export const claimStatusTabs: { status: string; label: string }[] = [
  { status: "REQUESTED", label: "처리 대기" },
  { status: "APPROVED", label: "교환 발송 대기" },
  { status: "COMPLETED", label: "완료" },
  { status: "REJECTED", label: "반려" },
];

const validClaimStatuses = new Set(claimStatusTabs.map((t) => t.status));

export const emptyClaimFilter: ClaimFilter = { status: "REQUESTED", q: "", page: 0 };

/** 화면 필터를 주소창 쿼리로 직렬화한다. 기본 탭(`REQUESTED`)과 첫 페이지는 생략한다. */
export function claimQuery(f: ClaimFilter): string {
  const params = new URLSearchParams();
  if (f.status && f.status !== "REQUESTED") params.set("status", f.status);
  if (f.q.trim()) params.set("q", f.q.trim());
  if (f.page > 0) params.set("page", String(f.page));
  return params.toString();
}

/** 주소창 쿼리를 신청 목록 필터로 복원한다. 알 수 없는 상태값과 음수·소수 페이지는 기본값으로 돌린다. */
export function parseClaimQuery(search: URLSearchParams): ClaimFilter {
  const status = search.get("status") ?? "REQUESTED";
  const page = Number(search.get("page") ?? "0");
  return {
    status: validClaimStatuses.has(status) ? status : "REQUESTED",
    q: search.get("q") ?? "",
    page: Number.isInteger(page) && page > 0 ? page : 0,
  };
}

/** 신청 목록 상태 탭의 링크 주소를 만든다. */
export function claimTabHref(filter: ClaimFilter, status: string): string {
  const query = claimQuery({ ...filter, status, page: 0 });
  return query ? `/admin/orders/claims?${query}` : "/admin/orders/claims";
}

/** 신청번호·주문번호·상품명·사유·상세 사유·반려 사유·운송장 기준으로 검색어를 적용한다. */
export function filterClaims(claims: AdminClaim[], q: string): AdminClaim[] {
  const trimmed = q.trim().toLowerCase();
  if (!trimmed) return claims;
  const numericQuery = trimmed.startsWith("#") ? trimmed.slice(1) : trimmed;
  return claims.filter((c) => {
    const fields = [
      String(c.id),
      String(c.orderId),
      claimTypeLabel[c.type] ?? c.type,
      claimReasonLabel[c.reasonType] ?? c.reasonType,
      c.reasonDetail ?? "",
      c.rejectReason ?? "",
      c.exchangeCarrier ?? "",
      c.exchangeTrackingNumber ?? "",
      ...c.items.flatMap((i) => [i.productName, i.exchangeOptionLabel ?? ""]),
    ];
    return fields.some((value) => {
      const lower = value.toLowerCase();
      return lower.includes(trimmed) || (numericQuery.length > 0 && lower === numericQuery);
    });
  });
}

/** 검색된 신청 배열을 현재 페이지 범위로 자른다. 범위 밖 페이지면 마지막 유효 페이지로 보정한다. */
export function paginateClaims(claims: AdminClaim[], page: number, pageSize = CLAIM_PAGE_SIZE) {
  const totalElements = claims.length;
  const totalPages = Math.max(1, Math.ceil(totalElements / pageSize));
  const safePage = Math.min(Math.max(page, 0), totalPages - 1);
  const start = safePage * pageSize;
  const content = claims.slice(start, start + pageSize);
  return { content, page: safePage, size: pageSize, totalElements, totalPages };
}

/** 고객이 고른 사유와 다르게 승인할 때만 사유를 싣는다(같으면 빈 본문 — order.api 가 고객 사유를 쓴다). */
export function approveBody(customerReason: string, chosenReason: string): string {
  return chosenReason && chosenReason !== customerReason ? JSON.stringify({ reasonType: chosenReason }) : "{}";
}

/** 반려 사유는 고객에게 그대로 보인다 — 비우거나 300자를 넘기면 보내지 않는다. */
export function rejectReasonError(reason: string): string | null {
  const trimmed = reason.trim();
  if (!trimmed) return "반려 사유를 입력하세요. 고객 화면에 그대로 보입니다.";
  if (trimmed.length > 300) return "반려 사유는 300자 이내로 입력하세요.";
  return null;
}

/** `order.api` 는 시각을 UTC 로, 오프셋 없이 준다 — 오프셋이 없으면 UTC 로 읽는다. */
export function serverTime(s: string): Date {
  return new Date(/([zZ]|[+-]\d{2}:?\d{2})$/.test(s) ? s : `${s}Z`);
}
