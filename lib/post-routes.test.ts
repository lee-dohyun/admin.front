import { afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { collectionRoutes, itemRoutes } from "./post-routes";

function mockFetch(status: number, body: string | null = null) {
  const fn = vi.fn<(url: string, init: RequestInit) => Promise<Response>>(async () => new Response(body, { status }));
  vi.stubGlobal("fetch", fn);
  return fn;
}

const request = (method: string, body?: string) =>
  new NextRequest("https://admin.posselect.com/x", { method, body, headers: { cookie: "ADMIN_ACCESS_TOKEN=tok" } });
const params = (publicId: string) => ({ params: Promise.resolve({ publicId }) });

afterEach(() => vi.unstubAllGlobals());

describe("공지사항·FAQ 중계(gateway#417)", () => {
  it("토큰과 본문을 실어 보내고 상태를 그대로 돌려준다", async () => {
    const fn = mockFetch(201, "{}");
    const res = await collectionRoutes("notices").POST(request("POST", '{"title":"a"}'));
    expect(res.status).toBe(201);
    const [url, init] = fn.mock.calls[0];
    expect(url).toMatch(/\/api\/admin\/notices$/);
    expect(init).toMatchObject({ method: "POST", body: '{"title":"a"}', headers: { Authorization: "Bearer tok" } });
  });

  it("삭제의 204 를 그대로 돌려준다", async () => {
    const fn = mockFetch(204);
    const res = await itemRoutes("faqs").DELETE(request("DELETE"), params("019b4000-0000-7000-8000-000000000001"));
    expect(res.status).toBe(204);
    expect(fn.mock.calls[0][0]).toMatch(/\/api\/admin\/faqs\/019b4000-0000-7000-8000-000000000001$/);
  });

  it("글 주소가 아닌 값은 백엔드로 보내지 않고 404", async () => {
    const fn = mockFetch(200);
    const res = await itemRoutes("notices").PUT(request("PUT", "{}"), params("../members/1"));
    expect(res.status).toBe(404);
    expect(fn).not.toHaveBeenCalled();
  });
});
