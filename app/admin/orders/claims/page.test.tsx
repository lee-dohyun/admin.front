// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { AdminClaim } from "@/lib/claims";
import AdminClaimsPage from "./page";

const mockReplace = vi.fn();
let mockSearch = "";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: mockReplace }),
  useSearchParams: () => new URLSearchParams(mockSearch),
}));

const requestedClaim: AdminClaim = {
  id: 7,
  orderId: 201,
  type: "RETURN",
  status: "REQUESTED",
  reasonType: "CHANGE_OF_MIND",
  reasonDetail: "색상이 생각과 다릅니다",
  items: [{ orderItemId: 21, productName: "코튼 티셔츠", quantity: 1 }],
  itemAmount: null,
  discountShare: null,
  shippingRefund: null,
  returnShippingFee: null,
  refundAmount: null,
  rejectReason: null,
  createdAt: "2026-12-24T01:00:00",
  decidedAt: null,
};

describe("AdminClaimsPage", () => {
  beforeEach(() => {
    mockSearch = "";
    mockReplace.mockReset();
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("승인 확인 창을 거쳐 반품을 승인하고 토스트를 띄운다", async () => {
    const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url === "/api/admin/orders/claims?status=REQUESTED" && !init?.method) {
        return Promise.resolve(new Response(JSON.stringify([requestedClaim]), { status: 200 }));
      }
      if (url === "/api/admin/orders/claims/7/approve" && init?.method === "POST") {
        return Promise.resolve(new Response("{}", { status: 200 }));
      }
      return Promise.reject(new Error(`unexpected fetch: ${url}`));
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<AdminClaimsPage />);
    await screen.findByText("#7");

    fireEvent.click(screen.getByRole("button", { name: "승인(환불)" }));
    const dialog = screen.getByRole("dialog", { name: "반품 승인 확인" });
    expect(dialog).toHaveTextContent("#7");
    expect(dialog).toHaveTextContent("#201");
    expect(dialog).toHaveTextContent("코튼 티셔츠 × 1");

    fireEvent.click(within(dialog).getByRole("button", { name: "승인(환불)" }));

    await waitFor(() => {
      expect(screen.getByText("신청 #7을(를) 승인했습니다.")).toBeInTheDocument();
    });
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("반려 사유가 비어 있으면 오류 문구를 보여 주고 API를 부르지 않는다", async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(new Response(JSON.stringify([requestedClaim]), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    render(<AdminClaimsPage />);
    await screen.findByText("#7");

    fireEvent.click(screen.getByRole("button", { name: "반려" }));
    expect(screen.getByText("반려 사유를 입력하세요. 고객 화면에 그대로 보입니다.")).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("주소창 쿼리(?status=&q=)로 탭과 검색어를 복원한다", async () => {
    mockSearch = "status=APPROVED&q=%ED%8B%B0%EC%85%94%EC%B8%A0";
    const approvedClaim: AdminClaim = {
      ...requestedClaim,
      id: 8,
      status: "APPROVED",
      type: "EXCHANGE",
      reasonType: "DEFECTIVE",
      items: [{ orderItemId: 22, productName: "코튼 티셔츠", quantity: 1, exchangeOptionLabel: "블랙 / L" }],
    };
    const fetchMock = vi.fn().mockResolvedValueOnce(new Response(JSON.stringify([approvedClaim]), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    render(<AdminClaimsPage />);
    await screen.findByText("#8");
    expect(fetchMock).toHaveBeenCalledWith("/api/admin/orders/claims?status=APPROVED");
    expect(screen.getByLabelText("신청 검색")).toHaveValue("티셔츠");
    expect(screen.getByRole("link", { name: /교환 발송 대기/ })).toHaveAttribute("aria-current", "page");
  });

  it("조회 실패와 결과 없음 상태를 구분해 표시한다", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response("error", { status: 500 }))
      .mockResolvedValueOnce(new Response("[]", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    render(<AdminClaimsPage />);
    expect(await screen.findByText("신청 목록을 불러오지 못했습니다")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "다시 시도" }));
    expect(await screen.findByText("신청이 없습니다")).toBeInTheDocument();
  });
});
