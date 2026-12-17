// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import AdminInquiriesPage from "./page";
import type { AdminInquiry } from "@/lib/inquiries";

const sampleInquiries: AdminInquiry[] = [
  {
    id: 201,
    userId: "user-1",
    orderId: 8801,
    category: "DELIVERY",
    title: "배송 일정이 궁금합니다",
    content: "어제 주문했는데 언제 출고되나요?",
    status: "OPEN",
    answerContent: null,
    answeredBySub: null,
    answeredAt: null,
    createdAt: "2026-12-16T10:00:00Z",
    updatedAt: "2026-12-16T10:00:00Z",
  },
  {
    id: 202,
    userId: "user-2",
    orderId: null,
    category: "ACCOUNT",
    title: "회원 등급 문의",
    content: "등급 산정 기준이 궁금합니다.",
    status: "ANSWERED",
    answerContent: "최근 6개월 결제 금액 기준으로 산정됩니다.",
    answeredBySub: "admin-sub-1",
    answeredAt: "2026-12-16T12:00:00Z",
    createdAt: "2026-12-15T09:00:00Z",
    updatedAt: "2026-12-16T12:00:00Z",
  },
];

function mockJsonResponse(body: unknown, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { "Content-Type": "application/json", ...headers },
  });
}

describe("AdminInquiriesPage", () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("문의 목록을 렌더링하고 상태 필터 변경 시 알맞은 쿼리로 재조회한다", async () => {
    const fetchMock = vi.fn().mockImplementation(() =>
      Promise.resolve(mockJsonResponse(sampleInquiries, { "X-Total-Count": "2" })),
    );
    vi.stubGlobal("fetch", fetchMock);

    render(<AdminInquiriesPage />);

    await waitFor(() => {
      expect(screen.getByText("배송 일정이 궁금합니다")).toBeInTheDocument();
    });
    expect(screen.getByText("총 2건")).toBeInTheDocument();
    expect(screen.getByText("#8801")).toBeInTheDocument();
    expect(screen.getByText("최근 6개월 결제 금액 기준으로 산정됩니다.")).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/admin/inquiries?page=0&size=20",
      { cache: "no-store" },
    );

    // 상태 필터 → 답변 대기(OPEN)
    fireEvent.click(screen.getByRole("button", { name: "답변 대기", pressed: false }));
    await waitFor(() => {
      expect(fetchMock).toHaveBeenLastCalledWith(
        "/api/admin/inquiries?status=OPEN&page=0&size=20",
        { cache: "no-store" },
      );
    });

    // 상태 필터 → 답변 완료(ANSWERED)
    fireEvent.click(screen.getByRole("button", { name: "답변 완료", pressed: false }));
    await waitFor(() => {
      expect(fetchMock).toHaveBeenLastCalledWith(
        "/api/admin/inquiries?status=ANSWERED&page=0&size=20",
        { cache: "no-store" },
      );
    });
  });

  it("미답변 문의에 답변을 등록하고 행 상태를 즉시 갱신한다", async () => {
    const answeredInquiry: AdminInquiry = {
      ...sampleInquiries[0],
      status: "ANSWERED",
      answerContent: "금일 오후 택배 발송 예정입니다.",
      answeredBySub: "admin-sub-2",
      answeredAt: "2026-12-17T03:00:00Z",
      updatedAt: "2026-12-17T03:00:00Z",
    };

    const fetchMock = vi.fn().mockImplementation((url: string, init?: RequestInit) => {
      if (init?.method === "PATCH") {
        return Promise.resolve(mockJsonResponse(answeredInquiry));
      }
      return Promise.resolve(mockJsonResponse(sampleInquiries, { "X-Total-Count": "2" }));
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<AdminInquiriesPage />);
    await waitFor(() => {
      expect(screen.getByText("배송 일정이 궁금합니다")).toBeInTheDocument();
    });

    // 답변 작성 패널 열기
    fireEvent.click(screen.getByRole("button", { name: "답변 작성" }));
    const textarea = screen.getByLabelText("문의 201 답변");
    fireEvent.change(textarea, { target: { value: "  금일 오후 택배 발송 예정입니다.  " } });
    fireEvent.click(screen.getByRole("button", { name: "답변 등록" }));

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/admin/inquiries/201/answer",
        expect.objectContaining({
          method: "PATCH",
          body: JSON.stringify({ answerContent: "금일 오후 택배 발송 예정입니다." }),
        }),
      );
    });

    // 응답으로 받은 답변이 행에 반영되고 편집기는 닫힌다
    await waitFor(() => {
      expect(screen.getByText("금일 오후 택배 발송 예정입니다.")).toBeInTheDocument();
    });
    expect(screen.queryByLabelText("문의 201 답변")).not.toBeInTheDocument();
  });
});
