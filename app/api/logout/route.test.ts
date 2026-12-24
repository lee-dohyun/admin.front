// @vitest-environment node
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { revokeAdminRefreshToken } from "@/lib/auth";
import { GET } from "./route";

vi.mock("@/lib/auth", () => ({
  revokeAdminRefreshToken: vi.fn(),
}));

// gateway#283 — 이 앱은 게이트웨이/Traefik 뒤에서 `next start` 로 돈다. 서버가 보는 요청 URL 은
// 사용자가 접속한 주소(admin.posselect.com)가 아니라 컨테이너 호스트(localhost:3000)라서,
// `new URL("/login", request.url)` 로 만든 절대 주소로 리다이렉트하면 사용자가 열리지 않는
// `https://localhost:3000/login` 으로 간다. Location 은 요청 URL 과 무관한 상대 경로여야 한다.
describe("GET /api/logout", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(revokeAdminRefreshToken).mockResolvedValue(undefined);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("/login 으로 상대 경로 리다이렉트한다", async () => {
    const res = await GET(new NextRequest("https://admin.posselect.com/api/logout"));
    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toBe("/login");
    expect(revokeAdminRefreshToken).not.toHaveBeenCalled();
  });

  it("ADMIN_REFRESH_TOKEN 이 있으면 Keycloak 폐기를 호출하고 두 쿠키를 모두 지운다", async () => {
    const req = new NextRequest("https://admin.posselect.com/api/logout", {
      headers: {
        cookie: "ADMIN_ACCESS_TOKEN=acc-1; ADMIN_REFRESH_TOKEN=ref-1",
      },
    });
    const res = await GET(req);

    expect(revokeAdminRefreshToken).toHaveBeenCalledWith("ref-1");
    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toBe("/login");

    const setCookies = res.headers.getSetCookie().join("\n");
    expect(setCookies).toMatch(/ADMIN_ACCESS_TOKEN=;/);
    expect(setCookies).toMatch(/ADMIN_REFRESH_TOKEN=;/);
    expect(setCookies).toMatch(/Max-Age=0|Expires=Thu, 01 Jan 1970/i);
  });
});
