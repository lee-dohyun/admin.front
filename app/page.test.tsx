import { beforeEach, describe, expect, it, vi } from "vitest";
import { verifyAdminToken } from "@/lib/auth";
import RootPage from "./page";

const { redirectMock, cookieGetMock } = vi.hoisted(() => ({
  redirectMock: vi.fn((path: string) => {
    throw new Error(`NEXT_REDIRECT:${path}`);
  }),
  cookieGetMock: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  redirect: redirectMock,
}));

vi.mock("next/headers", () => ({
  cookies: vi.fn(async () => ({
    get: cookieGetMock,
  })),
}));

vi.mock("@/lib/auth", () => ({
  verifyAdminToken: vi.fn(),
}));

describe("app/page.tsx — 루트(/) 진입 분기 (admin.front#107)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("인증된 staff는 역할과 무관하게 운영 홈(/admin)으로 리다이렉트한다", async () => {
    cookieGetMock.mockReturnValue({ value: "valid-token" });
    vi.mocked(verifyAdminToken).mockResolvedValue({
      email: "order@posselect.com",
      roles: ["ORDER_MANAGER"],
    });

    await expect(RootPage()).rejects.toThrow("NEXT_REDIRECT:/admin");
    expect(redirectMock).toHaveBeenCalledWith("/admin");
  });

  it("쿠키가 없으면 /login으로 리다이렉트한다", async () => {
    cookieGetMock.mockReturnValue(undefined);

    await expect(RootPage()).rejects.toThrow("NEXT_REDIRECT:/login");
    expect(verifyAdminToken).not.toHaveBeenCalled();
    expect(redirectMock).toHaveBeenCalledWith("/login");
  });

  it("토큰 검증에 실패하면 /login으로 리다이렉트한다", async () => {
    cookieGetMock.mockReturnValue({ value: "expired-token" });
    vi.mocked(verifyAdminToken).mockResolvedValue(null);

    await expect(RootPage()).rejects.toThrow("NEXT_REDIRECT:/login");
    expect(redirectMock).toHaveBeenCalledWith("/login");
  });
});
