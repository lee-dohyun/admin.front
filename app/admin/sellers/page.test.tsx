// @vitest-environment jsdom
import { useSyncExternalStore } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

let currentUrl = "/admin/sellers";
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

import SellersPage from "./page";

const seller = {
  id: 3,
  name: "테스트 판매자",
  status: "SUBMITTED",
  type: "SUPPLIER",
  createdAt: "2026-12-20T01:00:00Z",
};

describe("SellersPage", () => {
  beforeEach(() => {
    currentUrl = "/admin/sellers";
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("주소의 상태 탭을 복원하고 탭 전환으로 목록을 다시 조회한다", async () => {
    currentUrl = "/admin/sellers?status=ACTIVE";
    const fetchMock = vi.fn().mockImplementation(() => Promise.resolve(Response.json([seller])));
    vi.stubGlobal("fetch", fetchMock);
    render(<SellersPage />);

    expect(await screen.findByText("테스트 판매자")).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith("/api/admin/sellers?status=ACTIVE", { cache: "no-store" });
    expect(screen.getByRole("link", { name: "운영 중" })).toHaveAttribute("aria-current", "page");

    fireEvent.click(screen.getByRole("link", { name: "정지" }));
    await waitFor(() =>
      expect(fetchMock).toHaveBeenLastCalledWith("/api/admin/sellers?status=SUSPENDED", { cache: "no-store" }),
    );
    expect(currentUrl).toBe("/admin/sellers?status=SUSPENDED");
  });

  it("조회 실패와 빈 결과를 구분해 표시한다", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response("", { status: 500 }))
      .mockResolvedValueOnce(Response.json([]));
    vi.stubGlobal("fetch", fetchMock);
    render(<SellersPage />);

    expect(await screen.findByRole("alert")).toHaveTextContent("판매자 목록을 불러오지 못했습니다.");
    fireEvent.click(screen.getByRole("button", { name: "다시 시도" }));
    expect(await screen.findByText("해당 상태의 판매자가 없습니다")).toBeInTheDocument();
  });
});
