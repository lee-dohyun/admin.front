// @vitest-environment jsdom
import { useSyncExternalStore } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

let currentUrl = "/admin/business-inquiries";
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

import AdminBusinessInquiriesPage from "./page";
import type { BusinessInquiry } from "@/lib/business-inquiries";

const inquiry: BusinessInquiry = {
  publicId: "019b4000-0000-7000-8000-000000000001",
  type: "PARTNERSHIP",
  companyName: "테스트상사",
  contactName: "홍길동",
  phone: "02-1234-5678",
  email: "hong@example.com",
  content: "입점하고 싶습니다",
  status: "RECEIVED",
  createdAt: "2026-12-22T03:00:00Z",
  updatedAt: "2026-12-22T03:00:00Z",
};

beforeEach(() => {
  currentUrl = "/admin/business-inquiries";
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("AdminBusinessInquiriesPage", () => {
  it("목록을 보여 주고 종류·상태 탭으로 거르며 처리 상태를 바꾼다", async () => {
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) =>
      init?.method === "PATCH"
        ? Response.json({ ...inquiry, status: "REVIEWING" })
        : Response.json([inquiry], { headers: { "X-Total-Count": "1" } }),
    );
    vi.stubGlobal("fetch", fetchMock);
    render(<AdminBusinessInquiriesPage />);

    expect(await screen.findByText("입점하고 싶습니다")).toBeInTheDocument();
    expect(screen.getByText("총 1건")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("종류"), { target: { value: "PARTNERSHIP" } });
    await waitFor(() =>
      expect(fetchMock).toHaveBeenLastCalledWith(
        "/api/admin/business-inquiries?page=0&size=20&type=PARTNERSHIP",
        { cache: "no-store" },
      ),
    );
    expect(currentUrl).toBe("/admin/business-inquiries?type=PARTNERSHIP");

    fireEvent.click(screen.getByRole("link", { name: "접수" }));
    await waitFor(() =>
      expect(currentUrl).toBe("/admin/business-inquiries?type=PARTNERSHIP&status=RECEIVED"),
    );

    const select = await screen.findByLabelText("테스트상사 처리 상태");
    fireEvent.change(select, { target: { value: "REVIEWING" } });
    await waitFor(() => expect(select).toHaveValue("REVIEWING"));
    expect(fetchMock).toHaveBeenLastCalledWith(
      `/api/admin/business-inquiries/${inquiry.publicId}/status`,
      expect.objectContaining({ method: "PATCH", body: '{"status":"REVIEWING"}' }),
    );
  });

  it("상태 변경이 실패하면 원래 상태로 두고 알린다", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: string, init?: RequestInit) =>
        init?.method === "PATCH" ? new Response("", { status: 500 }) : Response.json([inquiry]),
      ),
    );
    render(<AdminBusinessInquiriesPage />);
    const select = await screen.findByLabelText("테스트상사 처리 상태");
    fireEvent.change(select, { target: { value: "COMPLETED" } });
    expect(await screen.findByRole("alert")).toHaveTextContent("처리 상태를 바꾸지 못했습니다.");
    expect(select).toHaveValue("RECEIVED");
  });

  it("조회 실패와 빈 결과를 구분해 표시한다", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValueOnce(new Response("", { status: 500 }))
        .mockResolvedValueOnce(Response.json([], { headers: { "X-Total-Count": "0" } })),
    );
    render(<AdminBusinessInquiriesPage />);
    expect(await screen.findByRole("alert")).toHaveTextContent("문의 목록을 불러오지 못했습니다.");
    fireEvent.click(screen.getByRole("button", { name: "다시 시도" }));
    expect(await screen.findByText("조건에 맞는 문의가 없습니다")).toBeInTheDocument();
  });
});
