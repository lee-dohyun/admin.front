import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { POST } from "./route";
import { POST as sendOtp } from "./send-otp/route";

const request = (body: string) =>
  new NextRequest("https://admin.posselect.com/api/signup", { method: "POST", body });

afterEach(() => vi.unstubAllGlobals());

describe("가입 신청 중계", () => {
  it("화면이 쓰는 칸만 넘기고 역할·상태는 버린다", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 202 }));
    vi.stubGlobal("fetch", fetchMock);

    const res = await POST(request(JSON.stringify({ email: "a@example.com", roles: ["SYSTEM_ADMIN"], status: "APPROVED" })));

    expect(res.status).toBe(202);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toMatch(/\/internal\/staff-signup$/);
    expect(JSON.parse(init.body)).toEqual({ email: "a@example.com" });
  });

  it("재발송 제한의 상태·문구·Retry-After 를 그대로 돌려준다", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(Response.json({ error: "잠시 후" }, { status: 429, headers: { "Retry-After": "42" } })),
    );
    const res = await sendOtp(request('{"email":"a@example.com"}'));
    expect(res.status).toBe(429);
    expect(res.headers.get("Retry-After")).toBe("42");
    expect(await res.json()).toEqual({ error: "잠시 후" });
  });

  it("본문이 JSON 이 아니면 400, auth.api 에 닿지 않으면 502", async () => {
    const fetchMock = vi.fn().mockRejectedValue(new Error("down"));
    vi.stubGlobal("fetch", fetchMock);
    expect((await POST(request("x"))).status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
    expect((await POST(request("{}"))).status).toBe(502);
  });
});
