import { afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { GET } from "./route";
import { PATCH } from "./[publicId]/status/route";

const PUBLIC_ID = "019b4000-0000-7000-8000-000000000001";
const cookie = { cookie: "ADMIN_ACCESS_TOKEN=staff-token" };

function mockFetch(res: Response) {
  const fn = vi.fn<(url: string, init: RequestInit) => Promise<Response>>().mockResolvedValue(res);
  vi.stubGlobal("fetch", fn);
  return fn;
}

function patch(publicId: string, body: string) {
  const req = new NextRequest(`http://localhost/api/admin/business-inquiries/${publicId}/status`, {
    method: "PATCH",
    headers: cookie,
    body,
  });
  return PATCH(req, { params: Promise.resolve({ publicId }) });
}

afterEach(() => vi.unstubAllGlobals());

describe("입점·광고 문의 BFF(gateway#412)", () => {
  it("필터와 관리자 토큰을 auth-api 로 중계하고 전체 건수를 돌려준다", async () => {
    const fn = mockFetch(Response.json([], { headers: { "X-Total-Count": "7" } }));
    const res = await GET(
      new NextRequest("http://localhost/api/admin/business-inquiries?type=ADVERTISING&status=RECEIVED&page=2", {
        headers: cookie,
      }),
    );
    expect(fn.mock.calls[0][0]).toContain(
      "/api/admin/business-inquiries?page=2&size=20&type=ADVERTISING&status=RECEIVED",
    );
    expect(fn.mock.calls[0][1].headers).toMatchObject({ Authorization: "Bearer staff-token" });
    expect(res.headers.get("X-Total-Count")).toBe("7");
  });

  it("상태 변경을 중계한다", async () => {
    const fn = mockFetch(Response.json({ status: "COMPLETED" }));
    expect((await patch(PUBLIC_ID, '{"status":"COMPLETED","extra":1}')).status).toBe(200);
    expect(fn.mock.calls[0][0]).toContain(`/api/admin/business-inquiries/${PUBLIC_ID}/status`);
    expect(fn.mock.calls[0][1].body).toBe('{"status":"COMPLETED"}');
  });

  it("허용하지 않는 값은 auth-api 를 부르지 않고 거부한다", async () => {
    const fn = mockFetch(Response.json({}));
    for (const qs of ["type=X", "status=X", "page=-1", "size=500"]) {
      const req = new NextRequest(`http://localhost/api/admin/business-inquiries?${qs}`);
      expect((await GET(req)).status).toBe(400);
    }
    expect((await patch("..%2Fmembers", '{"status":"COMPLETED"}')).status).toBe(404);
    expect((await patch(PUBLIC_ID, '{"status":"X"}')).status).toBe(400);
    expect((await patch(PUBLIC_ID, "{bad")).status).toBe(400);
    expect(fn).not.toHaveBeenCalled();
  });
});
