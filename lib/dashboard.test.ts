import { describe, expect, it, vi } from "vitest";
import { AUTH_API_URL, ORDER_API_URL, PRODUCT_API_URL } from "./backend";
import {
  DASHBOARD_WIDGETS,
  getPermittedWidgets,
  getQuickLinks,
  getStaffRoleLabels,
  loadDashboardData,
  parseArrayLength,
  parseOrderPageTotal,
  parseTotalCountHeader,
} from "./dashboard";
import { adminMenus, resolveAccess } from "./menu";

type FetchInput = string | URL | Request;

describe("lib/dashboard — 역할별 운영 홈 필터링 및 지표 파싱 (admin.front#107)", () => {
  describe("getStaffRoleLabels", () => {
    it("Keycloak 기본 역할은 제외하고 PosSelect 직원 역할만 한국어 라벨로 변환한다", () => {
      expect(
        getStaffRoleLabels([
          "default-roles-staff",
          "offline_access",
          "uma_authorization",
          "ORDER_MANAGER",
          "MEMBER_MANAGER",
          "ORDER_MANAGER",
        ]),
      ).toEqual(["주문 담당", "회원 담당"]);
    });

    it("역할이 없거나 미등록 역할만 있으면 빈 배열을 반환한다", () => {
      expect(getStaffRoleLabels(undefined)).toEqual([]);
      expect(getStaffRoleLabels([])).toEqual([]);
      expect(getStaffRoleLabels(["default-roles-staff"])).toEqual([]);
    });
  });

  describe("getPermittedWidgets & RBAC 일관성", () => {
    it("모든 대시보드 위젯의 requiredRoles는 연결된 adminMenus 경로 규칙과 일치한다", () => {
      for (const widget of DASHBOARD_WIDGETS) {
        const pathname = widget.href.split("?")[0];
        const menuRule = resolveAccess(adminMenus, pathname);
        expect(menuRule, `${widget.id} (${pathname}) must match a menu rule`).toBeDefined();
        expect(widget.requiredRoles).toEqual(menuRule!.requiredRoles);
      }
    });

    it("ORDER_MANAGER는 주문·클레임 위젯만 본다", () => {
      expect(getPermittedWidgets(["ORDER_MANAGER"]).map((w) => w.id)).toEqual([
        "pending-orders",
        "pending-claims",
      ]);
    });

    it("MEMBER_MANAGER는 미답변 1:1 문의 위젯만 본다", () => {
      expect(getPermittedWidgets(["MEMBER_MANAGER"]).map((w) => w.id)).toEqual([
        "open-inquiries",
      ]);
    });

    it("PRODUCT_MANAGER는 상품 검수·신고 리뷰·전체 상품 위젯만 본다", () => {
      expect(getPermittedWidgets(["PRODUCT_MANAGER"]).map((w) => w.id)).toEqual([
        "pending-submissions",
        "reported-reviews",
        "total-products",
      ]);
    });

    it("PARTNER는 입점 심사·심사 중 판매자 위젯만 본다", () => {
      expect(getPermittedWidgets(["PARTNER"]).map((w) => w.id)).toEqual([
        "pending-sellers",
        "reviewing-sellers",
      ]);
    });

    it("SYSTEM_ADMIN은 전체 위젯을 본다", () => {
      expect(getPermittedWidgets(["SYSTEM_ADMIN"])).toHaveLength(DASHBOARD_WIDGETS.length);
    });

    it("운영 역할이 없는 직원은 위젯이 0개다", () => {
      expect(getPermittedWidgets([])).toEqual([]);
      expect(getPermittedWidgets(["default-roles-staff"])).toEqual([]);
    });
  });

  describe("getQuickLinks", () => {
    it("운영 홈(/admin) 자신은 제외하고 하위 자식 메뉴까지 평탄화해 반환한다", () => {
      const links = getQuickLinks(["ORDER_MANAGER"]);
      expect(links.map((l) => l.href)).toEqual(["/admin/orders", "/admin/orders/claims"]);
    });

    it("역할별로 접근 가능한 메뉴만 반환한다", () => {
      expect(getQuickLinks(["MEMBER_MANAGER"]).map((l) => l.href)).toEqual([
        "/admin/members",
        "/admin/member-grades",
        "/admin/inquiries",
        "/admin/notices",
        "/admin/faqs",
      ]);
      expect(getQuickLinks(["PARTNER"]).map((l) => l.href)).toEqual([
        "/admin/sellers",
        "/admin/business-inquiries",
      ]);
      expect(getQuickLinks(["PRODUCT_MANAGER"]).map((l) => l.href)).toEqual([
        "/admin/products",
        "/admin/submissions",
        "/admin/categories",
        "/admin/reviews",
        "/admin/banners",
      ]);
      expect(getQuickLinks([])).toEqual([]);
    });

    it("SYSTEM_ADMIN의 모든 운영 메뉴 바로가기에 설명 문구가 비어 있지 않다", () => {
      const links = getQuickLinks(["SYSTEM_ADMIN"]);
      expect(links.length).toBeGreaterThan(0);
      for (const link of links) {
        expect(link.description.length, `${link.href} description`).toBeGreaterThan(0);
      }
    });
  });

  describe("응답 파서 (추측 금지 — 잘못된 값은 null)", () => {
    it("parseTotalCountHeader는 음이 아닌 정수 문자열만 숫자로 반환한다", () => {
      expect(parseTotalCountHeader(new Response("[]", { headers: { "X-Total-Count": "0" } }))).toBe(0);
      expect(parseTotalCountHeader(new Response("[]", { headers: { "X-Total-Count": "42" } }))).toBe(42);
      expect(parseTotalCountHeader(new Response("[]"))).toBeNull();
      expect(parseTotalCountHeader(new Response("[]", { headers: { "X-Total-Count": "-1" } }))).toBeNull();
      expect(parseTotalCountHeader(new Response("[]", { headers: { "X-Total-Count": "abc" } }))).toBeNull();
    });

    it("parseOrderPageTotal은 totalElements 정수 또는 배열 길이를 반환하고 잘못된 구조는 null을 반환한다", () => {
      expect(parseOrderPageTotal({ content: [], page: 0, size: 1, totalElements: 9, totalPages: 9 })).toBe(9);
      expect(parseOrderPageTotal([{ id: 1 }, { id: 2 }])).toBe(2);
      expect(parseOrderPageTotal({ content: [] })).toBeNull();
      expect(parseOrderPageTotal({ totalElements: -5 })).toBeNull();
      expect(parseOrderPageTotal(null)).toBeNull();
    });

    it("parseArrayLength는 배열만 길이를 반환하고 비배열은 null을 반환한다", () => {
      expect(parseArrayLength([])).toBe(0);
      expect(parseArrayLength([{ id: 1 }])).toBe(1);
      expect(parseArrayLength({ items: [] })).toBeNull();
      expect(parseArrayLength(null)).toBeNull();
    });
  });

  describe("loadDashboardData — 권한 있는 백엔드만 호출하고 실패는 추측하지 않는다", () => {
    it("ORDER_MANAGER는 order-api만 호출하고 product-api·auth-api는 절대 호출하지 않는다", async () => {
      const fetchMock = vi.fn(async (input: FetchInput) => {
        const url = String(input);
        if (url === `${ORDER_API_URL}/api/orders?status=PAID&page=0&size=1`) {
          return new Response(
            JSON.stringify({ content: [], page: 0, size: 1, totalElements: 4, totalPages: 4 }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          );
        }
        if (url === `${ORDER_API_URL}/api/orders/claims?status=REQUESTED`) {
          return new Response(JSON.stringify([{ id: 10 }, { id: 11 }]), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        }
        throw new Error(`unexpected fetch: ${url}`);
      }) as unknown as typeof fetch;

      const widgets = await loadDashboardData(["ORDER_MANAGER"], undefined, "staff-jwt", fetchMock);

      expect(fetchMock).toHaveBeenCalledTimes(2);
      const calledUrls = vi.mocked(fetchMock).mock.calls.map(([u]) => String(u));
      expect(calledUrls).toEqual([
        `${ORDER_API_URL}/api/orders?status=PAID&page=0&size=1`,
        `${ORDER_API_URL}/api/orders/claims?status=REQUESTED`,
      ]);
      expect(calledUrls.every((u) => !u.startsWith(PRODUCT_API_URL) && !u.startsWith(AUTH_API_URL))).toBe(true);

      const firstInit = vi.mocked(fetchMock).mock.calls[0][1];
      expect(firstInit?.cache).toBe("no-store");
      expect((firstInit?.headers as Record<string, string>)?.Authorization).toBe("Bearer staff-jwt");

      expect(widgets.map((w) => [w.id, w.result])).toEqual([
        ["pending-orders", { status: "ok", count: 4 }],
        ["pending-claims", { status: "ok", count: 2 }],
      ]);
    });

    it("MEMBER_MANAGER는 auth-api 1:1 문의 엔드포인트만 호출한다", async () => {
      const fetchMock = vi.fn(async (input: FetchInput) => {
        const url = String(input);
        expect(url).toBe(`${AUTH_API_URL}/api/admin/inquiries?status=OPEN&page=0&size=1`);
        return new Response("[]", {
          status: 200,
          headers: { "Content-Type": "application/json", "X-Total-Count": "3" },
        });
      }) as unknown as typeof fetch;

      const widgets = await loadDashboardData(["MEMBER_MANAGER"], undefined, "staff-jwt", fetchMock);
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(widgets).toHaveLength(1);
      expect(widgets[0].result).toEqual({ status: "ok", count: 3 });
    });

    it("일부 백엔드 호출이 실패(500 또는 네트워크 오류)해도 다른 카드는 정상 표시되고 실패 카드는 error로 남는다", async () => {
      const fetchMock = vi.fn(async (input: FetchInput) => {
        const url = String(input);
        if (url.includes("/api/submissions")) {
          return new Response(JSON.stringify([{ id: 1 }]), { status: 200 });
        }
        if (url.includes("/api/admin/reviews")) {
          return new Response("upstream error", { status: 500 });
        }
        if (url.includes("/api/products/manage")) {
          throw new Error("ECONNREFUSED");
        }
        throw new Error(`unexpected fetch: ${url}`);
      }) as unknown as typeof fetch;

      const widgets = await loadDashboardData(["PRODUCT_MANAGER"], undefined, "staff-jwt", fetchMock);
      expect(widgets.map((w) => [w.id, w.result])).toEqual([
        ["pending-submissions", { status: "ok", count: 1 }],
        ["reported-reviews", { status: "error" }],
        ["total-products", { status: "error" }],
      ]);
    });

    it("역할이 없는 직원은 백엔드 API를 한 번도 호출하지 않는다", async () => {
      const fetchMock = vi.fn() as unknown as typeof fetch;
      const widgets = await loadDashboardData([], undefined, "staff-jwt", fetchMock);

      expect(widgets).toEqual([]);
      expect(fetchMock).not.toHaveBeenCalled();
    });
  });
});
