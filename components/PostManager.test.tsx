// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import PostManager from "./PostManager";
import type { Post } from "@/lib/posts";

const notice: Post = {
  publicId: "9",
  category: "NOTICE",
  title: "추석 안내",
  body: "첫 줄\n둘째 줄",
  postedOn: "2026-08-20",
  published: true,
  updatedAt: "2026-12-22T00:00:00Z",
};

/** GET 은 목록, 쓰기는 statuses 를 차례로 돌려준다. */
function mockApi(list: Post[], ...statuses: number[]) {
  const writes: { url: string; method: string; body: Record<string, unknown> | null }[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      if (!init?.method) return Response.json(list);
      writes.push({ url, method: init.method, body: init.body ? JSON.parse(init.body as string) : null });
      return new Response(null, { status: statuses[writes.length - 1] ?? 200 });
    }),
  );
  return writes;
}

const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("PostManager(gateway#417)", () => {
  it("새 공지는 기본 비공개이고, 실패하면 입력을 두며 같은 내용은 같은 키로 다시 보낸다", async () => {
    const writes = mockApi([notice], 503, 201);
    render(<PostManager kind="notices" />);
    expect(await screen.findByText("추석 안내")).toBeInTheDocument();
    click("새 공지사항");
    click("저장");
    expect(screen.getByRole("alert")).toHaveTextContent("제목을 입력해 주세요.");
    expect(writes).toHaveLength(0);

    type("분류", "MAINTENANCE");
    type("제목", " 긴급 점검 ");
    type("본문", "점검합니다");
    type("게시일", "2026-12-22");
    click("저장");
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("저장하지 못했습니다"));
    expect(screen.getByLabelText("본문")).toHaveValue("점검합니다");
    click("저장");
    expect(await screen.findByRole("status")).toHaveTextContent("비공개라 쇼핑몰에는 보이지 않습니다");

    expect(writes[0]).toEqual({
      url: "/api/admin/notices",
      method: "POST",
      body: {
        requestId: expect.stringMatching(/^[0-9a-f-]{36}$/),
        category: "MAINTENANCE",
        title: "긴급 점검",
        body: "점검합니다",
        postedOn: "2026-12-22",
        published: false,
      },
    });
    expect(writes[1].body).toEqual(writes[0].body);
  });

  it("공지를 비공개로 바꾸고, 삭제는 확인 대화상자를 거친 뒤에만 한다", async () => {
    const writes = mockApi([notice], 200, 204);
    render(<PostManager kind="notices" />);
    await screen.findByText("추석 안내");
    click("추석 안내 수정");
    expect(screen.getByLabelText("본문")).toHaveValue("첫 줄\n둘째 줄");
    fireEvent.click(screen.getByLabelText("쇼핑몰에 게시"));
    click("저장");
    await screen.findByRole("status");
    expect(writes[0]).toMatchObject({ url: "/api/admin/notices/9", method: "PUT", body: { published: false } });

    click("추석 안내 삭제");
    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveTextContent("추석 안내");
    expect(dialog).toHaveTextContent("되돌릴 수 없습니다");
    fireEvent.click(within(dialog).getByRole("button", { name: "취소" }));
    expect(writes).toHaveLength(1);

    click("추석 안내 삭제");
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "삭제" }));
    await waitFor(() => expect(writes[1]).toMatchObject({ url: "/api/admin/notices/9", method: "DELETE" }));
  });

  it("FAQ 는 표시 순서를 숫자로 보내고, 새 글은 맨 뒤 순서로 시작한다", async () => {
    const writes = mockApi(
      [{ publicId: "a", category: "MEMBER", question: "탈퇴는?", answer: "답", sortOrder: 50, published: true, updatedAt: "" }],
      201,
    );
    render(<PostManager kind="faqs" />);
    await screen.findByText("탈퇴는?");
    click("새 FAQ");
    expect(screen.getByLabelText("표시 순서")).toHaveValue("60");
    type("질문", "결제 수단은?");
    type("답변", "카드");
    fireEvent.click(screen.getByLabelText("쇼핑몰에 게시"));
    type("표시 순서", "앞");
    click("저장");
    expect(screen.getByRole("alert")).toHaveTextContent("0~9999");
    type("표시 순서", "5");
    click("저장");
    expect(await screen.findByRole("status")).toHaveTextContent("쇼핑몰에 바로 보입니다");
    expect(writes[0].body).toMatchObject({ category: "DELIVERY", question: "결제 수단은?", answer: "카드", sortOrder: 5, published: true });
  });
});
