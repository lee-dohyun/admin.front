import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import { verifyAdminToken } from "@/lib/auth";
import { loadDashboardData, loadRecentOrders } from "@/lib/dashboard";
import AdminHomePage from "./page";

const { redirectMock, cookieGetMock, headerGetMock } = vi.hoisted(() => ({
  redirectMock: vi.fn((path: string) => {
    throw new Error(`NEXT_REDIRECT:${path}`);
  }),
  cookieGetMock: vi.fn(),
  headerGetMock: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  redirect: redirectMock,
}));

vi.mock("next/headers", () => ({
  cookies: vi.fn(async () => ({
    get: cookieGetMock,
  })),
  headers: vi.fn(async () => ({
    get: headerGetMock,
  })),
}));

vi.mock("@/lib/auth", () => ({
  verifyAdminToken: vi.fn(),
}));

vi.mock("@/lib/dashboard", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/dashboard")>();
  return {
    ...actual,
    loadDashboardData: vi.fn(),
    loadRecentOrders: vi.fn(),
  };
});

describe("app/admin/page.tsx — 역할별 운영 홈 렌더링 (admin.front#122)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    headerGetMock.mockReturnValue(null);
    vi.mocked(loadRecentOrders).mockResolvedValue(null);
  });

  afterEach(() => {
    cleanup();
  });

  it("미인증 요청은 /login으로 리다이렉트한다", async () => {
    cookieGetMock.mockReturnValue(undefined);

    await expect(AdminHomePage()).rejects.toThrow("NEXT_REDIRECT:/login");
    expect(loadDashboardData).not.toHaveBeenCalled();
    expect(loadRecentOrders).not.toHaveBeenCalled();
  });

  it("대기 건수가 있는 업무가 위에, 조회 실패는 별도 표시, 0건 업무는 「대기 없음」 한 줄로 접히고 중복 메뉴 카드는 보이지 않는다", async () => {
    cookieGetMock.mockReturnValue({ value: "admin-token" });
    vi.mocked(verifyAdminToken).mockResolvedValue({
      email: "admin@posselect.com",
      name: "운영자",
      roles: ["SYSTEM_ADMIN", "default-roles-staff"],
    });
    vi.mocked(loadDashboardData).mockResolvedValue([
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
        result: { status: "ok", count: 0 },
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
        result: { status: "error" },
      },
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
        result: { status: "ok", count: 5 },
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
        result: { status: "ok", count: 120 },
      },
    ]);
    vi.mocked(loadRecentOrders).mockResolvedValue({
      status: "ok",
      orders: [
        {
          id: 1048,
          customerEmail: "hana@example.com",
          ordererName: "김하나",
          ordererPhone: "010-0000-0101",
          status: "PAID",
          totalPrice: 89900,
          itemCount: 2,
          createdAt: "2026-12-22T05:32:00",
        },
      ],
    });

    const ui = await AdminHomePage();
    render(ui);

    expect(screen.getByRole("heading", { name: "운영 홈" })).toBeInTheDocument();
    expect(screen.getByText("운영자")).toBeInTheDocument();
    expect(screen.getByText("시스템 관리자")).toBeInTheDocument();
    expect(screen.queryByText("default-roles-staff")).not.toBeInTheDocument();

    // 왼쪽 메뉴와 겹치는 섹션은 제거됨
    expect(screen.queryByText("접근 가능한 운영 메뉴")).not.toBeInTheDocument();

    // 처리할 일 패널: 대기 건(>0) → 조회 실패 → 0건(대기 없음 한 줄)
    const queueSection = screen.getByRole("region", { name: "처리할 일" });
    const listItems = within(queueSection).getAllByRole("listitem");
    expect(listItems).toHaveLength(2);
    expect(listItems[0]).toHaveTextContent("출고 대기 주문");
    expect(listItems[0]).toHaveTextContent("5건");
    expect(listItems[1]).toHaveTextContent("처리 대기 취소·반품");
    expect(listItems[1]).toHaveTextContent("조회 실패");
    expect(within(queueSection).getByText("대기 없음")).toBeInTheDocument();
    expect(
      within(queueSection).getByRole("link", { name: "답변 대기 1:1 문의" }),
    ).toHaveAttribute("href", "/admin/inquiries");
    // total-products는 처리할 일 큐에 섞이지 않고 별도 「현황」 패널에 표시
    expect(within(queueSection).queryByText("전체 등록 상품")).not.toBeInTheDocument();

    const summarySection = screen.getByRole("region", { name: "현황" });
    expect(summarySection).toHaveTextContent("전체 등록 상품");
    expect(summarySection).toHaveTextContent("120건");

    // 최근 주문 패널
    const ordersSection = screen.getByRole("region", { name: "최근 주문" });
    expect(
      within(ordersSection).getByRole("link", { name: "전체 보기" }),
    ).toHaveAttribute("href", "/admin/orders");
    expect(
      within(ordersSection).getByRole("link", { name: "#1048" }),
    ).toHaveAttribute("href", "/admin/orders/1048");
    expect(within(ordersSection).getByText("김하나")).toBeInTheDocument();
    expect(within(ordersSection).getByText("89,900원")).toBeInTheDocument();
    expect(within(ordersSection).getByText("결제 완료")).toBeInTheDocument();
  });

  it("최근 주문 조회 실패 시 빈 목록 대신 조회 실패 안내를 표시한다", async () => {
    cookieGetMock.mockReturnValue({ value: "order-token" });
    vi.mocked(verifyAdminToken).mockResolvedValue({
      email: "order@posselect.com",
      roles: ["ORDER_MANAGER"],
    });
    vi.mocked(loadDashboardData).mockResolvedValue([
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
        result: { status: "ok", count: 0 },
      },
    ]);
    vi.mocked(loadRecentOrders).mockResolvedValue({ status: "error" });

    const ui = await AdminHomePage();
    render(ui);

    const ordersSection = screen.getByRole("region", { name: "최근 주문" });
    expect(within(ordersSection).getByRole("alert")).toHaveTextContent("조회 실패");
    expect(
      within(ordersSection).queryByText("최근 주문이 없습니다."),
    ).not.toBeInTheDocument();
  });

  it("최근 주문이 비어 있으면 빈 상태 문구를 표시한다", async () => {
    cookieGetMock.mockReturnValue({ value: "order-token" });
    vi.mocked(verifyAdminToken).mockResolvedValue({
      email: "order@posselect.com",
      roles: ["ORDER_MANAGER"],
    });
    vi.mocked(loadDashboardData).mockResolvedValue([]);
    vi.mocked(loadRecentOrders).mockResolvedValue({ status: "ok", orders: [] });

    const ui = await AdminHomePage();
    render(ui);

    const ordersSection = screen.getByRole("region", { name: "최근 주문" });
    expect(
      within(ordersSection).getByText("최근 주문이 없습니다."),
    ).toBeInTheDocument();
  });

  it("주문 권한이 없는 역할(PRODUCT_MANAGER)에는 최근 주문 패널을 표시하지 않는다", async () => {
    cookieGetMock.mockReturnValue({ value: "product-token" });
    vi.mocked(verifyAdminToken).mockResolvedValue({
      email: "pm@posselect.com",
      roles: ["PRODUCT_MANAGER"],
    });
    vi.mocked(loadDashboardData).mockResolvedValue([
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
        result: { status: "ok", count: 0 },
      },
    ]);
    vi.mocked(loadRecentOrders).mockResolvedValue(null);

    const ui = await AdminHomePage();
    render(ui);

    expect(screen.getByText("지금 처리할 일이 없습니다.")).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "최근 주문" })).not.toBeInTheDocument();
  });

  it("운영 역할이 없는 직원에게는 빈 상태 안내를 보여준다", async () => {
    cookieGetMock.mockReturnValue({ value: "empty-role-token" });
    vi.mocked(verifyAdminToken).mockResolvedValue({
      email: "newstaff@posselect.com",
      roles: ["default-roles-staff"],
    });
    vi.mocked(loadDashboardData).mockResolvedValue([]);
    vi.mocked(loadRecentOrders).mockResolvedValue(null);

    const ui = await AdminHomePage();
    render(ui);

    expect(screen.getByText("접근 가능한 운영 메뉴가 없습니다")).toBeInTheDocument();
    expect(
      screen.getByText(
        "계정에 운영 역할이 할당되지 않았습니다. 시스템 관리자에게 필요한 역할을 요청해 주세요.",
      ),
    ).toBeInTheDocument();
  });
});
