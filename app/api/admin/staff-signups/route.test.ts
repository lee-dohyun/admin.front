import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { GET } from "./route";
import { POST } from "./[publicId]/[decision]/route";

const ID = "019b4000-0000-7000-8000-000000000001";
const cookie = { cookie: "ADMIN_ACCESS_TOKEN=staff-token" };

function mockFetch(res: Response) {
  const fn = vi.fn<(url: string, init: RequestInit) => Promise<Response>>().mockResolvedValue(res);
  vi.stubGlobal("fetch", fn);
  return fn;
}
const post = (publicId: string, decision: string, body = "{}") =>
  POST(new NextRequest("http://localhost/x", { method: "POST", headers: cookie, body }), {
    params: Promise.resolve({ publicId, decision }),
  });

afterEach(() => vi.unstubAllGlobals());

describe("직원 가입 신청 BFF(gateway#434)", () => {
  it("상태로 거른 목록과 전체 건수를 돌려준다", async () => {
    const fn = mockFetch(Response.json([], { headers: { "X-Total-Count": "3" } }));
    const res = await GET(new NextRequest("http://localhost/x?status=PENDING&page=1", { headers: cookie }));
    expect(fn.mock.calls[0][0]).toMatch(/\/api\/admin\/staff-signups\?page=1&size=20&status=PENDING$/);
    expect(fn.mock.calls[0][1].headers).toMatchObject({ Authorization: "Bearer staff-token" });
    expect(res.headers.get("X-Total-Count")).toBe("3");
    expect((await GET(new NextRequest("http://localhost/x?status=ALL", { headers: cookie }))).status).toBe(400);
  });

  it("승인은 고른 역할만 넘긴다", async () => {
    const fn = mockFetch(Response.json({}));
    await post(ID, "approve", '{"roles":["ORDER_MANAGER"],"email":"x@example.com"}');
    expect(fn.mock.calls[0][0]).toMatch(new RegExp(`/staff-signups/${ID}/approve$`));
    expect(JSON.parse(String(fn.mock.calls[0][1].body))).toEqual({ roles: ["ORDER_MANAGER"] });
  });

  it("SYSTEM_ADMIN·빈 역할·없는 동작·잘못된 번호는 auth.api 를 부르지 않는다", async () => {
    const fn = mockFetch(Response.json({}));
    expect((await post(ID, "approve", '{"roles":["SYSTEM_ADMIN"]}')).status).toBe(400);
    expect((await post(ID, "approve", '{"roles":[]}')).status).toBe(400);
    expect((await post(ID, "delete")).status).toBe(404);
    expect((await post("1", "reject")).status).toBe(404);
    expect(fn).not.toHaveBeenCalled();
  });
});
