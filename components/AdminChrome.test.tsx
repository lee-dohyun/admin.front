// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { adminMenus, filterMenus } from "@/lib/menu";
import { AdminChrome } from "./AdminChrome";

let mockPathname = "/admin";
const mockPush = vi.fn();

vi.mock("next/navigation", () => ({
  usePathname: () => mockPathname,
  useRouter: () => ({ push: mockPush }),
}));

beforeEach(() => {
  mockPathname = "/admin";
  mockPush.mockReset();
  document.cookie = "admin_nav_collapsed=; path=/; max-age=0";
});

afterEach(() => {
  cleanup();
});

describe("AdminChrome (admin.front#121)", () => {
  it("미인증 상태에서는 AdminShell 없이 본문만 렌더링한다", () => {
    render(
      <AdminChrome
        permittedMenus={[]}
        queueCounts={{}}
        initialCollapsed={false}
        displayName={null}
        roleLabels={[]}
        authenticated={false}
      >
        <main>로그인 본문</main>
      </AdminChrome>
    );

    expect(screen.getByText("로그인 본문")).toBeInTheDocument();
    expect(screen.queryByRole("navigation", { name: "관리자 메뉴" })).toBeNull();
  });

  it("/login 경로에서는 인증되어 있어도 AdminShell을 숨긴다", () => {
    mockPathname = "/login";
    render(
      <AdminChrome
        permittedMenus={filterMenus(adminMenus, ["SYSTEM_ADMIN"])}
        queueCounts={{ "pending-orders": 3 }}
        initialCollapsed={false}
        displayName="홍길동"
        roleLabels={["시스템 관리자"]}
        authenticated={true}
      >
        <main>로그인 폼</main>
      </AdminChrome>
    );

    expect(screen.getByText("로그인 폼")).toBeInTheDocument();
    expect(screen.queryByRole("navigation", { name: "관리자 메뉴" })).toBeNull();
  });

  it("현재 경로의 메뉴를 표시하고, 성공한 대기 건수만 배지로 보여준다", () => {
    mockPathname = "/admin/orders/claims";
    render(
      <AdminChrome
        permittedMenus={filterMenus(adminMenus, ["ORDER_MANAGER"])}
        queueCounts={{ "pending-orders": 5 }}
        initialCollapsed={false}
        displayName="김주문"
        roleLabels={["주문 담당"]}
        authenticated={true}
      >
        <div>주문 클레임 목록</div>
      </AdminChrome>
    );

    expect(screen.getByRole("navigation", { name: "관리자 메뉴" })).toBeInTheDocument();
    expect(screen.getByText("주문")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /취소·반품 신청/ })).toHaveAttribute(
      "aria-current",
      "page"
    );
    expect(screen.getByRole("link", { name: /주문 관리/ })).not.toHaveAttribute(
      "aria-current"
    );
    expect(screen.getByRole("link", { name: /주문 관리/ })).toHaveTextContent("5");
    // pending-claims 누락(조회 실패) 시 0건이 표시되지 않아야 한다.
    expect(screen.getByRole("link", { name: /취소·반품 신청/ })).not.toHaveTextContent("0");
    expect(screen.getByText("김주문")).toBeInTheDocument();
    expect(screen.getByText("주문 담당")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "로그아웃" })).toHaveAttribute(
      "href",
      "/api/logout"
    );
  });

  it("메뉴 접힘 초기값을 반영하고 토글 시 admin_nav_collapsed 쿠키를 저장한다", () => {
    const { container } = render(
      <AdminChrome
        permittedMenus={filterMenus(adminMenus, ["ORDER_MANAGER"])}
        queueCounts={{}}
        initialCollapsed={true}
        displayName="김주문"
        roleLabels={["주문 담당"]}
        authenticated={true}
      >
        <div>본문</div>
      </AdminChrome>
    );

    expect(container.querySelector(".admin-shell-collapsed")).not.toBeNull();
    const expandButton = screen.getByRole("button", { name: "메뉴 펼치기" });
    fireEvent.click(expandButton);

    expect(container.querySelector(".admin-shell-collapsed")).toBeNull();
    expect(document.cookie).toContain("admin_nav_collapsed=0");

    const collapseButton = screen.getByRole("button", { name: "메뉴 접기" });
    fireEvent.click(collapseButton);
    expect(document.cookie).toContain("admin_nav_collapsed=1");
  });

  it("Ctrl+K로 빠른 이동 창을 열어 메뉴 필터링 및 주문 검색 이동을 지원한다", () => {
    render(
      <AdminChrome
        permittedMenus={filterMenus(adminMenus, ["ORDER_MANAGER"])}
        queueCounts={{}}
        initialCollapsed={false}
        displayName="김주문"
        roleLabels={["주문 담당"]}
        authenticated={true}
      >
        <div>본문</div>
      </AdminChrome>
    );

    fireEvent.keyDown(document, { key: "k", ctrlKey: true });
    const input = screen.getByRole("combobox", { name: "메뉴 이름 또는 검색어" });
    expect(input).toBeInTheDocument();

    fireEvent.change(input, { target: { value: "홍길동" } });
    const orderSearchOption = screen.getByRole("option", {
      name: "주문에서 ‘홍길동’ 찾기",
    });
    fireEvent.click(orderSearchOption);

    expect(mockPush).toHaveBeenCalledWith(
      "/admin/orders?q=%ED%99%8D%EA%B8%B8%EB%8F%99"
    );
  });

  it("주문 권한이 없으면 Ctrl+K에서 주문·회원 검색 대상을 노출하지 않고, 상품 권한 시 상품 검색을 노출한다 (#142)", () => {
    render(
      <AdminChrome
        permittedMenus={filterMenus(adminMenus, ["PRODUCT_MANAGER"])}
        queueCounts={{}}
        initialCollapsed={false}
        displayName="박상품"
        roleLabels={["상품 담당"]}
        authenticated={true}
      >
        <div>본문</div>
      </AdminChrome>
    );

    fireEvent.keyDown(document, { key: "k", ctrlKey: true });
    const input = screen.getByRole("combobox", { name: "메뉴 이름 또는 검색어" });
    fireEvent.change(input, { target: { value: "텀블러" } });

    expect(screen.queryByRole("option", { name: /주문에서/ })).toBeNull();
    expect(screen.queryByRole("option", { name: /회원에서/ })).toBeNull();
    const productSearchOption = screen.getByRole("option", {
      name: "상품에서 ‘텀블러’ 찾기",
    });
    fireEvent.click(productSearchOption);

    expect(mockPush).toHaveBeenCalledWith(
      "/admin/products?q=%ED%85%80%EB%B8%94%EB%9F%AC"
    );
  });

  it("회원 권한이 있으면 Ctrl+K에서 회원 검색(/admin/members?search=...)만 노출한다 (#142)", () => {
    render(
      <AdminChrome
        permittedMenus={filterMenus(adminMenus, ["MEMBER_MANAGER"])}
        queueCounts={{}}
        initialCollapsed={false}
        displayName="이회원"
        roleLabels={["회원 담당"]}
        authenticated={true}
      >
        <div>본문</div>
      </AdminChrome>
    );

    fireEvent.keyDown(document, { key: "k", ctrlKey: true });
    const input = screen.getByRole("combobox", { name: "메뉴 이름 또는 검색어" });
    fireEvent.change(input, { target: { value: "kim" } });

    expect(screen.queryByRole("option", { name: /주문에서/ })).toBeNull();
    expect(screen.queryByRole("option", { name: /상품에서/ })).toBeNull();
    fireEvent.click(screen.getByRole("option", { name: "회원에서 ‘kim’ 찾기" }));

    expect(mockPush).toHaveBeenCalledWith("/admin/members?search=kim");
  });

  it("SYSTEM_ADMIN은 Ctrl+K에서 주문·상품·회원 검색 대상을 모두 노출한다 (#142)", () => {
    render(
      <AdminChrome
        permittedMenus={filterMenus(adminMenus, ["SYSTEM_ADMIN"])}
        queueCounts={{}}
        initialCollapsed={false}
        displayName="최관리"
        roleLabels={["시스템 관리자"]}
        authenticated={true}
      >
        <div>본문</div>
      </AdminChrome>
    );

    fireEvent.keyDown(document, { key: "k", ctrlKey: true });
    const input = screen.getByRole("combobox", { name: "메뉴 이름 또는 검색어" });
    fireEvent.change(input, { target: { value: "test" } });

    expect(screen.getByRole("option", { name: "주문에서 ‘test’ 찾기" })).toBeInTheDocument();
    expect(screen.getByRole("option", { name: "상품에서 ‘test’ 찾기" })).toBeInTheDocument();
    expect(screen.getByRole("option", { name: "회원에서 ‘test’ 찾기" })).toBeInTheDocument();
  });
});
