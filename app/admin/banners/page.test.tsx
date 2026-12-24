import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import AdminBannersPage from "./page";

const BANNER = {
  id: 9001, title: "오픈 특별전", subtitle: null, imageUrl: null, link: "/", bgColor: "var(--color-accent)",
  sortOrder: 10, active: true, startsAt: null, endsAt: null,
};

/** 첫 POST 는 실패하고 그다음은 성공하는 서버. */
function stubServer() {
  const posts: { key: string; body: unknown }[] = [];
  vi.stubGlobal("fetch", vi.fn(async (_url: string, init?: RequestInit) => {
    if (init?.method === "DELETE") return new Response(null, { status: 204 });
    if (init?.method !== "POST") return Response.json([BANNER]);
    posts.push({
      key: (init.headers as Record<string, string>)["Idempotency-Key"],
      body: JSON.parse(String(init.body)),
    });
    return posts.length === 1 ? new Response("internal error", { status: 500 }) : Response.json(BANNER, { status: 201 });
  }));
  return posts;
}

describe("배너 관리 화면", () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("목록과 노출 상태를 보여 준다", async () => {
    stubServer();
    render(<AdminBannersPage />);
    expect(await screen.findByText("오픈 특별전")).toBeInTheDocument();
    expect(screen.getByText("노출 중")).toBeInTheDocument();
  });

  it("저장이 실패해 다시 눌러도 같은 키로 보내 배너가 두 개 생기지 않는다", async () => {
    const posts = stubServer();
    render(<AdminBannersPage />);
    fireEvent.click(await screen.findByRole("button", { name: "배너 추가" }));
    fireEvent.change(screen.getByLabelText("제목"), { target: { value: "겨울 기획전" } });
    fireEvent.click(screen.getByRole("button", { name: "저장" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("저장하지 못했습니다");

    fireEvent.click(screen.getByRole("button", { name: "저장" }));
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("배너를 추가했습니다."));
    expect(posts).toHaveLength(2);
    expect(posts[0].key).toBeTruthy();
    expect(posts[1].key).toBe(posts[0].key);
    expect(posts[1].body).toMatchObject({ title: "겨울 기획전", bgColor: "var(--color-accent)", active: true });
  });

  it("삭제는 확인 대화상자를 거친다", async () => {
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) =>
      init?.method === "DELETE" ? new Response(null, { status: 204 }) : Response.json([BANNER]),
    );
    vi.stubGlobal("fetch", fetchMock);
    render(<AdminBannersPage />);
    await screen.findByText("오픈 특별전");
    fireEvent.click(screen.getByRole("button", { name: "삭제" }));

    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveTextContent("오픈 특별전");
    expect(dialog).toHaveTextContent("되돌릴 수 없습니다");
    fireEvent.click(within(dialog).getByRole("button", { name: "취소" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: "삭제" }));
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "삭제" }));
    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith("/api/admin/banners/9001", { method: "DELETE" }),
    );
    expect(await screen.findByRole("status")).toHaveTextContent("배너를 삭제했습니다.");
  });
});
