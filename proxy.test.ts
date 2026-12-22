import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type AdminClaims, verifyAdminToken } from "@/lib/auth";
import { config, proxy } from "./proxy";

vi.mock("@/lib/auth", () => ({
  verifyAdminToken: vi.fn(),
}));

/**
 * 테스트용 NextRequest를 생성한다.
 *
 * `proxy` 미들웨어가 읽는 `ADMIN_ACCESS_TOKEN` 쿠키 유무를 제어해
 * 미인증·검증 실패·인증 완료 시나리오를 재현하기 위함이다.
 *
 * @author Admin Frontend Test Engineer
 * @since 2026-12-18
 * @see {@link https://github.com/lee-dohyun/gateway/issues/208}
 */
function createRequest(pathname: string, token?: string): NextRequest {
  const url = `https://admin.posselect.com${pathname}`;
  if (!token) {
    return new NextRequest(url);
  }
  return new NextRequest(url, {
    headers: {
      cookie: `ADMIN_ACCESS_TOKEN=${token}`,
    },
  });
}

/**
 * 지정한 역할을 가진 유효한 staff 클레임을 반환하도록 `verifyAdminToken`을 모킹한다.
 *
 * @author Admin Frontend Test Engineer
 * @since 2026-12-18
 * @see {@link https://github.com/lee-dohyun/gateway/issues/208}
 */
function mockAuthenticatedRoles(roles: string[]): void {
  const claims: AdminClaims = {
    email: "staff@posselect.com",
    name: "Staff User",
    roles,
  };
  vi.mocked(verifyAdminToken).mockResolvedValue(claims);
}

/**
 * 경로 유형(페이지 vs API)에 따라 403 거부 응답 포맷을 함께 검증한다.
 *
 * @author Admin Frontend Test Engineer
 * @since 2026-12-18
 * @see {@link https://github.com/lee-dohyun/gateway/issues/208}
 */
async function expectForbidden(pathname: string): Promise<void> {
  const res = await proxy(createRequest(pathname, "valid-token"));
  expect(res.status).toBe(403);
  if (pathname.startsWith("/api/")) {
    expect(await res.json()).toEqual({ error: "forbidden" });
  } else {
    expect(await res.text()).toBe("Forbidden - Access Denied");
  }
}

describe("proxy 미들웨어 (인증 + deny-by-default RBAC)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(console, "warn").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe("matcher 설정", () => {
    it("관리자 페이지와 관리자 API 경로 프리픽스를 모두 포함한다", () => {
      expect(config.matcher).toContain("/admin/:path*");
      expect(config.matcher).toContain("/api/admin/:path*");
    });
  });

  describe("인증 검사", () => {
    it("토큰이 없으면 /admin 페이지 요청도 /login으로 307 리다이렉트한다", async () => {
      const res = await proxy(createRequest("/admin"));

      expect(res.status).toBe(307);
      const location = res.headers.get("location");
      expect(location).not.toBeNull();
      expect(new URL(location!).pathname).toBe("/login");
      expect(verifyAdminToken).not.toHaveBeenCalled();
    });

    it("토큰이 없으면 페이지 요청은 /login으로 307 리다이렉트한다", async () => {
      const res = await proxy(createRequest("/admin/products"));

      expect(res.status).toBe(307);
      const location = res.headers.get("location");
      expect(location).not.toBeNull();
      expect(new URL(location!).pathname).toBe("/login");
      expect(verifyAdminToken).not.toHaveBeenCalled();
    });

    it("토큰이 없으면 API 요청은 401 unauthorized JSON을 반환한다", async () => {
      const res = await proxy(createRequest("/api/admin/products"));

      expect(res.status).toBe(401);
      expect(await res.json()).toEqual({ error: "unauthorized" });
      expect(verifyAdminToken).not.toHaveBeenCalled();
    });

    it("토큰 검증이 실패하면(null) 페이지는 /login으로 307 리다이렉트한다", async () => {
      vi.mocked(verifyAdminToken).mockResolvedValue(null);

      const res = await proxy(createRequest("/admin/products", "invalid-token"));

      expect(verifyAdminToken).toHaveBeenCalledWith("invalid-token");
      expect(res.status).toBe(307);
      expect(new URL(res.headers.get("location")!).pathname).toBe("/login");
    });

    it("토큰 검증이 실패하면(null) API는 401 unauthorized JSON을 반환한다", async () => {
      vi.mocked(verifyAdminToken).mockResolvedValue(null);

      const res = await proxy(
        createRequest("/api/admin/products", "invalid-token")
      );

      expect(verifyAdminToken).toHaveBeenCalledWith("invalid-token");
      expect(res.status).toBe(401);
      expect(await res.json()).toEqual({ error: "unauthorized" });
    });
  });

  describe("deny-by-default (미등록 경로 거부)", () => {
    it("등록되지 않은 페이지는 SYSTEM_ADMIN이어도 403 텍스트를 반환한다", async () => {
      mockAuthenticatedRoles(["SYSTEM_ADMIN"]);

      const res = await proxy(createRequest("/admin/unknown", "valid-token"));

      expect(res.status).toBe(403);
      expect(await res.text()).toBe("Forbidden - Access Denied");
    });

    it("등록되지 않은 API는 SYSTEM_ADMIN이어도 403 forbidden JSON을 반환한다", async () => {
      mockAuthenticatedRoles(["SYSTEM_ADMIN"]);

      const res = await proxy(
        createRequest("/api/admin/unknown", "valid-token")
      );

      expect(res.status).toBe(403);
      expect(await res.json()).toEqual({ error: "forbidden" });
    });
  });

  describe("접두사 경계 우회 방지", () => {
    it("/api/admin/products-secret은 PRODUCT_MANAGER와 SYSTEM_ADMIN 모두 403으로 거부한다", async () => {
      for (const role of ["PRODUCT_MANAGER", "SYSTEM_ADMIN"]) {
        mockAuthenticatedRoles([role]);
        await expectForbidden("/api/admin/products-secret");
      }
    });

    it("/admin/products-secret은 PRODUCT_MANAGER와 SYSTEM_ADMIN 모두 403으로 거부한다", async () => {
      for (const role of ["PRODUCT_MANAGER", "SYSTEM_ADMIN"]) {
        mockAuthenticatedRoles([role]);
        await expectForbidden("/admin/products-secret");
      }
    });
  });

  describe("역할별 허용/차단 매트릭스", () => {
    const matrix: Array<{
      role: string;
      allowed: string[];
      denied: string[];
    }> = [
      {
        role: "PRODUCT_MANAGER",
        allowed: [
          "/admin",
          "/admin/products",
          "/api/admin/products",
          "/api/admin/upload",
          "/admin/submissions",
          "/admin/categories",
          "/admin/reviews",
        ],
        denied: [
          "/admin/orders",
          "/api/admin/orders",
          "/admin/members",
          "/api/admin/members",
          "/admin/sellers",
        ],
      },
      {
        role: "ORDER_MANAGER",
        allowed: [
          "/admin",
          "/admin/orders",
          "/api/admin/orders",
          "/admin/orders/claims",
          "/api/admin/orders/claims",
        ],
        denied: ["/admin/products", "/api/admin/products"],
      },
      {
        role: "MEMBER_MANAGER",
        allowed: [
          "/admin",
          "/admin/members",
          "/api/admin/members",
          "/admin/member-grades",
          "/api/admin/member-grades",
          "/admin/inquiries",
          "/api/admin/inquiries",
        ],
        denied: ["/admin/products", "/api/admin/orders"],
      },
      {
        role: "PARTNER",
        allowed: ["/admin", "/admin/sellers", "/api/admin/sellers"],
        denied: ["/admin/products", "/api/admin/products"],
      },
      {
        role: "SYSTEM_ADMIN",
        allowed: [
          "/admin",
          "/admin/products",
          "/api/admin/products",
          "/api/admin/upload",
          "/admin/submissions",
          "/api/admin/submissions",
          "/admin/sellers",
          "/api/admin/sellers",
          "/admin/categories",
          "/api/admin/categories",
          "/admin/reviews",
          "/api/admin/reviews",
          "/admin/orders",
          "/api/admin/orders",
          "/admin/orders/claims",
          "/api/admin/orders/claims",
          "/admin/members",
          "/api/admin/members",
          "/admin/member-grades",
          "/api/admin/member-grades",
          "/admin/inquiries",
          "/api/admin/inquiries",
        ],
        denied: [],
      },
    ];

    for (const { role, allowed, denied } of matrix) {
      it(`${role} 역할은 허용 경로를 통과(200)시킨다`, async () => {
        mockAuthenticatedRoles([role]);

        for (const pathname of allowed) {
          const res = await proxy(createRequest(pathname, "valid-token"));
          expect(res.status, `${role} should allow ${pathname}`).toBe(200);
        }
      });

      if (denied.length > 0) {
        it(`${role} 역할은 타 도메인 경로를 차단(403)한다`, async () => {
          mockAuthenticatedRoles([role]);

          for (const pathname of denied) {
            await expectForbidden(pathname);
          }
        });
      }
    }

    it("역할이 없는 인증 사용자는 /admin은 통과하고 역할이 필요한 경로는 403으로 차단한다", async () => {
      mockAuthenticatedRoles([]);

      const homeRes = await proxy(createRequest("/admin", "valid-token"));
      expect(homeRes.status).toBe(200);

      await expectForbidden("/admin/products");
      await expectForbidden("/api/admin/products");
      await expectForbidden("/admin/unknown");
    });
  });

  describe("거부 로그", () => {
    it.each(["/admin/members", "/admin/unregistered-menu"])("%s: 이메일·속성 값 대신 사용자 ID 를 남긴다", async (path) => {
      vi.mocked(verifyAdminToken).mockResolvedValue({
        userId: "6f1e12c0-0000-4000-8000-000000000001",
        email: "staff@posselect.com",
        roles: [],
        attributes: { phone_number: "010-1234-5678" },
      });
      expect((await proxy(createRequest(path, "valid-token"))).status).toBe(403);
      const logged = vi.mocked(console.warn).mock.calls.flat().join(" ");
      expect(logged).toContain("6f1e12c0-0000-4000-8000-000000000001");
      expect(logged).not.toMatch(/staff@posselect\.com|010-1234-5678/);
    });
  });
});
