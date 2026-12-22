import { afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { GET, POST } from "./route";
import { DELETE, PUT } from "./[id]/route";

const headers = { cookie: "ADMIN_ACCESS_TOKEN=staff-token", "Idempotency-Key": "key-1" };
const url = "http://localhost/api/admin/banners";
const ctx = (id: string) => ({ params: Promise.resolve({ id }) });

function stubFetch(response: Response) {
  const mock = vi.fn().mockResolvedValue(response);
  vi.stubGlobal("fetch", mock);
  return mock;
}

describe("배너 API 중계", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("목록·생성에 관리자 토큰과 Idempotency-Key 를 실어 보낸다", async () => {
    let mock = stubFetch(Response.json([{ id: 1 }]));
    expect(await (await GET(new NextRequest(url, { headers }))).json()).toEqual([{ id: 1 }]);
    expect(mock.mock.calls[0][1].headers.Authorization).toBe("Bearer staff-token");

    mock = stubFetch(Response.json({ id: 2 }, { status: 201 }));
    const res = await POST(new NextRequest(url, { method: "POST", headers, body: '{"title":"a"}' }));
    expect(res.status).toBe(201);
    expect(mock.mock.calls[0][1].headers["Idempotency-Key"]).toBe("key-1");
    expect(mock.mock.calls[0][1].body).toBe('{"title":"a"}');
  });

  it("수정 거부 사유를 그대로 돌려주고 삭제 204 를 중계한다", async () => {
    let mock = stubFetch(new Response("배경색은 목록에 있는 색만 고를 수 있습니다.", { status: 400 }));
    const put = await PUT(new NextRequest(`${url}/7`, { method: "PUT", headers, body: "{}" }), ctx("7"));
    expect(put.status).toBe(400);
    expect(await put.text()).toContain("배경색");
    expect(mock.mock.calls[0][0]).toMatch(/\/api\/admin\/banners\/7$/);

    mock = stubFetch(new Response(null, { status: 204 }));
    expect((await DELETE(new NextRequest(`${url}/7`, { method: "DELETE", headers }), ctx("7"))).status).toBe(204);
    expect(mock.mock.calls[0][1].method).toBe("DELETE");
  });

  it("숫자가 아닌 id 는 백엔드로 보내지 않는다", async () => {
    const mock = stubFetch(new Response(null));
    expect((await DELETE(new NextRequest(`${url}/x`, { method: "DELETE", headers }), ctx("../products/1"))).status).toBe(404);
    expect(mock).not.toHaveBeenCalled();
  });
});
