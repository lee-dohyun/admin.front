import { afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { GET } from "./route";
import { PATCH } from "./[id]/answer/route";

describe("GET /api/admin/inquiries", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("필터·페이지 파라미터와 관리자 토큰을 auth-api 로 중계하고 X-Total-Count 를 유지한다", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify([{ id: 10, title: "배송 문의", status: "OPEN" }]), {
        status: 200,
        headers: {
          "Content-Type": "application/json",
          "X-Total-Count": "27",
        },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const req = new NextRequest(
      "http://localhost/api/admin/inquiries?status=OPEN&page=1&size=10",
      { headers: { cookie: "ADMIN_ACCESS_TOKEN=test-jwt" } },
    );
    const res = await GET(req);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toContain("/api/admin/inquiries?status=OPEN&page=1&size=10");
    expect(init.headers.Authorization).toBe("Bearer test-jwt");
    expect(res.status).toBe(200);
    expect(res.headers.get("X-Total-Count")).toBe("27");
    expect(await res.json()).toEqual([{ id: 10, title: "배송 문의", status: "OPEN" }]);
  });

  it("잘못된 status·page·size 는 400 으로 차단한다", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    for (const qs of ["status=UNKNOWN", "page=-1", "size=0", "size=500"]) {
      const req = new NextRequest(`http://localhost/api/admin/inquiries?${qs}`);
      const res = await GET(req);
      expect(res.status).toBe(400);
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("PATCH /api/admin/inquiries/[id]/answer", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("유효한 id 와 답변 본문을 auth-api PATCH /api/admin/inquiries/{id}/answer 로 중계한다", async () => {
    const updated = {
      id: 7,
      status: "ANSWERED",
      answerContent: "오늘 출고 예정입니다.",
    };
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify(updated), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const req = new NextRequest("http://localhost/api/admin/inquiries/7/answer", {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        cookie: "ADMIN_ACCESS_TOKEN=staff-token",
      },
      body: JSON.stringify({ answerContent: "  오늘 출고 예정입니다.  " }),
    });
    const res = await PATCH(req, { params: Promise.resolve({ id: "7" }) });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toContain("/api/admin/inquiries/7/answer");
    expect(init.method).toBe("PATCH");
    expect(init.headers.Authorization).toBe("Bearer staff-token");
    expect(JSON.parse(init.body)).toEqual({ answerContent: "오늘 출고 예정입니다." });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(updated);
  });

  it("잘못된 id 는 404, 빈 answerContent 나 잘못된 JSON 은 400 을 반환한다", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    const badIdReq = new NextRequest("http://localhost/api/admin/inquiries/abc/answer", {
      method: "PATCH",
      body: JSON.stringify({ answerContent: "답변" }),
    });
    expect((await PATCH(badIdReq, { params: Promise.resolve({ id: "abc" }) })).status).toBe(404);

    const emptyAnswerReq = new NextRequest("http://localhost/api/admin/inquiries/7/answer", {
      method: "PATCH",
      body: JSON.stringify({ answerContent: "   " }),
    });
    expect((await PATCH(emptyAnswerReq, { params: Promise.resolve({ id: "7" }) })).status).toBe(
      400,
    );

    const badJsonReq = new NextRequest("http://localhost/api/admin/inquiries/7/answer", {
      method: "PATCH",
      body: "{bad-json",
    });
    expect((await PATCH(badJsonReq, { params: Promise.resolve({ id: "7" }) })).status).toBe(400);

    expect(fetchMock).not.toHaveBeenCalled();
  });
});
