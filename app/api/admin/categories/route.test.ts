import { afterEach, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { GET } from "./route";

afterEach(() => vi.restoreAllMocks());

it("숨긴 카테고리까지 받도록 관리자 토큰을 실어 조회한다(gateway#447)", async () => {
  const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("[]", { status: 200 }));
  await GET(new NextRequest("http://localhost/api/admin/categories", { headers: { cookie: "ADMIN_ACCESS_TOKEN=t" } }));
  const headers = fetchSpy.mock.calls[0][1]?.headers as Record<string, string>;
  expect(headers.Authorization).toBe("Bearer t");
});
