/**
 * 관리자 1:1 고객 문의(gateway#335) 순수 로직 — 네트워크·Next 에 의존하지 않는다(단위 테스트 대상).
 * 상태 값(`OPEN`, `ANSWERED`)과 유형 값(`ORDER`, `DELIVERY`, `PRODUCT`, `PAYMENT`, `ACCOUNT`, `OTHER`)은
 * auth.api 의 InquiryStatus / InquiryCategory 와 같아야 한다.
 */
export const INQUIRY_STATUSES = ["OPEN", "ANSWERED"] as const;
export type InquiryStatus = (typeof INQUIRY_STATUSES)[number];

export const INQUIRY_CATEGORIES = [
  "ORDER",
  "DELIVERY",
  "PRODUCT",
  "PAYMENT",
  "ACCOUNT",
  "OTHER",
] as const;
export type InquiryCategory = (typeof INQUIRY_CATEGORIES)[number];

export interface AdminInquiry {
  id: number;
  userId: string;
  orderId: number | null;
  category: InquiryCategory;
  title: string;
  content: string;
  status: InquiryStatus;
  answerContent: string | null;
  answeredBySub: string | null;
  answeredAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export const INQUIRY_STATUS_LABEL: Record<
  string,
  { label: string; variant: "accent" | "success" | "warning" | "danger" | "neutral" | "outline" }
> = {
  OPEN: { label: "답변 대기", variant: "warning" },
  ANSWERED: { label: "답변 완료", variant: "success" },
};

export const INQUIRY_STATUS_FILTERS: { value: "ALL" | InquiryStatus; label: string }[] = [
  { value: "ALL", label: "전체" },
  { value: "OPEN", label: "답변 대기" },
  { value: "ANSWERED", label: "답변 완료" },
];

export const INQUIRY_CATEGORY_LABEL: Record<string, string> = {
  ORDER: "주문",
  DELIVERY: "배송",
  PRODUCT: "상품",
  PAYMENT: "결제",
  ACCOUNT: "계정",
  OTHER: "기타",
};

export const ANSWER_CONTENT_MAX = 5000;
export const DEFAULT_PAGE_SIZE = 20;
export const MAX_PAGE_SIZE = 100;

/**
 * 문의 유형 코드를 한국어 라벨로 변환한다. 미정의 값은 원문을 그대로 반환한다.
 */
export function getInquiryCategoryLabel(category: string): string {
  return INQUIRY_CATEGORY_LABEL[category] ?? category;
}

/**
 * 목록 상태 필터 검증. 빈 값 또는 `ALL` 은 전체 조회(null), 허용 목록 밖은 `"invalid"`.
 */
export function parseInquiryStatusFilter(raw: string | null): InquiryStatus | null | "invalid" {
  if (raw === null || raw === "" || raw === "ALL") return null;
  return (INQUIRY_STATUSES as readonly string[]).includes(raw) ? (raw as InquiryStatus) : "invalid";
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

export function isValidInquiryId(raw: string): boolean {
  return /^[1-9]\d{0,18}$/.test(raw);
}

/**
 * 관리자 1:1 문의 답변 본문 검증. 공백을 제거한 뒤 1~5000자여야 한다.
 */
export function parseAnswerPayload(
  raw: unknown,
): { ok: true; answerContent: string } | { ok: false; error: string } {
  if (!raw || typeof raw !== "object") {
    return { ok: false, error: "요청 본문이 올바르지 않습니다." };
  }
  const { answerContent } = raw as { answerContent?: unknown };
  if (typeof answerContent !== "string") {
    return { ok: false, error: "답변 내용을 입력해 주세요." };
  }
  const trimmed = answerContent.trim();
  if (trimmed.length === 0) {
    return { ok: false, error: "답변 내용을 입력해 주세요." };
  }
  if (trimmed.length > ANSWER_CONTENT_MAX) {
    return { ok: false, error: `답변 내용은 ${ANSWER_CONTENT_MAX}자 이하로 입력해 주세요.` };
  }
  return { ok: true, answerContent: trimmed };
}

/**
 * 관리자 1:1 문의 목록 조회 쿼리스트링 조립.
 */
export function buildAdminInquiriesQuery(params: {
  status?: "ALL" | InquiryStatus | null;
  page?: number;
  size?: number;
}): string {
  const sp = new URLSearchParams();
  if (params.status && params.status !== "ALL") {
    sp.set("status", params.status);
  }
  sp.set("page", String(params.page ?? 0));
  sp.set("size", String(params.size ?? DEFAULT_PAGE_SIZE));
  return sp.toString();
}
