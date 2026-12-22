// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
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

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("AdminBusinessInquiriesPage", () => {
  it("목록을 보여 주고 종류로 거르며 처리 상태를 바꾼다", async () => {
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
});
