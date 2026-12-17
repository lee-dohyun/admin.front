import { afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { GET } from "./route";
import { PATCH } from "./[id]/visibility/route";

describe("GET /api/admin/reviews", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("필터·페이지 파라미터와 관리자 토큰을 product-api 로 중계하고 X-Total-Count 를 유지한다", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify([{ id: 10, content: "좋아요" }]), {
        status: 200,
        headers: {
          "Content-Type": "application/json",
          "X-Total-Count": "42",
        },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const req = new NextRequest(
      "http://localhost/api/admin/reviews?status=VISIBLE&reportedOnly=true&page=1&size=10",
      { headers: { cookie: "ADMIN_ACCESS_TOKEN=test-jwt" } },
    );
    const res = await GET(req);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toContain("/api/admin/reviews?status=VISIBLE&reportedOnly=true&page=1&size=10");
    expect(init.headers.Authorization).toBe("Bearer test-jwt");
    expect(res.status).toBe(200);
    expect(res.headers.get("X-Total-Count")).toBe("42");
    expect(await res.json()).toEqual([{ id: 10, content: "좋아요" }]);
  });

  it("잘못된 status·reportedOnly·page·size 는 400 으로 차단한다", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    for (const qs of [
      "status=UNKNOWN",
      "reportedOnly=yes",
      "page=-1",
      "size=0",
      "size=500",
    ]) {
      const req = new NextRequest(`http://localhost/api/admin/reviews?${qs}`);
      const res = await GET(req);
      expect(res.status).toBe(400);
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("PATCH /api/admin/reviews/[id]/visibility", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("유효한 id 와 본문을 product-api PATCH /api/admin/reviews/{id}/visibility 로 중계한다", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ id: 7, status: "HIDDEN", hiddenReason: "광고성 글" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const req = new NextRequest("http://localhost/api/admin/reviews/7/visibility", {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        cookie: "ADMIN_ACCESS_TOKEN=staff-token",
      },
      body: JSON.stringify({ status: "HIDDEN", reason: "  광고성 글  " }),
    });
    const res = await PATCH(req, { params: Promise.resolve({ id: "7" }) });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toContain("/api/admin/reviews/7/visibility");
    expect(init.method).toBe("PATCH");
    expect(init.headers.Authorization).toBe("Bearer staff-token");
    expect(JSON.parse(init.body)).toEqual({ status: "HIDDEN", reason: "광고성 글" });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ id: 7, status: "HIDDEN", hiddenReason: "광고성 글" });
  });

  it("잘못된 id 는 404, 잘못된 status 는 400 을 반환한다", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    const badIdReq = new NextRequest("http://localhost/api/admin/reviews/abc/visibility", {
      method: "PATCH",
      body: JSON.stringify({ status: "HIDDEN" }),
    });
    expect((await PATCH(badIdReq, { params: Promise.resolve({ id: "abc" }) })).status).toBe(404);

    const badStatusReq = new NextRequest("http://localhost/api/admin/reviews/7/visibility", {
      method: "PATCH",
      body: JSON.stringify({ status: "INVALID" }),
    });
    expect((await PATCH(badStatusReq, { params: Promise.resolve({ id: "7" }) })).status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
