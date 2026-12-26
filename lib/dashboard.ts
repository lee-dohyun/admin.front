import type { AdminWorkItem } from "@posselect/ui";
import {
  AUTH_API_URL,
  ORDER_API_URL,
  PRODUCT_API_URL,
  adminHeaders,
} from "./backend";
import { type MenuItem, type Role, adminMenus, filterMenus, hasPermission } from "./menu";
import type { AdminOrder } from "./orders";

/**
 * 운영 홈(`/admin`) 대기 업무 위젯 및 바로가기 도메인 로직.
 *
 * 로그인한 직원이 자신의 권한 범위 내 대기 큐만 조회하도록 서버사이드에서 위젯을
 * 사전 필터링한다. 권한이 없는 백엔드 API를 호출하지 않아 403 네트워크/콘솔 오류와
 * 불필요한 감사 로그 잡음을 원천 차단하기 위함이다.
 *
 * @author leedohyun
 * @since 2026-12-22
 * @see {@link https://github.com/lee-dohyun/admin.front/issues/107}
 */

export type DashboardService = "order" | "auth" | "product";
export type DashboardCountSource = "order-page-total" | "array-length" | "total-count-header";
export type DashboardWidgetKind = "queue" | "total";

export interface DashboardWidgetSpec {
  id: string;
  kicker: string;
  title: string;
  description: string;
  href: string;
  linkLabel: string;
  kind: DashboardWidgetKind;
  requiredRoles: Role[];
  service: DashboardService;
  path: string;
  countSource: DashboardCountSource;
}

export type DashboardMetricResult =
  | { status: "ok"; count: number }
  | { status: "error" };

export interface DashboardWidgetState extends DashboardWidgetSpec {
  result: DashboardMetricResult;
}

export interface QuickLinkItem {
  title: string;
  href: string;
  description: string;
}

/**
 * Keycloak `staff` realm의 도메인 역할별 한국어 표시명.
 *
 * 토큰의 `realm_access.roles`에는 `default-roles-staff`, `offline_access`,
 * `uma_authorization` 등 Keycloak 내부 역할도 섞여 들어오므로, 이 사전에
 * 등록된 PosSelect 운영 역할만 화면 배지로 노출한다.
 */
export const STAFF_ROLE_LABELS: Record<string, string> = {
  SYSTEM_ADMIN: "시스템 관리자",
  PRODUCT_MANAGER: "상품 담당",
  ORDER_MANAGER: "주문 담당",
  MEMBER_MANAGER: "회원 담당",
  PARTNER: "입점 담당",
};

const MENU_DESCRIPTIONS: Record<string, string> = {
  "/admin/products": "상품 목록 조회·등록·수정 및 판매 정책 관리",
  "/admin/submissions": "파트너가 제출한 상품 심사 승인 및 보완 요청",
  "/admin/sellers": "판매자 입점 심사, 상태 변경 및 파트너 계정 발급",
  "/admin/business-inquiries": "입점·광고 제휴 문의 목록 조회 및 처리 상태 관리",
  "/admin/categories": "쇼핑몰 상품 카테고리 분류 추가·수정·삭제",
  "/admin/reviews": "고객 상품 리뷰 및 신고된 리뷰 숨김·노출 관리",
  "/admin/questions": "고객 상품 Q&A 문의 조회 및 공식 답변 등록",
  "/admin/inventory": "상품별 재고 입출고·차감·복원 변동 이력 조회",
  "/admin/banners": "메인 페이지 프로모션 배너 등록·수정·노출 기간 관리",
  "/admin/orders": "주문 검색, 상세 확인, 운송장 등록 및 전체 환불",
  "/admin/orders/claims": "고객 취소·반품·교환 신청 승인·반려 및 교환 발송",
  "/admin/members": "회원 목록 조회, 상세 확인 및 등급 수동 조정",
  "/admin/member-grades": "회원 등급별 기준액과 할인율 정책 관리",
  "/admin/inquiries": "고객 1:1 문의 조회 및 답변 등록·수정",
  "/admin/notices": "쇼핑몰 공지사항 작성·수정·게시",
  "/admin/faqs": "자주 묻는 질문 작성·수정·표시 순서 관리",
  "/admin/staff-signups": "직원 가입 신청 승인과 역할 지정",
  "/admin/audit-logs": "직원·파트너가 한 일과 개인정보 조회 기록 검색",
};

/**
 * 운영 홈 대기 큐 요약 위젯 목록.
 *
 * 백엔드에 집계 전용 API를 새로 만들지 않고 기존 `/api/admin/**`·내부 목록 API의
 * `totalElements` / `X-Total-Count` / 배열 길이를 재사용한다. 각 위젯의
 * `requiredRoles`는 연결된 `lib/menu.ts` 규칙과 동일해야 하며 단위 테스트로 검증한다.
 */
export const DASHBOARD_WIDGETS: DashboardWidgetSpec[] = [
  {
    id: "pending-orders",
    kicker: "주문",
    title: "출고 대기 주문",
    description: "결제 완료 후 운송장 등록을 기다리는 주문",
    href: "/admin/orders?status=PAID",
    linkLabel: "출고 대기 주문 보기",
    kind: "queue",
    requiredRoles: ["ORDER_MANAGER", "SYSTEM_ADMIN"],
    service: "order",
    path: "/api/orders?status=PAID&page=0&size=1",
    countSource: "order-page-total",
  },
  {
    id: "pending-claims",
    kicker: "주문",
    title: "처리 대기 취소·반품",
    description: "승인·반려 검토가 필요한 고객 신청",
    href: "/admin/orders/claims",
    linkLabel: "취소·반품 신청 보기",
    kind: "queue",
    requiredRoles: ["ORDER_MANAGER", "SYSTEM_ADMIN"],
    service: "order",
    path: "/api/orders/claims?status=REQUESTED",
    countSource: "array-length",
  },
  {
    id: "open-inquiries",
    kicker: "회원 · 고객지원",
    title: "답변 대기 1:1 문의",
    description: "고객 답변 등록을 기다리는 문의",
    href: "/admin/inquiries",
    linkLabel: "1:1 문의 관리 보기",
    kind: "queue",
    requiredRoles: ["MEMBER_MANAGER", "SYSTEM_ADMIN"],
    service: "auth",
    path: "/api/admin/inquiries?status=OPEN&page=0&size=1",
    countSource: "total-count-header",
  },
  {
    id: "pending-submissions",
    kicker: "상품",
    title: "상품 검수 대기",
    description: "자동 검사를 통과해 최종 심사를 기다리는 제출",
    href: "/admin/submissions",
    linkLabel: "상품 검수 보기",
    kind: "queue",
    requiredRoles: ["PRODUCT_MANAGER", "SYSTEM_ADMIN"],
    service: "product",
    path: "/api/submissions?status=IN_REVIEW",
    countSource: "array-length",
  },
  {
    id: "reported-reviews",
    kicker: "상품",
    title: "신고된 리뷰",
    description: "신고가 접수되어 검토가 필요한 상품 리뷰",
    href: "/admin/reviews",
    linkLabel: "리뷰 관리 보기",
    kind: "queue",
    requiredRoles: ["PRODUCT_MANAGER", "SYSTEM_ADMIN"],
    service: "product",
    path: "/api/admin/reviews?reportedOnly=true&page=0&size=1",
    countSource: "total-count-header",
  },
  {
    id: "open-questions",
    kicker: "상품",
    title: "답변 대기 상품 Q&A",
    description: "판매자·관리자 답변을 기다리는 상품 문의",
    href: "/admin/questions?status=OPEN",
    linkLabel: "상품 Q&A 보기",
    kind: "queue",
    requiredRoles: ["PRODUCT_MANAGER", "SYSTEM_ADMIN"],
    service: "product",
    path: "/api/admin/questions?status=OPEN&page=0&size=1",
    countSource: "total-count-header",
  },
  {
    id: "low-stock-products",
    kicker: "상품",
    title: "재고 부족·품절 상품",
    description: "재고 5개 이하 또는 품절 옵션이 있는 판매 중 상품",
    href: "/admin/products?status=LIVE&stockFilter=LOW_OR_OUT",
    linkLabel: "재고 부족 상품 보기",
    kind: "queue",
    requiredRoles: ["PRODUCT_MANAGER", "SYSTEM_ADMIN"],
    service: "product",
    path: "/api/products/manage?status=LIVE&stockFilter=LOW_OR_OUT&page=0&size=1",
    countSource: "total-count-header",
  },
  {
    id: "total-products",
    kicker: "상품",
    title: "전체 등록 상품",
    description: "판매 중·미공개·중지를 포함한 전체 관리 상품",
    href: "/admin/products",
    linkLabel: "상품 관리 보기",
    kind: "total",
    requiredRoles: ["PRODUCT_MANAGER", "SYSTEM_ADMIN"],
    service: "product",
    path: "/api/products/manage?page=0&size=1",
    countSource: "total-count-header",
  },
  {
    id: "pending-sellers",
    kicker: "판매자",
    title: "입점 심사 요청",
    description: "새로 접수되어 심사 시작을 기다리는 판매자",
    href: "/admin/sellers",
    linkLabel: "판매자 관리 보기",
    kind: "queue",
    requiredRoles: ["PARTNER", "SYSTEM_ADMIN"],
    service: "product",
    path: "/api/sellers?status=SUBMITTED",
    countSource: "array-length",
  },
  {
    id: "reviewing-sellers",
    kicker: "판매자",
    title: "심사 중 판매자",
    description: "승인 또는 반려 결정을 기다리는 판매자",
    href: "/admin/sellers",
    linkLabel: "판매자 관리 보기",
    kind: "queue",
    requiredRoles: ["PARTNER", "SYSTEM_ADMIN"],
    service: "product",
    path: "/api/sellers?status=IN_REVIEW",
    countSource: "array-length",
  },
  {
    // auth.api BusinessInquiryStatus 의 신규 미처리 상태값은 RECEIVED(접수)다(gateway#412).
    id: "received-business-inquiries",
    kicker: "판매자",
    title: "접수된 입점·광고 문의",
    description: "확인과 연락을 기다리는 입점·광고 문의",
    href: "/admin/business-inquiries?status=RECEIVED",
    linkLabel: "입점·광고 문의 보기",
    kind: "queue",
    requiredRoles: ["PARTNER", "SYSTEM_ADMIN"],
    service: "auth",
    path: "/api/admin/business-inquiries?status=RECEIVED&page=0&size=1",
    countSource: "total-count-header",
  },
];

const SERVICE_BASE_URLS: Record<DashboardService, string> = {
  order: ORDER_API_URL,
  auth: AUTH_API_URL,
  product: PRODUCT_API_URL,
};

const DASHBOARD_FETCH_TIMEOUT_MS = 5000;

/**
 * 사용자의 토큰 역할 중 PosSelect 운영 역할만 추려 중복 없이 한국어 라벨로 변환한다.
 *
 * @author leedohyun
 * @since 2026-12-22
 * @see {@link https://github.com/lee-dohyun/admin.front/issues/107}
 */
export function getStaffRoleLabels(userRoles?: Role[]): string[] {
  if (!userRoles || userRoles.length === 0) return [];
  const seen = new Set<string>();
  const labels: string[] = [];
  for (const role of userRoles) {
    const label = STAFF_ROLE_LABELS[role];
    if (label && !seen.has(label)) {
      seen.add(label);
      labels.push(label);
    }
  }
  return labels;
}

/**
 * 로그인 직원의 역할·속성으로 조회가 허용된 대시보드 위젯만 선별한다.
 *
 * @author leedohyun
 * @since 2026-12-22
 * @see {@link https://github.com/lee-dohyun/admin.front/issues/107}
 */
export function getPermittedWidgets(
  userRoles?: Role[],
  userAttributes?: Record<string, string | string[]>,
): DashboardWidgetSpec[] {
  return DASHBOARD_WIDGETS.filter((widget) =>
    hasPermission(widget.requiredRoles, userRoles, undefined, userAttributes),
  );
}

const NON_OPERATIONAL_HREFS = new Set(["/admin", "/admin/guides"]);

function flattenQuickLinks(menus: MenuItem[]): QuickLinkItem[] {
  const result: QuickLinkItem[] = [];
  for (const menu of menus) {
    if (!NON_OPERATIONAL_HREFS.has(menu.href)) {
      result.push({
        title: menu.title,
        href: menu.href,
        description: MENU_DESCRIPTIONS[menu.href] ?? "",
      });
    }
    if (menu.children && menu.children.length > 0) {
      result.push(...flattenQuickLinks(menu.children));
    }
  }
  return result;
}

/**
 * 로그인 직원이 접근할 수 있는 관리 메뉴 바로가기 목록을 반환한다.
 *
 * 운영 홈(`/admin`) 자신은 제외하고, 자식 메뉴(예: `취소·반품 신청`)까지 평탄화해
 * 상단 내비게이션을 거치지 않고도 바로 진입할 수 있게 한다.
 *
 * @author leedohyun
 * @since 2026-12-22
 * @see {@link https://github.com/lee-dohyun/admin.front/issues/107}
 */
export function getQuickLinks(
  userRoles?: Role[],
  userAttributes?: Record<string, string | string[]>,
): QuickLinkItem[] {
  const permitted = filterMenus(adminMenus, userRoles, userAttributes);
  return flattenQuickLinks(permitted);
}

/**
 * `X-Total-Count` 응답 헤더를 음이 아닌 정수로 파싱한다.
 *
 * 헤더가 없거나 숫자가 아니면 0으로 추측하지 않고 `null`을 반환해
 * 호출부가 조회 실패 상태를 정확히 구분하게 한다.
 *
 * @author leedohyun
 * @since 2026-12-22
 * @see {@link https://github.com/lee-dohyun/admin.front/issues/107}
 */
export function parseTotalCountHeader(res: Response): number | null {
  const raw = res.headers.get("X-Total-Count")?.trim();
  if (!raw || !/^\d+$/.test(raw)) return null;
  const parsed = Number(raw);
  return Number.isSafeInteger(parsed) ? parsed : null;
}

/**
 * 주문 페이지 응답(`AdminOrderPage` 또는 레거시 배열)에서 전체 건수를 추출한다.
 *
 * @author leedohyun
 * @since 2026-12-22
 * @see {@link https://github.com/lee-dohyun/admin.front/issues/107}
 */
export function parseOrderPageTotal(data: unknown): number | null {
  if (Array.isArray(data)) return data.length;
  if (!data || typeof data !== "object") return null;
  const total = (data as { totalElements?: unknown }).totalElements;
  if (typeof total === "number" && Number.isSafeInteger(total) && total >= 0) {
    return total;
  }
  return null;
}

/**
 * 목록 JSON 배열의 길이를 반환한다. 배열이 아니면 추측하지 않고 `null`을 반환한다.
 *
 * @author leedohyun
 * @since 2026-12-22
 * @see {@link https://github.com/lee-dohyun/admin.front/issues/107}
 */
export function parseArrayLength(data: unknown): number | null {
  return Array.isArray(data) ? data.length : null;
}

async function fetchSingleWidget(
  widget: DashboardWidgetSpec,
  token: string,
  fetchImpl: typeof fetch,
): Promise<DashboardWidgetState> {
  const url = `${SERVICE_BASE_URLS[widget.service]}${widget.path}`;
  try {
    const signal =
      typeof AbortSignal !== "undefined" && typeof AbortSignal.timeout === "function"
        ? AbortSignal.timeout(DASHBOARD_FETCH_TIMEOUT_MS)
        : undefined;
    const res = await fetchImpl(url, {
      headers: adminHeaders(token),
      cache: "no-store",
      signal,
    });
    if (!res.ok) {
      return { ...widget, result: { status: "error" } };
    }

    let count: number | null = null;
    if (widget.countSource === "total-count-header") {
      count = parseTotalCountHeader(res);
    } else if (widget.countSource === "order-page-total") {
      count = parseOrderPageTotal(await res.json());
    } else {
      count = parseArrayLength(await res.json());
    }

    if (count === null) {
      return { ...widget, result: { status: "error" } };
    }
    return { ...widget, result: { status: "ok", count } };
  } catch {
    return { ...widget, result: { status: "error" } };
  }
}

/**
 * 권한이 허용된 대시보드 위젯들의 건수를 백엔드에서 병렬 조회한다.
 *
 * 역할 검사를 먼저 수행한 뒤 허용된 위젯만 요청하므로, 권한이 없는 백엔드 경로는
 * 절대 호출되지 않는다. 개별 위젯 조회 실패는 다른 위젯에 영향을 주지 않고
 * `{ status: "error" }`로 반환한다.
 *
 * @author leedohyun
 * @since 2026-12-22
 * @see {@link https://github.com/lee-dohyun/admin.front/issues/107}
 */
export async function loadDashboardData(
  userRoles: Role[] | undefined,
  userAttributes: Record<string, string | string[]> | undefined,
  token: string,
  fetchImpl: typeof fetch = fetch,
): Promise<DashboardWidgetState[]> {
  const permitted = getPermittedWidgets(userRoles, userAttributes);
  if (permitted.length === 0) return [];
  return Promise.all(
    permitted.map((widget) => fetchSingleWidget(widget, token, fetchImpl)),
  );
}

/** 운영 홈 「최근 주문」 패널 조회 건수. */
export const RECENT_ORDERS_LIMIT = 5;

/** 운영 홈 「최근 주문」 패널 조회에 필요한 역할(`/admin/orders` 규칙과 동일). */
export const RECENT_ORDERS_REQUIRED_ROLES: Role[] = ["ORDER_MANAGER", "SYSTEM_ADMIN"];

/** 최근 주문 조회 결과. 조회 실패를 빈 목록으로 숨기지 않기 위해 상태를 분리한다. */
export type RecentOrdersResult =
  | { status: "ok"; orders: AdminOrder[] }
  | { status: "error" };

/**
 * 로그인 직원이 운영 홈에서 최근 주문을 조회할 수 있는지 판별한다.
 *
 * 권한 없는 직원의 요청 시 `order-api`를 호출하지 않아 403 오류와 불필요한 감사 로그를
 * 방지하기 위해 `loadRecentOrders` 호출 전 사전 검사로 사용한다.
 *
 * @author leedohyun
 * @since 2026-12-24
 * @see {@link https://github.com/lee-dohyun/admin.front/issues/122}
 */
export function canViewRecentOrders(
  userRoles?: Role[],
  userAttributes?: Record<string, string | string[]>,
): boolean {
  return hasPermission(RECENT_ORDERS_REQUIRED_ROLES, userRoles, undefined, userAttributes);
}

function isAdminOrderList(value: unknown): value is AdminOrder[] {
  return (
    Array.isArray(value) &&
    value.every(
      (item) =>
        typeof item === "object" &&
        item !== null &&
        typeof (item as { id?: unknown }).id === "number",
    )
  );
}

/**
 * 주문 목록 응답(`AdminOrderPage` 또는 레거시 배열)에서 최근 주문 배열을 추출한다.
 *
 * 응답 형식이 예상과 다르면 빈 목록으로 추측하지 않고 `null`을 반환해
 * 호출부가 「조회 실패」 상태를 정확히 노출하게 한다.
 *
 * @author leedohyun
 * @since 2026-12-24
 * @see {@link https://github.com/lee-dohyun/admin.front/issues/122}
 */
export function parseRecentOrders(data: unknown): AdminOrder[] | null {
  if (isAdminOrderList(data)) {
    return data.slice(0, RECENT_ORDERS_LIMIT);
  }
  if (data && typeof data === "object") {
    const content = (data as { content?: unknown }).content;
    if (isAdminOrderList(content)) {
      return content.slice(0, RECENT_ORDERS_LIMIT);
    }
  }
  return null;
}

/**
 * 주문 권한이 있는 직원에 한해 최근 주문 5건을 서버에서 조회한다.
 *
 * 주문 권한이 없으면 `order-api`를 호출하지 않고 `null`을 반환한다.
 * 백엔드 오류·타임아웃·응답 형식 불일치는 빈 배열로 바꾸지 않고 `{ status: "error" }`로 반환한다.
 *
 * @author leedohyun
 * @since 2026-12-24
 * @see {@link https://github.com/lee-dohyun/admin.front/issues/122}
 */
export async function loadRecentOrders(
  userRoles: Role[] | undefined,
  userAttributes: Record<string, string | string[]> | undefined,
  token: string,
  fetchImpl: typeof fetch = fetch,
): Promise<RecentOrdersResult | null> {
  if (!canViewRecentOrders(userRoles, userAttributes)) {
    return null;
  }

  const url = `${ORDER_API_URL}/api/orders?page=0&size=${RECENT_ORDERS_LIMIT}`;
  try {
    const signal =
      typeof AbortSignal !== "undefined" && typeof AbortSignal.timeout === "function"
        ? AbortSignal.timeout(DASHBOARD_FETCH_TIMEOUT_MS)
        : undefined;
    const res = await fetchImpl(url, {
      headers: adminHeaders(token),
      cache: "no-store",
      signal,
    });
    if (!res.ok) {
      return { status: "error" };
    }
    const orders = parseRecentOrders(await res.json());
    if (orders === null) {
      return { status: "error" };
    }
    return { status: "ok", orders };
  } catch {
    return { status: "error" };
  }
}

/**
 * 대기 큐 위젯(`kind === "queue"`)을 `@posselect/ui` `AdminWorkQueue` 항목으로 변환한다.
 *
 * `kind === "total"`(전체 등록 상품 등)은 대기 업무가 아니므로 제외해
 * 전체 건수가 처리 대기 건수로 오인되지 않게 한다. 조회 실패는 `count: null`로 유지한다.
 *
 * @author leedohyun
 * @since 2026-12-24
 * @see {@link https://github.com/lee-dohyun/admin.front/issues/122}
 */
export function toAdminWorkItems(widgets: DashboardWidgetState[]): AdminWorkItem[] {
  return widgets
    .filter((widget) => widget.kind === "queue")
    .map((widget) => ({
      id: widget.id,
      label: widget.title,
      description: widget.description,
      href: widget.href,
      count: widget.result.status === "ok" ? widget.result.count : null,
    }));
}
