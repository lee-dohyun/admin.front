import { describe, expect, it, vi } from "vitest";
import { AUTH_API_URL, ORDER_API_URL, PRODUCT_API_URL } from "./backend";
import {
  DASHBOARD_WIDGETS,
  RECENT_ORDERS_REQUIRED_ROLES,
  canViewRecentOrders,
  getPermittedWidgets,
  getQuickLinks,
  getStaffRoleLabels,
  loadDashboardData,
  loadRecentOrders,
  parseArrayLength,
  parseOrderPageTotal,
  parseRecentOrders,
  parseTotalCountHeader,
  toAdminWorkItems,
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

    it("PRODUCT_MANAGER는 상품 검수·신고 리뷰·상품 Q&A·재고 부족·전체 상품 위젯만 본다", () => {
      expect(getPermittedWidgets(["PRODUCT_MANAGER"]).map((w) => w.id)).toEqual([
        "pending-submissions",
        "reported-reviews",
        "open-questions",
        "low-stock-products",
        "total-products",
      ]);
    });

    it("PARTNER는 입점 심사·심사 중 판매자·접수된 입점·광고 문의 위젯만 본다", () => {
      expect(getPermittedWidgets(["PARTNER"]).map((w) => w.id)).toEqual([
        "pending-sellers",
        "reviewing-sellers",
        "received-business-inquiries",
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
        "/admin/questions",
        "/admin/inventory",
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

    it("PARTNER는 product-api 판매자 엔드포인트와 auth-api 접수 입점·광고 문의 엔드포인트를 호출한다 (#142)", async () => {
      const fetchMock = vi.fn(async (input: FetchInput) => {
        const url = String(input);
        if (url === `${PRODUCT_API_URL}/api/sellers?status=SUBMITTED`) {
          return new Response(JSON.stringify([{ id: 1 }]), { status: 200 });
        }
        if (url === `${PRODUCT_API_URL}/api/sellers?status=IN_REVIEW`) {
          return new Response(JSON.stringify([]), { status: 200 });
        }
        if (url === `${AUTH_API_URL}/api/admin/business-inquiries?status=RECEIVED&page=0&size=1`) {
          return new Response("[]", {
            status: 200,
            headers: { "Content-Type": "application/json", "X-Total-Count": "5" },
          });
        }
        throw new Error(`unexpected fetch: ${url}`);
      }) as unknown as typeof fetch;

      const widgets = await loadDashboardData(["PARTNER"], undefined, "staff-jwt", fetchMock);
      expect(widgets.map((w) => [w.id, w.result])).toEqual([
        ["pending-sellers", { status: "ok", count: 1 }],
        ["reviewing-sellers", { status: "ok", count: 0 }],
        ["received-business-inquiries", { status: "ok", count: 5 }],
      ]);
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
        if (url.includes("/api/admin/questions")) {
          return new Response("[]", { status: 200, headers: { "X-Total-Count": "2" } });
        }
        if (url.includes("stockFilter=LOW_OR_OUT")) {
          return new Response("[]", { status: 200, headers: { "X-Total-Count": "4" } });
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
        ["open-questions", { status: "ok", count: 2 }],
        ["low-stock-products", { status: "ok", count: 4 }],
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

  describe("최근 주문 조회 및 AdminWorkQueue 변환 (admin.front#122)", () => {
    const sampleOrder = (id: number) => ({
      id,
      customerEmail: `user${id}@example.com`,
      ordererName: `주문자${id}`,
      ordererPhone: "010-0000-0000",
      status: "PAID",
      totalPrice: 10000 * id,
      itemCount: 1,
      createdAt: "2026-12-22T05:32:00",
    });

    it("RECENT_ORDERS_REQUIRED_ROLES는 /admin/orders 메뉴 규칙과 일치한다", () => {
      const menuRule = resolveAccess(adminMenus, "/admin/orders");
      expect(menuRule).toBeDefined();
      expect(RECENT_ORDERS_REQUIRED_ROLES).toEqual(menuRule!.requiredRoles);
    });

    it("canViewRecentOrders는 ORDER_MANAGER와 SYSTEM_ADMIN만 허용한다", () => {
      expect(canViewRecentOrders(["ORDER_MANAGER"])).toBe(true);
      expect(canViewRecentOrders(["SYSTEM_ADMIN"])).toBe(true);
      expect(canViewRecentOrders(["PRODUCT_MANAGER"])).toBe(false);
      expect(canViewRecentOrders(["MEMBER_MANAGER"])).toBe(false);
      expect(canViewRecentOrders(["PARTNER"])).toBe(false);
      expect(canViewRecentOrders([])).toBe(false);
      expect(canViewRecentOrders(undefined)).toBe(false);
    });

    it("parseRecentOrders는 페이지 객체·배열에서 최대 5건만 추출하고 잘못된 형식은 null을 반환한다", () => {
      const sixOrders = [1, 2, 3, 4, 5, 6].map(sampleOrder);
      expect(
        parseRecentOrders({ content: sixOrders, page: 0, size: 5, totalElements: 6, totalPages: 2 }),
      ).toHaveLength(5);
      expect(parseRecentOrders(sixOrders)).toHaveLength(5);
      expect(parseRecentOrders({ content: [] })).toEqual([]);
      expect(parseRecentOrders({ items: [] })).toBeNull();
      expect(parseRecentOrders({ content: [{ notOrder: true }] })).toBeNull();
      expect(parseRecentOrders(null)).toBeNull();
    });

    it("loadRecentOrders는 권한이 없으면 API를 호출하지 않고 null을 반환한다", async () => {
      const fetchMock = vi.fn() as unknown as typeof fetch;
      const result = await loadRecentOrders(["PRODUCT_MANAGER"], undefined, "staff-jwt", fetchMock);

      expect(result).toBeNull();
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it("loadRecentOrders는 ORDER_MANAGER일 때 /api/orders?page=0&size=5를 Bearer 헤더와 no-store로 호출한다", async () => {
      const orders = [sampleOrder(1048), sampleOrder(1047)];
      const fetchMock = vi.fn(async () =>
        new Response(
          JSON.stringify({ content: orders, page: 0, size: 5, totalElements: 2, totalPages: 1 }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      ) as unknown as typeof fetch;

      const result = await loadRecentOrders(["ORDER_MANAGER"], undefined, "staff-jwt", fetchMock);

      expect(fetchMock).toHaveBeenCalledTimes(1);
      const [url, init] = vi.mocked(fetchMock).mock.calls[0];
      expect(String(url)).toBe(`${ORDER_API_URL}/api/orders?page=0&size=5`);
      expect(init?.cache).toBe("no-store");
      expect((init?.headers as Record<string, string>)?.Authorization).toBe("Bearer staff-jwt");
      expect(result).toEqual({ status: "ok", orders });
    });

    it("loadRecentOrders는 HTTP 오류·네트워크 오류·비정상 JSON을 빈 목록으로 바꾸지 않고 error로 반환한다", async () => {
      const errorFetch = vi.fn(async () => new Response("fail", { status: 500 })) as unknown as typeof fetch;
      expect(await loadRecentOrders(["SYSTEM_ADMIN"], undefined, "staff-jwt", errorFetch)).toEqual({
        status: "error",
      });

      const throwFetch = vi.fn(async () => {
        throw new Error("ECONNREFUSED");
      }) as unknown as typeof fetch;
      expect(await loadRecentOrders(["SYSTEM_ADMIN"], undefined, "staff-jwt", throwFetch)).toEqual({
        status: "error",
      });

      const badBodyFetch = vi.fn(async () =>
        new Response(JSON.stringify({ unexpected: true }), { status: 200 }),
      ) as unknown as typeof fetch;
      expect(await loadRecentOrders(["SYSTEM_ADMIN"], undefined, "staff-jwt", badBodyFetch)).toEqual({
        status: "error",
      });
    });

    it("toAdminWorkItems는 queue 위젯만 변환하고 total 위젯은 제외하며 조회 실패는 null로 유지한다", () => {
      const items = toAdminWorkItems([
        {
          ...DASHBOARD_WIDGETS.find((w) => w.id === "pending-orders")!,
          result: { status: "ok", count: 4 },
        },
        {
          ...DASHBOARD_WIDGETS.find((w) => w.id === "pending-claims")!,
          result: { status: "error" },
        },
        {
          ...DASHBOARD_WIDGETS.find((w) => w.id === "open-inquiries")!,
          result: { status: "ok", count: 0 },
        },
        {
          ...DASHBOARD_WIDGETS.find((w) => w.id === "total-products")!,
          result: { status: "ok", count: 99 },
        },
      ]);

      expect(items).toEqual([
        {
          id: "pending-orders",
          label: "출고 대기 주문",
          description: "결제 완료 후 운송장 등록을 기다리는 주문",
          href: "/admin/orders?status=PAID",
          count: 4,
        },
        {
          id: "pending-claims",
          label: "처리 대기 취소·반품",
          description: "승인·반려 검토가 필요한 고객 신청",
          href: "/admin/orders/claims",
          count: null,
        },
        {
          id: "open-inquiries",
          label: "답변 대기 1:1 문의",
          description: "고객 답변 등록을 기다리는 문의",
          href: "/admin/inquiries",
          count: 0,
        },
      ]);
    });
  });
});
