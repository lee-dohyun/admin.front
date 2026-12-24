// @vitest-environment jsdom
import { useSyncExternalStore } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

let currentUrl = "/admin/inquiries";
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
  beforeEach(() => {
    currentUrl = "/admin/inquiries";
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("문의 목록을 렌더링하고 상태 탭 변경 시 주소와 쿼리가 함께 갱신된다", async () => {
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

    // 상태 탭 → 답변 대기(OPEN)
    fireEvent.click(screen.getByRole("link", { name: "답변 대기" }));
    await waitFor(() => {
      expect(fetchMock).toHaveBeenLastCalledWith(
        "/api/admin/inquiries?status=OPEN&page=0&size=20",
        { cache: "no-store" },
      );
    });
    expect(currentUrl).toBe("/admin/inquiries?status=OPEN");

    // 상태 탭 → 답변 완료(ANSWERED)
    fireEvent.click(screen.getByRole("link", { name: "답변 완료" }));
    await waitFor(() => {
      expect(fetchMock).toHaveBeenLastCalledWith(
        "/api/admin/inquiries?status=ANSWERED&page=0&size=20",
        { cache: "no-store" },
      );
    });
    expect(currentUrl).toBe("/admin/inquiries?status=ANSWERED");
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

    const fetchMock = vi.fn().mockImplementation((_url: string, init?: RequestInit) => {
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

    await waitFor(() => {
      expect(screen.getByText("금일 오후 택배 발송 예정입니다.")).toBeInTheDocument();
    });
    expect(screen.queryByLabelText("문의 201 답변")).not.toBeInTheDocument();
  });

  it("조회 실패와 빈 결과를 구분해 표시한다", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response("", { status: 500 }))
      .mockImplementationOnce(() => Promise.resolve(mockJsonResponse([], { "X-Total-Count": "0" })));
    vi.stubGlobal("fetch", fetchMock);
    render(<AdminInquiriesPage />);

    expect(await screen.findByRole("alert")).toHaveTextContent("1:1 문의 목록을 불러오지 못했습니다.");
    fireEvent.click(screen.getByRole("button", { name: "다시 시도" }));
    expect(await screen.findByText("조건에 맞는 1:1 문의가 없습니다")).toBeInTheDocument();
  });
});
