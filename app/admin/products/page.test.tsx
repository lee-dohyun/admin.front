// @vitest-environment jsdom
import { useSyncExternalStore } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";

let currentUrl = "/admin/products";
const listeners = new Set<() => void>();
const setUrl = (url: string) => {
  currentUrl = url;
  listeners.forEach((fn) => fn());
};

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: (url: string) => setUrl(url), push: (url: string) => setUrl(url) }),
  useSearchParams: () => {
    const [, search = ""] = useSyncExternalStore(
      (cb) => {
        listeners.add(cb);
        return () => listeners.delete(cb);
      },
      () => currentUrl,
      () => currentUrl,
    ).split("?");
    return new URLSearchParams(search);
  },
}));

vi.mock("next/link", () => ({
  default: ({
    href,
    children,
    onClick,
    ...rest
  }: React.AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) => (
    <a
      href={href}
      onClick={(e) => {
        e.preventDefault();
        onClick?.(e);
        setUrl(href);
      }}
      {...rest}
    >
      {children}
    </a>
  ),
}));

import AdminProductsPage from "./page";

function product(id: number, status: "LIVE" | "PAUSED" | "DRAFT" | "ARCHIVED" = "LIVE") {
  return {
    id,
    name: `상품 ${id}`,
    price: 1000,
    stockQuantity: 1,
    thumbnailUrl: null,
    status,
    sellerId: 1,
    sellerName: "PosSelect",
  };
}

function productDetail(id: number, status: "LIVE" | "PAUSED") {
  return {
    id,
    name: `상품 ${id}`,
    description: "상세 설명",
    price: 1000,
    stockQuantity: 1,
    listPrice: 1500,
    ratingAvg: 4.5,
    reviewCount: 7,
    shippingBadge: "최적 배송",
    freeShipping: true,
    brand: "PosSelect",
    status,
    category: { id: 9, name: "생활" },
    images: [{ imageUrl: "https://example.com/a.jpg" }],
  };
}

function respond(list: unknown[], total: number) {
  return Promise.resolve(
    new Response(JSON.stringify(list), {
      headers: { "Content-Type": "application/json", "X-Total-Count": String(total) },
    }),
  );
}

describe("AdminProductsPage", () => {
  beforeEach(() => {
    currentUrl = "/admin/products";
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("다음 쪽을 조회하고, 검색하면 주소가 갱신되며 첫 쪽부터 다시 조회한다", async () => {
    const fetchMock = vi.fn().mockImplementation(() => respond([product(1)], 131));
    vi.stubGlobal("fetch", fetchMock);
    render(<AdminProductsPage />);

    await screen.findByText("1 / 3");
    fireEvent.click(screen.getByRole("button", { name: "다음" }));
    await screen.findByText("2 / 3");
    expect(currentUrl).toContain("page=1");
    await waitFor(() => expect(fetchMock.mock.lastCall?.[0]).toContain("page=1"));

    fireEvent.change(screen.getByLabelText("상품 이름 검색"), { target: { value: "컵" } });
    fireEvent.click(screen.getByRole("button", { name: "검색" }));
    await waitFor(() =>
      expect(fetchMock.mock.lastCall?.[0]).toContain(`page=0&q=${encodeURIComponent("컵")}`),
    );
    expect(currentUrl).toContain(`q=${encodeURIComponent("컵")}`);
    expect(currentUrl).not.toContain("page=");
  });

  it("주소의 필터·검색어·쪽 번호를 복원하고, 탭 이동으로 상태를 바꾼다", async () => {
    currentUrl = `/admin/products?status=DRAFT&q=${encodeURIComponent("의자")}&page=1`;
    const fetchMock = vi.fn().mockImplementation(() => respond([product(2)], 60));
    vi.stubGlobal("fetch", fetchMock);
    render(<AdminProductsPage />);

    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        `/api/admin/products?status=DRAFT&page=1&q=${encodeURIComponent("의자")}`,
        { cache: "no-store" },
      ),
    );
    expect(screen.getByRole("link", { name: "미공개" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByLabelText("상품 이름 검색")).toHaveValue("의자");

    fireEvent.click(screen.getByRole("link", { name: "판매 중" }));
    await waitFor(() => expect(currentUrl).toContain("status=LIVE"));
  });

  it("보던 쪽이 비면 남아 있는 마지막 쪽으로 옮긴다", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn()
        .mockImplementationOnce(() => respond([product(51)], 51))
        .mockImplementationOnce(() => respond([], 50))
        .mockImplementation(() => respond([product(50)], 50)),
    );
    render(<AdminProductsPage />);

    await screen.findByText("1 / 2");
    fireEvent.click(screen.getByRole("button", { name: "다음" }));

    await screen.findByText("상품 50");
    expect(screen.queryByText("2 / 1")).toBeNull();
  });

  it("삭제는 확인 대화상자를 거치고 완료 토스트를 표시한다", async () => {
    const fetchMock = vi.fn((_url: string, init?: RequestInit) =>
      init?.method === "DELETE"
        ? Promise.resolve(new Response(null, { status: 204 }))
        : respond([product(7)], 1),
    );
    vi.stubGlobal("fetch", fetchMock);
    render(<AdminProductsPage />);

    await screen.findByText("상품 7");
    fireEvent.click(screen.getByRole("button", { name: "삭제" }));

    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveTextContent("상품 7");
    expect(dialog).toHaveTextContent("되돌릴 수 없습니다");

    fireEvent.click(within(dialog).getByRole("button", { name: "취소" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: "삭제" }));
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "삭제" }));

    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith("/api/admin/products/7", { method: "DELETE" }),
    );
    expect(await screen.findByText("「상품 7」 상품을 삭제했습니다.")).toBeInTheDocument();
  });

  it("조회 실패와 빈 결과를 구분해 표시한다", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response("", { status: 500 }))
      .mockImplementationOnce(() => respond([], 0));
    vi.stubGlobal("fetch", fetchMock);
    render(<AdminProductsPage />);

    expect(await screen.findByRole("alert")).toHaveTextContent("상품 목록을 불러오지 못했습니다.");
    fireEvent.click(screen.getByRole("button", { name: "다시 시도" }));
    expect(await screen.findByText("조건에 맞는 상품이 없습니다")).toBeInTheDocument();
  });

  it("판매 중 상품의 「판매 중지」는 확인 대화상자를 거쳐 상세 필드를 유지한 PUT을 보낸다 (#142)", async () => {
    let putBody: Record<string, unknown> | null = null;
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (url === "/api/admin/products/7" && !init?.method) {
        return Response.json(productDetail(7, "LIVE"));
      }
      if (url === "/api/admin/products/7" && init?.method === "PUT") {
        putBody = JSON.parse(String(init.body)) as Record<string, unknown>;
        return Response.json({ id: 7, status: "PAUSED" });
      }
      return respond([product(7, "LIVE")], 1);
    });
    vi.stubGlobal("fetch", fetchMock);
    render(<AdminProductsPage />);

    await screen.findByText("상품 7");
    fireEvent.click(screen.getByRole("button", { name: "판매 중지" }));

    const dialog = screen.getByRole("dialog", { name: "판매 중지 확인" });
    expect(dialog).toHaveTextContent("상품 7");
    fireEvent.click(within(dialog).getByRole("button", { name: "판매 중지" }));

    expect(await screen.findByText("「상품 7」 상품을 판매 중지했습니다.")).toBeInTheDocument();
    expect(putBody).toEqual({
      categoryId: 9,
      name: "상품 7",
      description: "상세 설명",
      price: 1000,
      stockQuantity: 1,
      imageUrls: ["https://example.com/a.jpg"],
      listPrice: 1500,
      shippingBadge: "최적 배송",
      freeShipping: true,
      brand: "PosSelect",
      status: "PAUSED",
    });
    expect("ratingAvg" in putBody!).toBe(false);
    expect("reviewCount" in putBody!).toBe(false);
  });

  it("판매 중지 상품의 「판매 재개」는 확인 대화상자를 거쳐 LIVE로 전환한다 (#142)", async () => {
    let putBody: Record<string, unknown> | null = null;
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (url === "/api/admin/products/8" && !init?.method) {
        return Response.json(productDetail(8, "PAUSED"));
      }
      if (url === "/api/admin/products/8" && init?.method === "PUT") {
        putBody = JSON.parse(String(init.body)) as Record<string, unknown>;
        return Response.json({ id: 8, status: "LIVE" });
      }
      return respond([product(8, "PAUSED")], 1);
    });
    vi.stubGlobal("fetch", fetchMock);
    render(<AdminProductsPage />);

    await screen.findByText("상품 8");
    fireEvent.click(screen.getByRole("button", { name: "판매 재개" }));

    const dialog = screen.getByRole("dialog", { name: "판매 재개 확인" });
    fireEvent.click(within(dialog).getByRole("button", { name: "판매 재개" }));

    expect(await screen.findByText("「상품 8」 상품의 판매를 재개했습니다.")).toBeInTheDocument();
    expect(putBody!.status).toBe("LIVE");
  });

  it("상태 변경 요청이 실패하면 대화상자를 닫지 않고 오류 안내를 표시한다 (#142)", async () => {
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (url === "/api/admin/products/7" && !init?.method) {
        return Response.json(productDetail(7, "LIVE"));
      }
      if (url === "/api/admin/products/7" && init?.method === "PUT") {
        return new Response("error", { status: 500 });
      }
      return respond([product(7, "LIVE")], 1);
    });
    vi.stubGlobal("fetch", fetchMock);
    render(<AdminProductsPage />);

    await screen.findByText("상품 7");
    fireEvent.click(screen.getByRole("button", { name: "판매 중지" }));
    const dialog = screen.getByRole("dialog", { name: "판매 중지 확인" });
    fireEvent.click(within(dialog).getByRole("button", { name: "판매 중지" }));

    expect(await within(dialog).findByRole("alert")).toHaveTextContent(
      "상품 상태를 변경하지 못했습니다. 잠시 뒤 다시 시도해 주세요.",
    );
  });
});
