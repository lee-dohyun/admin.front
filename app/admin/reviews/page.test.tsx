// @vitest-environment jsdom
import { useSyncExternalStore } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

let currentUrl = "/admin/reviews";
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

import AdminReviewsPage from "./page";
import type { AdminReview } from "@/lib/reviews";

const sampleReviews: AdminReview[] = [
  {
    id: 101,
    productId: 55,
    orderId: 900,
    orderItemId: 901,
    userId: "user-1",
    authorDisplayName: "홍길동",
    rating: 5,
    content: "배송이 빠르고 품질이 좋습니다.",
    status: "VISIBLE",
    reportCount: 2,
    hiddenReason: null,
    createdAt: "2026-12-16T10:00:00Z",
    updatedAt: "2026-12-16T10:00:00Z",
  },
  {
    id: 102,
    productId: 56,
    orderId: 902,
    orderItemId: 903,
    userId: "user-2",
    authorDisplayName: "김철수",
    rating: 1,
    content: "부적절한 홍보 문구",
    status: "HIDDEN",
    reportCount: 4,
    hiddenReason: "광고성 리뷰",
    createdAt: "2026-12-15T09:00:00Z",
    updatedAt: "2026-12-15T11:00:00Z",
  },
];

function mockJsonResponse(body: unknown, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { "Content-Type": "application/json", ...headers },
  });
}

describe("AdminReviewsPage", () => {
  beforeEach(() => {
    currentUrl = "/admin/reviews";
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("리뷰 목록을 렌더링하고 상태·신고 필터 변경 시 주소와 쿼리가 함께 갱신된다", async () => {
    const fetchMock = vi.fn().mockImplementation(() =>
      Promise.resolve(mockJsonResponse(sampleReviews, { "X-Total-Count": "2" })),
    );
    vi.stubGlobal("fetch", fetchMock);

    render(<AdminReviewsPage />);

    await waitFor(() => {
      expect(screen.getByText("배송이 빠르고 품질이 좋습니다.")).toBeInTheDocument();
    });
    expect(screen.getByText("총 2건")).toBeInTheDocument();
    expect(screen.getByText("광고성 리뷰")).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/admin/reviews?page=0&size=20",
      { cache: "no-store" },
    );

    // 상태 탭 → 숨김
    fireEvent.click(screen.getByRole("link", { name: "숨김" }));
    await waitFor(() => {
      expect(fetchMock).toHaveBeenLastCalledWith(
        "/api/admin/reviews?status=HIDDEN&page=0&size=20",
        { cache: "no-store" },
      );
    });
    expect(currentUrl).toBe("/admin/reviews?status=HIDDEN");

    // 신고된 리뷰만 보기 토글
    fireEvent.click(screen.getByLabelText("신고된 리뷰만 보기"));
    await waitFor(() => {
      expect(fetchMock).toHaveBeenLastCalledWith(
        "/api/admin/reviews?status=HIDDEN&reportedOnly=true&page=0&size=20",
        { cache: "no-store" },
      );
    });
    expect(currentUrl).toBe("/admin/reviews?status=HIDDEN&reportedOnly=true");
  });

  it("주소의 필터를 복원하고, 노출 리뷰를 사유와 함께 숨기거나 숨김 해제할 수 있다", async () => {
    currentUrl = "/admin/reviews?reportedOnly=true";
    const fetchMock = vi.fn().mockImplementation((_url: string, init?: RequestInit) => {
      if (init?.method === "PATCH") {
        return Promise.resolve(mockJsonResponse({ ok: true }));
      }
      return Promise.resolve(mockJsonResponse(sampleReviews, { "X-Total-Count": "2" }));
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<AdminReviewsPage />);
    await waitFor(() => {
      expect(screen.getByText("배송이 빠르고 품질이 좋습니다.")).toBeInTheDocument();
    });
    expect(screen.getByLabelText("신고된 리뷰만 보기")).toBeChecked();

    // 노출 리뷰(101) 숨김 사유 입력 후 숨김 클릭
    const reasonInput = screen.getByLabelText("리뷰 101 숨김 사유");
    fireEvent.change(reasonInput, { target: { value: "욕설 포함" } });
    fireEvent.click(screen.getByRole("button", { name: "숨김" }));

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/admin/reviews/101/visibility",
        expect.objectContaining({
          method: "PATCH",
          body: JSON.stringify({ status: "HIDDEN", reason: "욕설 포함" }),
        }),
      );
    });

    // 숨김 리뷰(102) 숨김 해제 클릭
    const restoreBtn = await screen.findByRole("button", { name: "숨김 해제" });
    fireEvent.click(restoreBtn);
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/admin/reviews/102/visibility",
        expect.objectContaining({
          method: "PATCH",
          body: JSON.stringify({ status: "VISIBLE" }),
        }),
      );
    });
  });

  it("조회 실패와 빈 결과를 구분해 표시한다", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response("", { status: 500 }))
      .mockImplementationOnce(() => Promise.resolve(mockJsonResponse([], { "X-Total-Count": "0" })));
    vi.stubGlobal("fetch", fetchMock);
    render(<AdminReviewsPage />);

    expect(await screen.findByRole("alert")).toHaveTextContent("리뷰 목록을 불러오지 못했습니다.");
    fireEvent.click(screen.getByRole("button", { name: "다시 시도" }));
    expect(await screen.findByText("조건에 맞는 리뷰가 없습니다")).toBeInTheDocument();
  });
});
