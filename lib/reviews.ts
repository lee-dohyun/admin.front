/**
 * 상품 리뷰 관리(gateway#333) 순수 로직 — 네트워크·Next 에 의존하지 않는다(단위 테스트 대상).
 * 상태 값(`VISIBLE`, `HIDDEN`)은 product.api ReviewStatus 와 같아야 한다.
 */
export const REVIEW_STATUSES = ["VISIBLE", "HIDDEN"] as const;
export type ReviewStatus = (typeof REVIEW_STATUSES)[number];

export interface AdminReview {
  id: number;
  productId: number;
  orderId: number;
  orderItemId: number;
  userId: string;
  authorDisplayName: string | null;
  rating: number;
  content: string;
  status: ReviewStatus;
  reportCount: number;
  hiddenReason: string | null;
  createdAt: string;
  updatedAt: string;
  helpfulCount?: number;
  replyContent?: string | null;
  replyAuthorType?: string | null;
  repliedAt?: string | null;
  replyUpdatedAt?: string | null;
}

export const REPLY_CONTENT_MAX = 1000;

export function parseReplyPayload(
  raw: unknown,
): { ok: true; content: string } | { ok: false; error: string } {
  if (!raw || typeof raw !== "object") {
    return { ok: false, error: "요청 본문이 올바르지 않습니다." };
  }
  const { content } = raw as { content?: unknown };
  if (typeof content !== "string") {
    return { ok: false, error: "답글 내용을 입력해 주세요." };
  }
  const trimmed = content.trim();
  if (!trimmed) {
    return { ok: false, error: "답글 내용을 입력해 주세요." };
  }
  if (trimmed.length > REPLY_CONTENT_MAX) {
    return { ok: false, error: `답글 내용은 ${REPLY_CONTENT_MAX}자 이하로 입력해 주세요.` };
  }
  return { ok: true, content: trimmed };
}

export const REVIEW_STATUS_LABEL: Record<
  string,
  { label: string; variant: "accent" | "success" | "warning" | "danger" | "neutral" | "outline" }
> = {
  VISIBLE: { label: "노출", variant: "success" },
  HIDDEN: { label: "숨김", variant: "danger" },
};

export const REVIEW_STATUS_FILTERS: { value: "ALL" | ReviewStatus; label: string }[] = [
  { value: "ALL", label: "전체" },
  { value: "VISIBLE", label: "노출" },
  { value: "HIDDEN", label: "숨김" },
];

export const HIDDEN_REASON_MAX = 500;
export const DEFAULT_PAGE_SIZE = 20;
export const MAX_PAGE_SIZE = 100;

/**
 * 목록 상태 필터 검증. 빈 값 또는 `ALL` 은 전체 조회(null), 허용 목록 밖은 `"invalid"`.
 */
export function parseReviewStatusFilter(raw: string | null): ReviewStatus | null | "invalid" {
  if (raw === null || raw === "" || raw === "ALL") return null;
  return (REVIEW_STATUSES as readonly string[]).includes(raw) ? (raw as ReviewStatus) : "invalid";
}

/**
 * `reportedOnly` 쿼리 파라미터 검증. 미지정/빈 값은 null, `"true"`/`"false"` 만 허용.
 */
export function parseReportedOnly(raw: string | null): boolean | null | "invalid" {
  if (raw === null || raw === "") return null;
  if (raw === "true") return true;
  if (raw === "false") return false;
  return "invalid";
}

/**
 * 페이지 번호·크기 정수 검증. 범위 밖이거나 숫자가 아니면 `"invalid"`.
 */
export function parseBoundedInt(
  raw: string | null,
  fallback: number,
  min: number,
  max?: number,
): number | "invalid" {
  if (raw === null || raw === "") return fallback;
  if (!/^\d+$/.test(raw)) return "invalid";
  const value = Number(raw);
  if (!Number.isSafeInteger(value) || value < min) return "invalid";
  if (max !== undefined && value > max) return "invalid";
  return value;
}

export function isValidReviewId(raw: string): boolean {
  return /^[1-9]\d{0,18}$/.test(raw);
}

/**
 * 리뷰 노출/숨김 변경 본문 검증. `reason` 은 선택이며 공백만 있으면 생략한다.
 */
export function parseVisibilityPayload(
  raw: unknown,
): { ok: true; status: ReviewStatus; reason?: string } | { ok: false; error: string } {
  if (!raw || typeof raw !== "object") {
    return { ok: false, error: "요청 본문이 올바르지 않습니다." };
  }
  const { status, reason } = raw as { status?: unknown; reason?: unknown };
  if (typeof status !== "string" || !(REVIEW_STATUSES as readonly string[]).includes(status)) {
    return { ok: false, error: "올바른 리뷰 상태(VISIBLE 또는 HIDDEN)를 지정해 주세요." };
  }
  if (reason !== undefined && reason !== null && typeof reason !== "string") {
    return { ok: false, error: "숨김 사유는 문자열이어야 합니다." };
  }
  const trimmed = typeof reason === "string" ? reason.trim() : "";
  if (trimmed.length > HIDDEN_REASON_MAX) {
    return { ok: false, error: `숨김 사유는 ${HIDDEN_REASON_MAX}자 이하로 입력해 주세요.` };
  }
  return trimmed
    ? { ok: true, status: status as ReviewStatus, reason: trimmed }
    : { ok: true, status: status as ReviewStatus };
}

/**
 * 관리자 리뷰 목록 조회 쿼리스트링 조립.
 */
export function buildAdminReviewsQuery(params: {
  status?: "ALL" | ReviewStatus | null;
  reportedOnly?: boolean;
  page?: number;
  size?: number;
}): string {
  const sp = new URLSearchParams();
  if (params.status && params.status !== "ALL") {
    sp.set("status", params.status);
  }
  if (params.reportedOnly) {
    sp.set("reportedOnly", "true");
  }
  sp.set("page", String(params.page ?? 0));
  sp.set("size", String(params.size ?? DEFAULT_PAGE_SIZE));
  return sp.toString();
}

/**
 * 1~5 평점을 별 문자열로 변환한다.
 */
export function formatRatingStars(rating: number): string {
  const clamped = Math.max(0, Math.min(5, Math.round(rating)));
  return "★".repeat(clamped) + "☆".repeat(5 - clamped);
}
