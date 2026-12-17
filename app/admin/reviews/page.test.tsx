// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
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
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("리뷰 목록을 렌더링하고 상태·신고 필터 변경 시 알맞은 쿼리로 재조회한다", async () => {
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

    // 상태 필터 → 숨김
    fireEvent.click(screen.getByRole("button", { name: "숨김", pressed: false }));
    await waitFor(() => {
      expect(fetchMock).toHaveBeenLastCalledWith(
        "/api/admin/reviews?status=HIDDEN&page=0&size=20",
        { cache: "no-store" },
      );
    });

    // 신고된 리뷰만 보기 토글
    fireEvent.click(screen.getByLabelText("신고된 리뷰만 보기"));
    await waitFor(() => {
      expect(fetchMock).toHaveBeenLastCalledWith(
        "/api/admin/reviews?status=HIDDEN&reportedOnly=true&page=0&size=20",
        { cache: "no-store" },
      );
    });
  });

  it("노출 리뷰를 사유와 함께 숨기고, 숨김 리뷰를 숨김 해제할 수 있다", async () => {
    const fetchMock = vi.fn().mockImplementation((url: string, init?: RequestInit) => {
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

    // 노출 리뷰(101) 숨김 사유 입력 후 숨김 클릭
    const reasonInput = screen.getByLabelText("리뷰 101 숨김 사유");
    fireEvent.change(reasonInput, { target: { value: "욕설 포함" } });
    // 테이블 내 "숨김" 액션 버튼 (상단 필터 버튼은 aria-pressed 속성이 있음)
    const hideButtons = screen
      .getAllByRole("button", { name: "숨김" })
      .filter((btn) => !btn.hasAttribute("aria-pressed"));
    fireEvent.click(hideButtons[0]);

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/admin/reviews/101/visibility",
        expect.objectContaining({
          method: "PATCH",
          body: JSON.stringify({ status: "HIDDEN", reason: "욕설 포함" }),
        }),
      );
    });

    // 숨김 리뷰(102) 숨김 해제 클릭 (위 PATCH 후 reload 가 끝나길 기다린다)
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
});
