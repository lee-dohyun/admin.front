// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import CategoriesPage from "./page";

describe("CategoriesPage (#125)", () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("삭제 시 브라우저 confirm 대신 확인 창을 열고, 취소하면 삭제하지 않는다", async () => {
    const confirmSpy = vi.spyOn(window, "confirm").mockImplementation(() => true);
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
      if (!init?.method) {
        return Response.json([{ id: 3, name: "아우터", parentId: null, sortOrder: 1 }]);
      }
      if (init.method === "DELETE") {
        return new Response(null, { status: 204 });
      }
      return Response.json([]);
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<CategoriesPage />);
    await screen.findByText("아우터", { selector: "span" });

    fireEvent.click(screen.getByRole("button", { name: "삭제" }));
    const dialog = await screen.findByRole("dialog", { name: "카테고리 삭제" });
    expect(dialog).toHaveTextContent("「아우터」 카테고리를 삭제할까요?");
    expect(confirmSpy).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "취소" }));
    expect(screen.queryByRole("dialog")).toBeNull();

    // 다시 열고 삭제 확정
    fireEvent.click(screen.getByRole("button", { name: "삭제" }));
    const dialog2 = await screen.findByRole("dialog", { name: "카테고리 삭제" });
    const confirmBtn = Array.from(dialog2.querySelectorAll("button")).find((b) => b.textContent === "삭제")!;
    fireEvent.click(confirmBtn);

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith("/api/admin/categories/3", { method: "DELETE" });
    });
    expect(await screen.findByRole("status")).toHaveTextContent("「아우터」 카테고리를 삭제했습니다.");
  });
});
