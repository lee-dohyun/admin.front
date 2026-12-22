import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { verifyAdminToken } from "@/lib/auth";
import { loadDashboardData } from "@/lib/dashboard";
import AdminHomePage from "./page";

const { redirectMock, cookieGetMock } = vi.hoisted(() => ({
  redirectMock: vi.fn((path: string) => {
    throw new Error(`NEXT_REDIRECT:${path}`);
  }),
  cookieGetMock: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  redirect: redirectMock,
}));

vi.mock("next/headers", () => ({
  cookies: vi.fn(async () => ({
    get: cookieGetMock,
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
  };
});

describe("app/admin/page.tsx — 역할별 운영 홈 렌더링 (admin.front#107)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it("미인증 요청은 /login으로 리다이렉트한다", async () => {
    cookieGetMock.mockReturnValue(undefined);

    await expect(AdminHomePage()).rejects.toThrow("NEXT_REDIRECT:/login");
    expect(loadDashboardData).not.toHaveBeenCalled();
  });

  it("ORDER_MANAGER에게는 주문·클레임 카드와 허용된 메뉴 바로가기만 표시한다", async () => {
    cookieGetMock.mockReturnValue({ value: "order-token" });
    vi.mocked(verifyAdminToken).mockResolvedValue({
      email: "order@posselect.com",
      name: "주문담당자",
      roles: ["ORDER_MANAGER", "default-roles-staff"],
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
        result: { status: "ok", count: 5 },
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
    ]);

    const ui = await AdminHomePage();
    render(ui);

    expect(screen.getByRole("heading", { name: "운영 홈" })).toBeInTheDocument();
    expect(screen.getByText("주문담당자")).toBeInTheDocument();
    expect(screen.getByText("주문 담당")).toBeInTheDocument();
    expect(screen.queryByText("default-roles-staff")).not.toBeInTheDocument();

    expect(screen.getByText("출고 대기 주문")).toBeInTheDocument();
    expect(screen.getByText("5건")).toBeInTheDocument();
    expect(screen.getByText("처리 필요")).toBeInTheDocument();

    expect(screen.getByText("처리 대기 취소·반품")).toBeInTheDocument();
    expect(screen.getAllByText("조회 실패").length).toBeGreaterThan(0);
    expect(screen.queryByText("0건")).not.toBeInTheDocument();

    expect(screen.getByRole("link", { name: /주문 관리/ })).toHaveAttribute("href", "/admin/orders");
    expect(screen.getByRole("link", { name: /취소·반품 신청 보기/ })).toHaveAttribute(
      "href",
      "/admin/orders/claims",
    );
    expect(screen.queryByText("상품 관리")).not.toBeInTheDocument();
    expect(screen.queryByText("1:1 문의 관리")).not.toBeInTheDocument();
  });

  it("운영 역할이 없는 직원에게는 빈 상태 안내를 보여준다", async () => {
    cookieGetMock.mockReturnValue({ value: "empty-role-token" });
    vi.mocked(verifyAdminToken).mockResolvedValue({
      email: "newstaff@posselect.com",
      roles: ["default-roles-staff"],
    });
    vi.mocked(loadDashboardData).mockResolvedValue([]);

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
