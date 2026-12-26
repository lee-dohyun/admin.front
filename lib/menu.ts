export type Role = string;

/**
 * 사이드바 메뉴에 표시할 아이콘 식별자.
 *
 * `lib/menu.ts`는 `proxy.ts`에서도 import되므로 React/SVG를 직접 넣지 않고
 * 문자열 키만 두고 실제 SVG는 `components/AdminChrome.tsx`에서 매핑한다.
 */
export type AdminMenuIconKey =
  | "home"
  | "orders"
  | "claims"
  | "products"
  | "submissions"
  | "categories"
  | "reviews"
  | "questions"
  | "inventory"
  | "sellers"
  | "businessInquiries"
  | "members"
  | "memberGrades"
  | "inquiries"
  | "banners"
  | "notices"
  | "faqs"
  | "auditLogs"
  | "staffSignups"
  | "guides";

export interface AdminNavGroupItem {
  title: string;
  href: string;
  exact?: boolean;
  iconKey: AdminMenuIconKey;
  count?: number;
}

export interface AdminNavGroup {
  title?: string;
  items: AdminNavGroupItem[];
}

/**
 * 왼쪽 메뉴의 업무 묶음 표시 순서(스토리북 `adminFixtures.tsx` 기준).
 * `undefined`는 묶음 제목 없이 맨 위에 두는 항목(`운영 홈`)이다.
 */
export const ADMIN_SECTION_ORDER: readonly (string | undefined)[] = [
  undefined,
  "주문",
  "상품",
  "판매자",
  "회원·고객지원",
  "콘텐츠",
  "시스템",
];

export interface MenuItem {
  title: string;
  href: string;
  /** 표시 전용 메타데이터: 사이드바 업무 묶음 이름. 권한 판정에는 쓰지 않는다. */
  section?: string;
  /** 표시 전용 메타데이터: 사이드바 아이콘 키. 권한 판정에는 쓰지 않는다. */
  iconKey?: AdminMenuIconKey;
  /** 표시 전용 메타데이터: 대기 건수 배지에 연결할 `DASHBOARD_WIDGETS` ID. */
  queueWidgetId?: string;
  /**
   * `true`면 `pathname === href`일 때만 매칭하고 하위 경로 접두사 매칭을 막는다.
   *
   * `/admin`처럼 모든 관리자 경로의 공통 루트가 되는 메뉴에 접두사 매칭을 쓰면
   * `/admin/<미등록>`까지 매칭되어 deny-by-default 원칙이 무력화된다(admin.front#107).
   */
  exactMatch?: boolean;
  /**
   * 이 메뉴가 관장하는 API 경로 접두사.
   *
   * 미들웨어의 인가 판정은 화면 경로(`href`)와 이 목록을 **함께** 본다. 화면에만 역할 검사를
   * 걸고 그 화면이 호출하는 API를 비워 두면, API를 직접 호출해 우회할 수 있기 때문이다.
   * 새 관리 API를 추가하면 반드시 여기에도 등록해야 한다 — 등록하지 않은 경로는
   * `resolveAccess`가 매칭하지 못하고, 미들웨어는 그런 경로를 **거부**한다.
   */
  apiPrefixes?: string[];
  /**
   * 이 메뉴와 `apiPrefixes`에 접근할 수 있는 역할. **선택 항목이 아니다.**
   *
   * `hasPermission`은 목록이 비어 있으면 `true`를 반환한다 — 즉 역할을 적지 않은 항목은
   * 인증된 staff 전원에게 열린다. 규칙을 아예 등록하지 않으면 거부되는 것과 정반대 결과라
   * 리뷰에서 눈치채기 어렵다. 그래서 타입 단계에서 누락을 막는다.
   * 전원 공개가 실제 의도라면 `[]`를 명시적으로 적어 의도를 드러낼 것.
   */
  requiredRoles: Role[];
  requiredAttributes?: Record<string, string | string[]>;
  children?: MenuItem[];
}

export const adminMenus: MenuItem[] = [
  {
    // 인증된 모든 staff 직원의 기본 진입점(admin.front#107).
    // `exactMatch: true`를 빼면 `/admin/<미등록>`까지 이 규칙에 걸려 deny-by-default가 무력화된다.
    // `apiPrefixes`를 두지 않아 기존 하위 API의 역할 제한은 그대로 유지된다.
    title: "운영 홈",
    href: "/admin",
    iconKey: "home",
    exactMatch: true,
    requiredRoles: [],
  },
  {
    title: "상품 관리",
    href: "/admin/products",
    section: "상품",
    iconKey: "products",
    apiPrefixes: ["/api/admin/products", "/api/admin/upload"],
    requiredRoles: ["PRODUCT_MANAGER", "SYSTEM_ADMIN"],
  },
  {
    // 파트너가 제출한 상품 심사(admin.front#47). 승인하면 상품이 즉시 LIVE(쇼핑몰 노출)가 된다.
    // product.api AdminAuthInterceptor 도 /api/submissions 에 PRODUCT_MANAGER 를 요구한다 — 한쪽만 고치면 판정이 갈린다.
    title: "상품 검수",
    href: "/admin/submissions",
    section: "상품",
    iconKey: "submissions",
    queueWidgetId: "pending-submissions",
    apiPrefixes: ["/api/admin/submissions"],
    requiredRoles: ["PRODUCT_MANAGER", "SYSTEM_ADMIN"],
  },
  {
    // 입점 심사·판매자 관리·파트너 계정 발급(admin.front#23). PARTNER 는 staff realm 의 "입점 담당 직원" 역할이다
    // (외부 파트너 계정이 아니다 — Glossary §8-1). product.api AdminAuthInterceptor 도 /api/sellers 에 PARTNER 를 요구한다.
    title: "판매자 관리",
    href: "/admin/sellers",
    section: "판매자",
    iconKey: "sellers",
    queueWidgetId: "pending-sellers",
    apiPrefixes: ["/api/admin/sellers"],
    requiredRoles: ["PARTNER", "SYSTEM_ADMIN"],
  },
  {
    // 비로그인 방문자의 입점·광고 문의(gateway#412). 입점 담당(PARTNER)이 본다.
    // auth.api AdminAuthInterceptor 도 /api/admin/business-inquiries 에 같은 두 역할을 요구한다.
    title: "입점·광고 문의",
    href: "/admin/business-inquiries",
    section: "판매자",
    iconKey: "businessInquiries",
    queueWidgetId: "received-business-inquiries",
    apiPrefixes: ["/api/admin/business-inquiries"],
    requiredRoles: ["PARTNER", "SYSTEM_ADMIN"],
  },
  {
    title: "카테고리 관리",
    href: "/admin/categories",
    section: "상품",
    iconKey: "categories",
    apiPrefixes: ["/api/admin/categories"],
    requiredRoles: ["PRODUCT_MANAGER", "SYSTEM_ADMIN"],
  },
  {
    // 상품 리뷰 모더레이션(gateway#333). 신고 누적·부적절 리뷰 숨김/숨김 해제.
    // product.api AdminAuthInterceptor 도 /api/admin/reviews 에 PRODUCT_MANAGER 를 요구한다.
    title: "리뷰 관리",
    href: "/admin/reviews",
    section: "상품",
    iconKey: "reviews",
    queueWidgetId: "reported-reviews",
    apiPrefixes: ["/api/admin/reviews"],
    requiredRoles: ["PRODUCT_MANAGER", "SYSTEM_ADMIN"],
  },
  {
    // 상품별 고객↔판매자/관리자 Q&A 게시판 관리(gateway#461).
    title: "상품 Q&A",
    href: "/admin/questions",
    section: "상품",
    iconKey: "questions",
    queueWidgetId: "open-questions",
    apiPrefixes: ["/api/admin/questions"],
    requiredRoles: ["PRODUCT_MANAGER", "SYSTEM_ADMIN"],
  },
  {
    // 재고 입출고·차감·복원 변동 이력(gateway#464).
    title: "재고 이력",
    href: "/admin/inventory",
    section: "상품",
    iconKey: "inventory",
    apiPrefixes: ["/api/admin/inventory"],
    requiredRoles: ["PRODUCT_MANAGER", "SYSTEM_ADMIN"],
  },
  {
    // 메인 페이지 프로모션 배너(gateway#415). 이미지 업로드는 「상품 관리」의 /api/admin/upload 를 같이 쓴다(역할이 같다).
    // product.api AdminAuthInterceptor 도 /api/admin/banners 에 조회까지 PRODUCT_MANAGER 를 요구한다.
    title: "배너 관리",
    href: "/admin/banners",
    section: "콘텐츠",
    iconKey: "banners",
    apiPrefixes: ["/api/admin/banners"],
    requiredRoles: ["PRODUCT_MANAGER", "SYSTEM_ADMIN"],
  },
  {
    title: "주문 관리",
    href: "/admin/orders",
    section: "주문",
    iconKey: "orders",
    queueWidgetId: "pending-orders",
    apiPrefixes: ["/api/admin/orders"],
    requiredRoles: ["ORDER_MANAGER", "SYSTEM_ADMIN"],
    children: [
      {
        // 고객 취소·반품 신청 검토(gateway#320). 승인이 곧 환불이라 주문 관리와 같은 역할만 연다.
        title: "취소·반품 신청",
        href: "/admin/orders/claims",
        section: "주문",
        iconKey: "claims",
        queueWidgetId: "pending-claims",
        apiPrefixes: ["/api/admin/orders/claims"],
        requiredRoles: ["ORDER_MANAGER", "SYSTEM_ADMIN"],
      },
    ],
  },
  {
    // 회원 삭제는 개인정보 파기라 되돌릴 수 없다. 상품/주문보다 좁게 연다.
    // auth.api 의 AdminAuthInterceptor 도 같은 두 역할을 요구한다 — 한쪽만 고치면 판정이 갈린다.
    title: "회원 관리",
    href: "/admin/members",
    section: "회원·고객지원",
    iconKey: "members",
    apiPrefixes: ["/api/admin/members"],
    requiredRoles: ["MEMBER_MANAGER", "SYSTEM_ADMIN"],
  },
  {
    // 등급 정책(기준액·할인율) 관리(gateway#80). 할인율은 주문 금액에 바로 반영되는 금전적 혜택이다.
    // 회원별 등급 수동 조정은 「회원 관리」 화면에 있고 /api/admin/members/{sub}/grade 라 위 규칙을 탄다.
    // auth.api AdminAuthInterceptor 도 /api/admin/member-grades 에 같은 두 역할을 요구한다.
    title: "등급 관리",
    href: "/admin/member-grades",
    section: "회원·고객지원",
    iconKey: "memberGrades",
    apiPrefixes: ["/api/admin/member-grades"],
    requiredRoles: ["MEMBER_MANAGER", "SYSTEM_ADMIN"],
  },
  {
    // 1:1 고객 문의 조회·답변(gateway#335).
    // auth.api AdminAuthInterceptor 도 /api/admin/inquiries 에 MEMBER_MANAGER / SYSTEM_ADMIN 을 요구한다.
    title: "1:1 문의 관리",
    href: "/admin/inquiries",
    section: "회원·고객지원",
    iconKey: "inquiries",
    queueWidgetId: "open-inquiries",
    apiPrefixes: ["/api/admin/inquiries"],
    requiredRoles: ["MEMBER_MANAGER", "SYSTEM_ADMIN"],
  },
  {
    // 직원 가입 신청 심사와 역할 지정(gateway#434). 권한을 주는 일이라 SYSTEM_ADMIN 만 연다.
    // auth.api AdminAuthInterceptor 도 /api/admin/staff-signups 에 SYSTEM_ADMIN 만 허용한다.
    title: "직원 가입 신청",
    href: "/admin/staff-signups",
    section: "시스템",
    iconKey: "staffSignups",
    apiPrefixes: ["/api/admin/staff-signups"],
    requiredRoles: ["SYSTEM_ADMIN"],
  },
  {
    // 직원·파트너 행위와 개인정보 조회 기록(gateway#416). 기록 대상인 담당자 역할에는 열지 않는다.
    // auth.api·product.api·order.api 도 /api/admin/audit-logs 에 SYSTEM_ADMIN 만 허용한다.
    title: "감사 기록",
    href: "/admin/audit-logs",
    section: "시스템",
    iconKey: "auditLogs",
    apiPrefixes: ["/api/admin/audit-logs"],
    requiredRoles: ["SYSTEM_ADMIN"],
  },
  {
    // 쇼핑몰 공지사항·FAQ 글 관리(gateway#417).
    // auth.api AdminAuthInterceptor 도 /api/admin/notices, /api/admin/faqs 에 같은 두 역할을 요구한다.
    title: "공지사항 관리",
    href: "/admin/notices",
    section: "콘텐츠",
    iconKey: "notices",
    apiPrefixes: ["/api/admin/notices"],
    requiredRoles: ["MEMBER_MANAGER", "SYSTEM_ADMIN"],
  },
  {
    title: "FAQ 관리",
    href: "/admin/faqs",
    section: "콘텐츠",
    iconKey: "faqs",
    apiPrefixes: ["/api/admin/faqs"],
    requiredRoles: ["MEMBER_MANAGER", "SYSTEM_ADMIN"],
  },
  {
    // 직원용 사용 설명서(gateway#439). 운영 홈과 동일하게 인증된 staff 전원에게 연다.
    // 백엔드 API 를 호출하지 않으므로 apiPrefixes 는 두지 않는다.
    title: "사용 설명서",
    href: "/admin/guides",
    section: "시스템",
    iconKey: "guides",
    requiredRoles: [],
  },
];

/**
 * [경로 접두사 매칭]
 * 경로가 접두사와 같거나, 접두사의 하위 경로인지 판정한다.
 *
 * 단순 `startsWith`를 쓰지 않는 이유: `"/admin/products-secret".startsWith("/admin/products")`가
 * `true`가 되어, 이름이 비슷할 뿐인 별개 경로가 남의 권한 규칙을 물려받는다.
 * 세그먼트 경계(`/`)까지 확인해야 한다.
 */
function matchesPrefix(pathname: string, prefix: string): boolean {
  return pathname === prefix || pathname.startsWith(prefix + "/");
}

/**
 * [접근 정책 해석]
 * 경로에 적용할 메뉴 항목(= 역할/속성 규칙)을 찾는다. 화면 경로와 API 경로를 모두 본다.
 *
 * 반환값이 `undefined`이면 **규칙이 정의되지 않은 경로**라는 뜻이며, 호출부는 이를
 * 통과가 아니라 거부로 처리해야 한다(deny-by-default). 규칙 없는 경로를 통과시키면
 * 새 화면이나 새 API를 추가할 때마다 조용히 무방비 상태가 된다.
 */
export function resolveAccess(menus: MenuItem[], pathname: string): MenuItem | undefined {
  for (const menu of menus) {
    // 자식이 더 구체적인 규칙을 가질 수 있으므로 자식을 먼저 본다.
    if (menu.children) {
      const found = resolveAccess(menu.children, pathname);
      if (found) return found;
    }
    const matchesHref = menu.exactMatch
      ? pathname === menu.href
      : matchesPrefix(pathname, menu.href);
    if (matchesHref) return menu;
    if (menu.apiPrefixes?.some((prefix) => matchesPrefix(pathname, prefix))) return menu;
  }
  return undefined;
}

/**
 * [권한 검사 로직]
 * 요구되는 권한 목록 중 하나라도 보유하고 있는지 검사합니다.
 * Role-Based Access Control(RBAC) 체계에서 인가되지 않은 라우트 접근을 막고, 
 * 네비게이션 항목을 숨김 처리하기 위한 목적으로 사용됩니다.
 * 
 * @param requiredRoles 메뉴에 필요한 역할 목록
 * @param userRoles 사용자가 보유한 역할 목록
 * @param requiredAttributes 메뉴에 필요한 속성 조건 (ABAC)
 * @param userAttributes 사용자가 보유한 속성 목록 (ABAC)
 */
export function hasPermission(
  requiredRoles?: Role[], 
  userRoles?: Role[],
  requiredAttributes?: Record<string, string | string[]>,
  userAttributes?: Record<string, string | string[]>
): boolean {
  // 1. RBAC 검사
  if (requiredRoles && requiredRoles.length > 0) {
    if (!userRoles || userRoles.length === 0) return false;
    const hasRole = requiredRoles.some((role) => userRoles.includes(role));
    if (!hasRole) return false;
  }

  // 2. ABAC 검사
  if (requiredAttributes && Object.keys(requiredAttributes).length > 0) {
    if (!userAttributes) return false;

    for (const [key, expectedValue] of Object.entries(requiredAttributes)) {
      const userValue = userAttributes[key];
      if (userValue === undefined) return false;

      const expectedArr = Array.isArray(expectedValue) ? expectedValue : [expectedValue];
      const userArr = Array.isArray(userValue) ? userValue : [userValue];

      const hasMatch = expectedArr.some(val => userArr.includes(val));
      if (!hasMatch) return false;
    }
  }

  return true;
}

/**
 * [동적 메뉴 렌더링 필터]
 * 전체 메뉴 트리에서 사용자의 권한에 부합하는 메뉴만 필터링합니다.
 * 클라이언트 단에서 접근 불가한 메뉴를 노출하지 않기 위해(보안 및 UX 목적) 사용됩니다.
 * 
 * @param menus 전체 메뉴 트리
 * @param userRoles 사용자 보유 역할 목록
 * @param userAttributes 사용자 보유 속성 목록 (ABAC)
 */
export function filterMenus(
  menus: MenuItem[], 
  userRoles?: Role[],
  userAttributes?: Record<string, string | string[]>
): MenuItem[] {
  return menus
    .filter((menu) => hasPermission(menu.requiredRoles, userRoles, menu.requiredAttributes, userAttributes))
    .map((menu) => {
      if (menu.children && menu.children.length > 0) {
        return {
          ...menu,
          children: filterMenus(menu.children, userRoles, userAttributes),
        };
      }
      return menu;
    });
}

function flattenMenus(menus: MenuItem[]): MenuItem[] {
  const result: MenuItem[] = [];
  for (const menu of menus) {
    result.push(menu);
    if (menu.children && menu.children.length > 0) {
      result.push(...flattenMenus(menu.children));
    }
  }
  return result;
}

function toAdminNavGroupItem(
  menu: MenuItem,
  queueCounts: Record<string, number>
): AdminNavGroupItem {
  const widgetId = menu.queueWidgetId;
  const rawCount =
    widgetId && Object.hasOwn(queueCounts, widgetId)
      ? queueCounts[widgetId]
      : undefined;
  const count =
    typeof rawCount === "number" && Number.isFinite(rawCount) && rawCount > 0
      ? rawCount
      : undefined;

  return {
    title: menu.title,
    href: menu.href,
    exact: menu.exactMatch || undefined,
    iconKey: menu.iconKey ?? "home",
    count,
  };
}

/**
 * [사이드바 메뉴 묶음 생성]
 * 권한으로 걸러진 `MenuItem` 목록을 업무 묶음(`ADMIN_SECTION_ORDER`) 순으로 정리한다.
 *
 * 자식 메뉴(`취소·반품 신청` 등)는 RBAC 트리를 건드리지 않고 여기서만 평탄화해
 * 왼쪽 메뉴에 나란히 노출한다. 빈 묶음은 제외하고, `queueCounts`에 없는 항목(조회 실패
 * 또는 미지원)은 숫자를 비워 실패를 0건으로 오인하지 않게 한다.
 */
export function buildAdminNavSections(
  menus: MenuItem[],
  queueCounts: Record<string, number> = {}
): AdminNavGroup[] {
  const groups = new Map<string | undefined, AdminNavGroupItem[]>();

  for (const menu of flattenMenus(menus)) {
    const item = toAdminNavGroupItem(menu, queueCounts);
    const list = groups.get(menu.section) ?? [];
    list.push(item);
    groups.set(menu.section, list);
  }

  const extraKeys = [...groups.keys()].filter(
    (key) => !ADMIN_SECTION_ORDER.includes(key)
  );
  return [...ADMIN_SECTION_ORDER, ...extraKeys]
    .map((key) => ({ title: key, items: groups.get(key) ?? [] }))
    .filter((section) => section.items.length > 0);
}
