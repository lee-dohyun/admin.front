// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import AdminMemberGradesPage from "./page";

const policies = [
  { code: "NORMAL", name: "일반", discountRate: 0, minSpendAmount: 0, sortOrder: 1, isDefault: true },
  { code: "VIP", name: "우수", discountRate: 5, minSpendAmount: 100000, sortOrder: 2, isDefault: false },
];

describe("AdminMemberGradesPage", () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("등급 목록을 보여 주고 삭제는 확인 대화상자를 거친다", async () => {
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) =>
      init?.method === "DELETE"
        ? new Response(null, { status: 204 })
        : Response.json({ items: policies }),
    );
    vi.stubGlobal("fetch", fetchMock);
    render(<AdminMemberGradesPage />);

    expect(await screen.findByText("VIP")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "삭제" }));

    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveTextContent("우수(VIP)");
    expect(dialog).toHaveTextContent("되돌릴 수 없습니다");
    fireEvent.click(within(dialog).getByRole("button", { name: "취소" }));
    expect(fetchMock).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: "삭제" }));
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "삭제" }));
    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith("/api/admin/member-grades/VIP", { method: "DELETE" }),
    );
    expect(await screen.findByRole("status")).toHaveTextContent("VIP 등급을 삭제했습니다.");
  });

  it("조회 실패와 빈 결과를 구분해 표시한다", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response("", { status: 500 }))
      .mockResolvedValueOnce(Response.json({ items: [] }));
    vi.stubGlobal("fetch", fetchMock);
    render(<AdminMemberGradesPage />);

    expect(await screen.findByRole("alert")).toHaveTextContent("등급 목록을 불러오지 못했습니다.");
    fireEvent.click(screen.getByRole("button", { name: "다시 시도" }));
    expect(await screen.findByText("등록된 등급이 없습니다")).toBeInTheDocument();
  });
});
