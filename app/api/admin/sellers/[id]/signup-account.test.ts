import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const partner = vi.hoisted(() => ({
  findPartnerAccount: vi.fn(),
  issuePartnerAccount: vi.fn(),
  resetPartnerPassword: vi.fn(),
  PartnerAccountError: class extends Error {},
}));
vi.mock("@/lib/partner-accounts", () => partner);
vi.mock("@/lib/auth", () => ({ verifyAdminToken: async () => ({ userId: "staff" }) }));

import { POST as issue } from "./account/route";
import { POST as transition } from "./transition/route";

const ctx = { params: Promise.resolve({ id: "7" }) };
const account = { id: "k1", username: "shop@example.com", email: "shop@example.com", enabled: true };

function post(body: unknown = {}) {
  return new NextRequest("https://admin.posselect.com/api/admin/sellers/7", {
    method: "POST",
    headers: { Cookie: "ADMIN_ACCESS_TOKEN=t" },
    body: JSON.stringify(body),
  });
}

/** product.api 는 정해진 상태로 답하고, auth.api 의 계정 열기 응답만 바꾼다. */
function stubBackends(sellerStatus: string, openAccount: () => Response | Promise<Response>) {
  const fetchMock = vi.fn(async (url: string) => {
    if (url.includes("/api/admin/partner-signups/")) return openAccount();
    if (url.endsWith("/transition")) return Response.json({ id: 7 });
    return Response.json({ seller: { id: 7, name: "상점", email: "shop@example.com", status: sellerStatus } });
  });
  vi.stubGlobal("fetch", fetchMock);
  return () => fetchMock.mock.calls.filter(([url]) => url.includes("/partner-signups/"));
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "info").mockImplementation(() => {});
  partner.findPartnerAccount.mockResolvedValue(account);
  partner.issuePartnerAccount.mockResolvedValue({ account, initialPassword: "generated" });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("승인과 가입 신청 계정", () => {
  it("승인하면 이 판매자의 가입 신청 계정을 연다", async () => {
    const opened = stubBackends("IN_REVIEW", () => Response.json({ username: "shop@example.com" }, { status: 201 }));
    const res = await transition(post({ toStatus: "ACTIVE" }), ctx);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ signupAccount: { status: "opened", username: "shop@example.com" } });
    expect(opened()[0][0]).toMatch(/\/api\/admin\/partner-signups\/7\/account$/);
  });

  it("계정을 못 열어도 끝난 승인을 실패로 답하지 않고 이유를 알린다", async () => {
    stubBackends("IN_REVIEW", () => Promise.reject(new Error("down")));
    const res = await transition(post({ toStatus: "ACTIVE" }), ctx);
    expect(res.status).toBe(200);
    expect((await res.json()).signupAccount.status).toBe("failed");
  });

  it("승인이 아닌 상태 변경은 계정을 건드리지 않는다", async () => {
    const opened = stubBackends("SUBMITTED", () => Response.json({}));
    expect((await transition(post({ toStatus: "IN_REVIEW" }), ctx)).status).toBe(200);
    expect(opened()).toHaveLength(0);
  });
});

describe("파트너 계정 발급", () => {
  it("화면으로 신청한 판매자는 신청 때 비밀번호로 열고 초기 비밀번호를 만들지 않는다", async () => {
    stubBackends("ACTIVE", () => Response.json({ username: "shop@example.com" }, { status: 201 }));
    const res = await issue(post(), ctx);
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ account, initialPassword: null });
    expect(partner.issuePartnerAccount).not.toHaveBeenCalled();
  });

  it("담당 직원이 등록한 판매자(신청 없음)는 지금처럼 초기 비밀번호를 발급한다", async () => {
    stubBackends("ACTIVE", () => new Response(null, { status: 404 }));
    const res = await issue(post(), ctx);
    expect(res.status).toBe(201);
    expect((await res.json()).initialPassword).toBe("generated");
  });

  it("가입 신청 확인에 실패하면 다른 비밀번호로 계정을 만들지 않는다", async () => {
    stubBackends("ACTIVE", () => new Response("", { status: 503 }));
    expect((await issue(post(), ctx)).status).toBe(409);
    expect(partner.issuePartnerAccount).not.toHaveBeenCalled();
  });
});
