// @vitest-environment node
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { requestAdminToken } from "@/lib/auth";
import { POST } from "./route";

vi.mock("@/lib/auth", () => ({
  requestAdminToken: vi.fn(),
}));

describe("POST /api/login", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("잘못된 JSON 본문은 400을 반환한다", async () => {
    const req = new NextRequest("https://admin.posselect.com/api/login", {
      method: "POST",
      body: "{bad",
      headers: { "content-type": "application/json" },
    });
    const res = await POST(req);
    expect(res.status).toBe(400);
    expect(requestAdminToken).not.toHaveBeenCalled();
  });

  it("아이디 또는 비밀번호가 비어 있으면 400을 반환한다", async () => {
    const req = new NextRequest("https://admin.posselect.com/api/login", {
      method: "POST",
      body: JSON.stringify({ username: "staff" }),
      headers: { "content-type": "application/json" },
    });
    const res = await POST(req);
    expect(res.status).toBe(400);
    expect(requestAdminToken).not.toHaveBeenCalled();
  });

  it("인증 실패(null) 시 401을 반환한다", async () => {
    vi.mocked(requestAdminToken).mockResolvedValue(null);
    const req = new NextRequest("https://admin.posselect.com/api/login", {
      method: "POST",
      body: JSON.stringify({ username: "staff", password: "wrong" }),
      headers: { "content-type": "application/json" },
    });
    const res = await POST(req);
    expect(res.status).toBe(401);
  });

  it("로그인 성공 시 액세스 쿠키와 갱신 쿠키(최대 30분)를 모두 심는다", async () => {
    vi.mocked(requestAdminToken).mockResolvedValue({
      access_token: "acc-1",
      expires_in: 300,
      refresh_token: "ref-1",
      refresh_expires_in: 3600,
    });
    const req = new NextRequest("https://admin.posselect.com/api/login", {
      method: "POST",
      body: JSON.stringify({ username: "staff", password: "ok" }),
      headers: { "content-type": "application/json" },
    });
    const res = await POST(req);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(requestAdminToken).toHaveBeenCalledWith({
      grant_type: "password",
      username: "staff",
      password: "ok",
    });

    const setCookies = res.headers.getSetCookie().join("\n");
    expect(setCookies).toMatch(/ADMIN_ACCESS_TOKEN=acc-1;/);
    expect(setCookies).toMatch(/Max-Age=300/i);
    expect(setCookies).toMatch(/ADMIN_REFRESH_TOKEN=ref-1;/);
    expect(setCookies).toMatch(/Max-Age=1800/i);
  });
});
