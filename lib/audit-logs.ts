/**
 * 관리자 감사 기록 조회(gateway#416) 순수 로직 — 네트워크·Next 에 의존하지 않는다(단위 테스트 대상).
 * 세 백엔드(auth·product·order)의 `/api/admin/audit-logs` 는 요청·응답 규격이 같다.
 */
export const AUDIT_SERVICES = ["order", "product", "auth"] as const;
export type AuditService = (typeof AUDIT_SERVICES)[number];

export const AUDIT_SERVICE_LABEL: Record<AuditService, string> = {
  order: "주문",
  product: "상품·판매자",
  auth: "회원·문의",
};

export interface AuditLog {
  id: number;
  createdAt: string;
  actorSub: string;
  actorRoles: string | null;
  action: string;
  targetType: string;
  targetId: string | null;
  summary: string | null;
}

export interface AuditLogPage {
  items: AuditLog[];
  totalCount: number;
  page: number;
  size: number;
}

export interface AuditFilter {
  from: string;
  to: string;
  actor: string;
  action: string;
  targetId: string;
}

export const EMPTY_AUDIT_FILTER: AuditFilter = { from: "", to: "", actor: "", action: "", targetId: "" };

/** 서비스별 행위 이름. 백엔드에 새 행위가 생기면 여기에 더한다 — 빠져 있어도 목록에는 코드 그대로 보인다. */
export const AUDIT_ACTION_LABEL: Record<AuditService, Record<string, string>> = {
  order: {
    ORDER_LIST_VIEW: "주문 목록 조회",
    ORDER_DETAIL_VIEW: "주문 상세 조회",
    ORDER_REFUND: "전체 환불",
    SHIPMENT_CREATE: "운송장 등록",
    SHIPMENT_DELIVER: "배송 완료 처리",
    CLAIM_LIST_VIEW: "취소·반품 신청 목록 조회",
    CLAIM_APPROVE: "취소·반품 승인",
    CLAIM_REJECT: "취소·반품 반려",
    CLAIM_EXCHANGE_SHIP: "교환 발송 등록",
  },
  product: {
    PRODUCT_CREATE: "상품 등록",
    PRODUCT_UPDATE: "상품 수정",
    PRODUCT_DELETE: "상품 삭제",
    PRODUCT_POLICY_UPDATE: "상품 정책 수정",
    BANNER_CREATE: "배너 추가",
    BANNER_UPDATE: "배너 수정",
    BANNER_DELETE: "배너 삭제",
    REVIEW_HIDE: "리뷰 숨김",
    REVIEW_UNHIDE: "리뷰 숨김 해제",
    SUBMISSION_SUBMIT: "검수 제출",
    SUBMISSION_APPROVE: "검수 승인",
    SUBMISSION_REQUEST_FIX: "검수 보완 요청",
    SUBMISSION_RESUBMIT: "검수 재제출",
    SELLER_LIST_VIEW: "판매자 목록 조회",
    SELLER_DETAIL_VIEW: "판매자 상세 조회",
    SELLER_CREATE: "판매자 등록",
    SELLER_UPDATE: "판매자 수정",
    SELLER_STATUS_TRANSITION: "판매자 상태 변경",
    SELLER_DOCUMENT_ADD: "판매자 서류 추가",
    PARTNER_PRODUCT_CREATE: "파트너 상품 등록",
    PARTNER_PRODUCT_UPDATE: "파트너 상품 수정",
    PARTNER_PRODUCT_POLICY_UPDATE: "파트너 상품 정책 수정",
    PARTNER_PRODUCT_OPTIONS_CONFIGURE: "파트너 상품 옵션 설정",
    PARTNER_VARIANT_UPDATE: "파트너 옵션 상품 수정",
    PARTNER_ATTRIBUTES_UPDATE: "파트너 상품 속성 수정",
    PARTNER_SUBMISSION_SUBMIT: "파트너 검수 제출",
  },
  auth: {
    MEMBER_LIST_VIEW: "회원 목록 조회",
    MEMBER_DELETE: "회원 삭제",
    MEMBER_GRADE_VIEW: "회원 등급 조회",
    MEMBER_GRADE_ADJUST: "회원 등급 조정",
    MEMBER_GRADE_LOCK_RELEASE: "회원 등급 고정 해제",
    GRADE_POLICY_CREATE: "등급 추가",
    GRADE_POLICY_UPDATE: "등급 수정",
    GRADE_POLICY_DELETE: "등급 삭제",
    INQUIRY_ANSWER: "1:1 문의 답변",
    BUSINESS_INQUIRY_LIST_VIEW: "입점·광고 문의 목록 조회",
    BUSINESS_INQUIRY_STATUS_CHANGE: "입점·광고 문의 상태 변경",
    NOTICE_CREATE: "공지사항 등록",
    NOTICE_UPDATE: "공지사항 수정",
    NOTICE_DELETE: "공지사항 삭제",
    FAQ_CREATE: "FAQ 등록",
    FAQ_UPDATE: "FAQ 수정",
    FAQ_DELETE: "FAQ 삭제",
  },
};

export function isAuditService(raw: unknown): raw is AuditService {
  return (AUDIT_SERVICES as readonly unknown[]).includes(raw);
}

export function auditActionLabel(service: AuditService, action: string): string {
  return AUDIT_ACTION_LABEL[service][action] ?? action;
}

/** `YYYY-MM-DD` 이면서 실제로 있는 날짜인가(2026-02-30 은 아니다). */
export function isDate(raw: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) return false;
  const parsed = new Date(`${raw}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().startsWith(raw);
}

export function auditFilterError(f: AuditFilter): string | null {
  return f.from && f.to && f.from > f.to ? "시작일이 종료일보다 늦습니다." : null;
}

/** 빈 조건은 빼고 쿼리를 만든다. */
export function auditQuery(service: AuditService, f: AuditFilter, page: number, size: number): string {
  const qs = new URLSearchParams({ service, page: String(page), size: String(size) });
  for (const key of ["from", "to", "actor", "action", "targetId"] as const) {
    const value = f[key].trim();
    if (value) qs.set(key, value);
  }
  return qs.toString();
}

/** 보는 사람의 컴퓨터 시간대와 상관없이 한국 시간으로 보여 준다 — 기간 조건도 한국 날짜다. */
export function auditTime(iso: string): string {
  return new Date(iso).toLocaleString("ko-KR", { timeZone: "Asia/Seoul" });
}

/** Keycloak 이 모든 계정에 붙이는 기본 역할은 빼고 업무 역할만 남긴다. */
export function auditRoles(raw: string | null): string {
  return (raw ?? "")
    .split(",")
    .filter((role) => role && !role.startsWith("default-roles-") && !["offline_access", "uma_authorization"].includes(role))
    .join(", ");
}
