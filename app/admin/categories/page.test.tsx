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

  it("순서를 바꾸면 초점이 같은 버튼에 남고, 다시 읽은 목록 기준 위치를 화면과 상태 영역에 알린다 (#139)", async () => {
    let list = [
      { id: 1, name: "아우터", parentId: null, sortOrder: 1 },
      { id: 2, name: "상의", parentId: null, sortOrder: 2 },
      { id: 3, name: "하의", parentId: null, sortOrder: 3 },
    ];
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (init?.method === "PUT") {
        const id = Number(url.split("/").pop());
        const body = JSON.parse(String(init.body));
        list = list.map((c) => (c.id === id ? { ...c, ...body } : c)).sort((a, b) => a.sortOrder - b.sortOrder);
      }
      return Response.json(list);
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<CategoriesPage />);
    const up = await screen.findByRole("button", { name: "하의 위로" });
    up.focus();

    fireEvent.click(up);
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("「하의」 순서를 3개 중 2번째로 바꿨습니다."));
    expect(screen.getByRole("button", { name: "하의 위로" })).toHaveFocus();

    fireEvent.click(screen.getByRole("button", { name: "하의 위로" }));
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("3개 중 1번째"));
    const atTop = screen.getByRole("button", { name: "하의 위로" });
    expect(atTop).toHaveFocus();
    expect(atTop).toHaveAttribute("aria-disabled", "true");

    // 맨 위에서 더 눌러도 저장 요청을 보내지 않는다.
    const calls = fetchMock.mock.calls.length;
    fireEvent.click(atTop);
    expect(fetchMock).toHaveBeenCalledTimes(calls);
  });
});
