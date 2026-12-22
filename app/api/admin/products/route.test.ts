import { afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { GET } from "./route";

describe("GET /api/admin/products", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("상태·검색어·쪽을 product-api 로 넘기고 전체 개수 헤더를 중계한다", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response("[]", {
        headers: { "Content-Type": "application/json", "X-Total-Count": "131" },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const res = await GET(
      new NextRequest("http://localhost/api/admin/products?status=LIVE&page=2&q=%20a%26b%20", {
        headers: { cookie: "ADMIN_ACCESS_TOKEN=test-jwt" },
      }),
    );

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toContain("/api/products/manage?page=2&size=50&status=LIVE&q=a%26b");
    expect(init.headers.Authorization).toBe("Bearer test-jwt");
    expect(res.headers.get("X-Total-Count")).toBe("131");
  });

  it("잘못된 쪽 번호는 product-api 를 부르지 않고 400", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    const res = await GET(new NextRequest("http://localhost/api/admin/products?page=-1"));

    expect(res.status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
