/**
 * 상품 Q&A 관리(gateway#461) 순수 로직 — 네트워크·Next 에 의존하지 않는다.
 */
export const QUESTION_STATUSES = ["OPEN", "ANSWERED"] as const;
export type QuestionStatus = (typeof QUESTION_STATUSES)[number];

export interface AdminQuestion {
  id: string;
  productId: number;
  productName: string | null;
  userId: string;
  authorDisplayName: string | null;
  title: string;
  content: string;
  secret: boolean;
  status: QuestionStatus;
  answerContent: string | null;
  answeredBySub: string | null;
  answeredByRole: string | null;
  answeredAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export const QUESTION_STATUS_LABEL: Record<
  string,
  { label: string; variant: "accent" | "success" | "warning" | "danger" | "neutral" | "outline" }
> = {
  OPEN: { label: "답변 대기", variant: "warning" },
  ANSWERED: { label: "답변 완료", variant: "success" },
};

export const QUESTION_STATUS_FILTERS: { value: "ALL" | QuestionStatus; label: string }[] = [
  { value: "ALL", label: "전체" },
  { value: "OPEN", label: "답변 대기" },
  { value: "ANSWERED", label: "답변 완료" },
];

export const ANSWER_CONTENT_MAX = 2000;
export const QUESTION_PAGE_SIZE = 20;

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isValidQuestionId(raw: string): boolean {
  return UUID_PATTERN.test(raw);
}

export function parseQuestionStatusFilter(raw: string | null): QuestionStatus | null | "invalid" {
  if (raw === null || raw === "" || raw === "ALL") return null;
  return (QUESTION_STATUSES as readonly string[]).includes(raw) ? (raw as QuestionStatus) : "invalid";
}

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
  if (!trimmed) {
    return { ok: false, error: "답변 내용을 입력해 주세요." };
  }
  if (trimmed.length > ANSWER_CONTENT_MAX) {
    return { ok: false, error: `답변 내용은 ${ANSWER_CONTENT_MAX}자 이하로 입력해 주세요.` };
  }
  return { ok: true, answerContent: trimmed };
}

export function buildAdminQuestionsQuery(params: {
  status?: "ALL" | QuestionStatus | null;
  productId?: number | null;
  page?: number;
  size?: number;
}): string {
  const sp = new URLSearchParams();
  if (params.status && params.status !== "ALL") {
    sp.set("status", params.status);
  }
  if (params.productId && params.productId > 0) {
    sp.set("productId", String(params.productId));
  }
  sp.set("page", String(params.page ?? 0));
  sp.set("size", String(params.size ?? QUESTION_PAGE_SIZE));
  return sp.toString();
}
