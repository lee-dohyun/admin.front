// @vitest-environment jsdom
import { useSyncExternalStore } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

let currentUrl = "/admin/submissions";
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

import SubmissionQueuePage from "./page";

const item = {
  id: 11,
  productId: 22,
  productName: "테스트 상품",
  status: "IN_REVIEW",
  updatedAt: "2026-12-20T01:00:00Z",
};

describe("SubmissionQueuePage", () => {
  beforeEach(() => {
    currentUrl = "/admin/submissions";
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("주소의 상태 탭을 복원하고 탭 전환으로 목록을 다시 조회한다", async () => {
    currentUrl = "/admin/submissions?status=NEEDS_FIX";
    const fetchMock = vi.fn().mockImplementation(() => Promise.resolve(Response.json([item])));
    vi.stubGlobal("fetch", fetchMock);
    render(<SubmissionQueuePage />);

    expect(await screen.findByText("테스트 상품")).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith("/api/admin/submissions?status=NEEDS_FIX", { cache: "no-store" });
    expect(screen.getByRole("link", { name: "보완 요청" })).toHaveAttribute("aria-current", "page");

    fireEvent.click(screen.getByRole("link", { name: "승인" }));
    await waitFor(() =>
      expect(fetchMock).toHaveBeenLastCalledWith("/api/admin/submissions?status=LIVE", { cache: "no-store" }),
    );
    expect(currentUrl).toBe("/admin/submissions?status=LIVE");
  });

  it("조회 실패와 빈 결과를 구분해 표시한다", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response("", { status: 500 }))
      .mockResolvedValueOnce(Response.json([]));
    vi.stubGlobal("fetch", fetchMock);
    render(<SubmissionQueuePage />);

    expect(await screen.findByRole("alert")).toHaveTextContent("검수 목록을 불러오지 못했습니다.");
    fireEvent.click(screen.getByRole("button", { name: "다시 시도" }));
    expect(await screen.findByText("해당 상태의 제출이 없습니다")).toBeInTheDocument();
  });
});
