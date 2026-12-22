import { afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { GET } from "./route";

function mockFetch(res: Response) {
  const fn = vi.fn<(url: string, init: RequestInit) => Promise<Response>>().mockResolvedValue(res);
  vi.stubGlobal("fetch", fn);
  return fn;
}

const call = (qs: string) =>
  GET(new NextRequest(`http://localhost/api/admin/audit-logs?${qs}`, { headers: { cookie: "ADMIN_ACCESS_TOKEN=t" } }));

afterEach(() => vi.unstubAllGlobals());

describe("감사 기록 BFF(gateway#416)", () => {
  it.each([
    ["auth", "auth-api"],
    ["product", "product-api"],
    ["order", "order-api"],
  ])("%s 를 %s 로 조건·토큰과 함께 중계한다", async (service, host) => {
    const fn = mockFetch(Response.json({ items: [], totalCount: 0, page: 1, size: 20 }));
    const res = await call(`service=${service}&page=1&from=2026-12-01&to=2026-12-22&actor=a&action=X&targetId=7&extra=1`);
    expect(res.status).toBe(200);
    const [url, init] = fn.mock.calls[0];
    expect(new URL(url).host).toContain(host);
    expect(url).toContain(
      "/api/admin/audit-logs?page=1&size=20&from=2026-12-01&to=2026-12-22&actor=a&action=X&targetId=7",
    );
    expect(url).not.toContain("extra");
    expect(init.headers).toMatchObject({ Authorization: "Bearer t" });
  });

  it("백엔드의 403 을 그대로 돌려준다", async () => {
    mockFetch(new Response("", { status: 403 }));
    expect((await call("service=order")).status).toBe(403);
  });

  it("허용하지 않는 값은 백엔드를 부르지 않고 거부한다", async () => {
    const fn = mockFetch(Response.json({}));
    for (const qs of ["", "service=evil", "service=order&page=-1", "service=order&size=500", "service=order&from=x"]) {
      expect((await call(qs)).status).toBe(400);
    }
    expect(fn).not.toHaveBeenCalled();
  });
});
