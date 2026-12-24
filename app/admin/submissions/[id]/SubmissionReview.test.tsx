// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import SubmissionReview from "./SubmissionReview";

const detail = {
  submission: {
    id: 7,
    productId: 42,
    productName: "린넨 셔츠",
    sellerName: "테스트 파트너",
    status: "IN_REVIEW",
    submittedBy: "partner@example.com",
    reviewedBy: null,
    reviewNote: null,
    createdAt: "2026-12-20T00:00:00Z",
    updatedAt: "2026-12-20T00:00:00Z",
    issues: [],
  },
  product: {
    id: 42,
    name: "린넨 셔츠",
    description: "시원한 셔츠",
    price: 29000,
    listPrice: null,
    stockQuantity: 10,
    brand: null,
    freeShipping: true,
    status: "DRAFT",
    sellerName: "테스트 파트너",
    category: { id: 1, name: "상의" },
    images: [],
  },
  attributes: [],
  requirement: null,
};

describe("SubmissionReview (#125)", () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("보완 요청 시 사유가 없으면 칸 아래에 오류를 표시한다", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json(detail)));

    render(<SubmissionReview id={7} />);
    await screen.findByText(/제출 #7 · 린넨 셔츠/);

    fireEvent.click(screen.getByRole("button", { name: "보완 요청" }));
    expect(
      await screen.findByText("보완 요청 사유를 입력해 주세요. 파트너는 이 문장을 보고 수정합니다."),
    ).toBeInTheDocument();
  });

  it("승인 시 window.confirm 대신 확인 창을 열고 승인하면 토스트를 표시한다", async () => {
    const confirmSpy = vi.spyOn(window, "confirm").mockImplementation(() => true);
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
      if (init?.method === "POST") {
        return Response.json({});
      }
      return Response.json(detail);
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<SubmissionReview id={7} />);
    await screen.findByText(/제출 #7 · 린넨 셔츠/);

    fireEvent.click(screen.getByRole("button", { name: "승인" }));
    const dialog = await screen.findByRole("dialog", { name: "상품 승인" });
    expect(dialog).toHaveTextContent("즉시 쇼핑몰에 판매 상품으로 노출됩니다.");
    expect(confirmSpy).not.toHaveBeenCalled();

    const approveBtn = Array.from(dialog.querySelectorAll("button")).find((b) => b.textContent === "승인")!;
    fireEvent.click(approveBtn);

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/admin/submissions/7/approve",
        expect.objectContaining({ method: "POST" }),
      );
    });
    expect(await screen.findByRole("status")).toHaveTextContent("승인했습니다. 상품이 판매 중으로 바뀌었습니다.");
  });
});
