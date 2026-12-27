import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  type AdminClaims,
  clearRefreshCacheForTest,
  verifyAdminToken,
} from "@/lib/auth";
import { VERIFIED_TOKEN_HEADER } from "@/lib/session";
import { config, proxy } from "./proxy";

vi.mock("@/lib/auth", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/auth")>();
  return {
    ...actual,
    verifyAdminToken: vi.fn(),
  };
});

/**
 * 테스트용 NextRequest를 생성한다.
 *
 * `proxy` 미들웨어가 읽는 `ADMIN_ACCESS_TOKEN` / `ADMIN_REFRESH_TOKEN` 쿠키와
 * 추가 헤더(스푸핑 검증 등)를 제어해 인증·갱신·검증 실패 시나리오를 재현하기 위함이다.
 */
function createRequest(
  pathname: string,
  token?: string,
  options?: { refreshToken?: string; extraHeaders?: Record<string, string> },
): NextRequest {
  const url = `https://admin.posselect.com${pathname}`;
  const cookies: string[] = [];
  if (token) cookies.push(`ADMIN_ACCESS_TOKEN=${token}`);
  if (options?.refreshToken) cookies.push(`ADMIN_REFRESH_TOKEN=${options.refreshToken}`);

  const headers: Record<string, string> = { ...(options?.extraHeaders ?? {}) };
  if (cookies.length > 0) {
    headers.cookie = cookies.join("; ");
  }
  if (Object.keys(headers).length === 0) {
    return new NextRequest(url);
  }
  return new NextRequest(url, { headers });
}

/**
 * 지정한 역할을 가진 유효한 staff 클레임을 반환하도록 `verifyAdminToken`을 모킹한다.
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
 */
async function expectForbidden(pathname: string): Promise<void> {
  const res = await proxy(createRequest(pathname, "valid-token"));
  expect(res.status).toBe(403);
  if (pathname.startsWith("/api/")) {
    expect(await res.json()).toEqual({ error: "forbidden" });
  } else {
    expect(res.headers.get("content-type")).toBe("text/html; charset=utf-8");
    expect(await res.text()).toContain('href="/admin"');
  }
}

describe("proxy 미들웨어 (인증 + refresh 갱신 + deny-by-default RBAC)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    clearRefreshCacheForTest();
    vi.spyOn(console, "warn").mockImplementation(() => {});
  });

  afterEach(() => {
    clearRefreshCacheForTest();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  describe("matcher 설정", () => {
    it("관리자 페이지와 관리자 API 경로 프리픽스를 모두 포함한다", () => {
      expect(config.matcher).toContain("/admin/:path*");
      expect(config.matcher).toContain("/api/admin/:path*");
    });
  });

  describe("인증 검사", () => {
    it("토큰이 없으면 /admin 페이지 요청도 /login?next=... 로 307 리다이렉트한다", async () => {
      const res = await proxy(createRequest("/admin"));

      expect(res.status).toBe(307);
      const location = new URL(res.headers.get("location")!);
      expect(location.pathname + location.search).toBe("/login?next=%2Fadmin");
      expect(verifyAdminToken).not.toHaveBeenCalled();
    });

    it("토큰이 없으면 페이지 요청은 쿼리를 포함한 /login?next=... 로 307 리다이렉트한다", async () => {
      const res = await proxy(createRequest("/admin/products?page=2"));

      expect(res.status).toBe(307);
      const location = new URL(res.headers.get("location")!);
      expect(location.pathname + location.search).toBe("/login?next=%2Fadmin%2Fproducts%3Fpage%3D2");
      expect(verifyAdminToken).not.toHaveBeenCalled();
    });

    it("토큰이 없으면 API 요청은 401 unauthorized JSON을 반환하고 두 쿠키를 비운다", async () => {
      const res = await proxy(createRequest("/api/admin/products"));

      expect(res.status).toBe(401);
      expect(await res.json()).toEqual({ error: "unauthorized" });
      const setCookies = res.headers.getSetCookie().join("\n");
      expect(setCookies).toMatch(/ADMIN_ACCESS_TOKEN=;/);
      expect(setCookies).toMatch(/ADMIN_REFRESH_TOKEN=;/);
      expect(verifyAdminToken).not.toHaveBeenCalled();
    });

    it("토큰 검증이 실패하면(null) 페이지는 /login?next=... 로 307 리다이렉트한다", async () => {
      vi.mocked(verifyAdminToken).mockResolvedValue(null);

      const res = await proxy(createRequest("/admin/products", "invalid-token"));

      expect(verifyAdminToken).toHaveBeenCalledWith("invalid-token");
      expect(res.status).toBe(307);
      const location = new URL(res.headers.get("location")!);
      expect(location.pathname + location.search).toBe("/login?next=%2Fadmin%2Fproducts");
    });

    it("토큰 검증이 실패하면(null) API는 401 unauthorized JSON을 반환한다", async () => {
      vi.mocked(verifyAdminToken).mockResolvedValue(null);

      const res = await proxy(
        createRequest("/api/admin/products", "invalid-token"),
      );

      expect(verifyAdminToken).toHaveBeenCalledWith("invalid-token");
      expect(res.status).toBe(401);
      expect(await res.json()).toEqual({ error: "unauthorized" });
    });

    it("클라이언트가 위조해 보낸 x-verified-admin-token 헤더는 무시하고 검증된 토큰으로 덮어쓴다", async () => {
      mockAuthenticatedRoles(["SYSTEM_ADMIN"]);

      const res = await proxy(
        createRequest("/api/admin/products", "real-verified-token", {
          extraHeaders: { [VERIFIED_TOKEN_HEADER]: "spoofed-token" },
        }),
      );

      expect(res.status).toBe(200);
      expect(res.headers.get(`x-middleware-request-${VERIFIED_TOKEN_HEADER}`)).toBe(
        "real-verified-token",
      );
    });
  });

  describe("refresh 토큰 자동 갱신 (admin.front#129)", () => {
    it("액세스 토큰이 만료돼도 refresh 토큰이 유효하면 페이지 요청을 통과시키고 쿠키와 헤더를 갱신한다", async () => {
      const fetchMock = vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            access_token: "fresh-access-token",
            expires_in: 300,
            refresh_token: "fresh-refresh-token",
            refresh_expires_in: 1800,
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      );
      vi.stubGlobal("fetch", fetchMock);

      vi.mocked(verifyAdminToken).mockImplementation(async (tok) => {
        if (tok === "fresh-access-token") {
          return { email: "staff@posselect.com", roles: ["PRODUCT_MANAGER"] };
        }
        return null;
      });

      const res = await proxy(
        createRequest("/admin/products", "expired-access", {
          refreshToken: "valid-refresh-1",
        }),
      );

      expect(res.status).toBe(200);
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(res.headers.get(`x-middleware-request-${VERIFIED_TOKEN_HEADER}`)).toBe(
        "fresh-access-token",
      );
      const setCookies = res.headers.getSetCookie().join("\n");
      expect(setCookies).toContain("ADMIN_ACCESS_TOKEN=fresh-access-token");
      expect(setCookies).toContain("ADMIN_REFRESH_TOKEN=fresh-refresh-token");
    });

    it("액세스 토큰이 없어도 refresh 토큰이 유효하면 API 요청을 통과시키고 새 토큰 헤더를 주입한다", async () => {
      const fetchMock = vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            access_token: "api-fresh-access",
            expires_in: 300,
            refresh_token: "api-fresh-refresh",
            refresh_expires_in: 1800,
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      );
      vi.stubGlobal("fetch", fetchMock);

      vi.mocked(verifyAdminToken).mockImplementation(async (tok) => {
        if (tok === "api-fresh-access") {
          return { email: "staff@posselect.com", roles: ["PRODUCT_MANAGER"] };
        }
        return null;
      });

      const res = await proxy(
        createRequest("/api/admin/products", undefined, {
          refreshToken: "valid-refresh-api",
        }),
      );

      expect(res.status).toBe(200);
      expect(res.headers.get(`x-middleware-request-${VERIFIED_TOKEN_HEADER}`)).toBe(
        "api-fresh-access",
      );
      const setCookies = res.headers.getSetCookie().join("\n");
      expect(setCookies).toContain("ADMIN_ACCESS_TOKEN=api-fresh-access");
      expect(setCookies).toContain("ADMIN_REFRESH_TOKEN=api-fresh-refresh");
    });

    it("refresh 토큰이 무효이면 페이지는 /login?next=... 307, API는 401과 함께 두 쿠키를 삭제한다", async () => {
      const fetchMock = vi.fn(async () => new Response("invalid_grant", { status: 400 }));
      vi.stubGlobal("fetch", fetchMock);
      vi.mocked(verifyAdminToken).mockResolvedValue(null);

      const pageRes = await proxy(
        createRequest("/admin/products", "expired", { refreshToken: "revoked-rt" }),
      );
      expect(pageRes.status).toBe(307);
      const pageLocation = new URL(pageRes.headers.get("location")!);
      expect(pageLocation.pathname + pageLocation.search).toBe("/login?next=%2Fadmin%2Fproducts");
      expect(pageRes.headers.getSetCookie().join("\n")).toMatch(/ADMIN_ACCESS_TOKEN=;/);
      expect(pageRes.headers.getSetCookie().join("\n")).toMatch(/ADMIN_REFRESH_TOKEN=;/);

      const apiRes = await proxy(
        createRequest("/api/admin/products", "expired", { refreshToken: "revoked-rt" }),
      );
      expect(apiRes.status).toBe(401);
      expect(await apiRes.json()).toEqual({ error: "unauthorized" });
      expect(apiRes.headers.getSetCookie().join("\n")).toMatch(/ADMIN_ACCESS_TOKEN=;/);
      expect(apiRes.headers.getSetCookie().join("\n")).toMatch(/ADMIN_REFRESH_TOKEN=;/);
    });

    it("만료된 동시 요청 5건이 같은 refresh 토큰으로 들어와도 Keycloak 갱신은 1회만 호출되고 모두 통과한다", async () => {
      let resolveFetch!: (value: Response) => void;
      const fetchMock = vi.fn(
        () =>
          new Promise<Response>((resolve) => {
            resolveFetch = resolve;
          }),
      );
      vi.stubGlobal("fetch", fetchMock);

      vi.mocked(verifyAdminToken).mockImplementation(async (tok) => {
        if (tok === "single-flight-access") {
          return { email: "staff@posselect.com", roles: ["SYSTEM_ADMIN"] };
        }
        return null;
      });

      const pending = Array.from({ length: 5 }, (_, idx) =>
        proxy(
          createRequest(`/api/admin/products?req=${idx}`, "expired-access", {
            refreshToken: "shared-rt",
          }),
        ),
      );

      await vi.waitFor(() => {
        expect(fetchMock).toHaveBeenCalledTimes(1);
      });

      resolveFetch(
        new Response(
          JSON.stringify({
            access_token: "single-flight-access",
            expires_in: 300,
            refresh_token: "rotated-rt",
            refresh_expires_in: 1800,
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      );

      const responses = await Promise.all(pending);
      expect(fetchMock).toHaveBeenCalledTimes(1);
      for (const res of responses) {
        expect(res.status).toBe(200);
        expect(res.headers.get(`x-middleware-request-${VERIFIED_TOKEN_HEADER}`)).toBe(
          "single-flight-access",
        );
      }
    });

    it("갱신 후에도 RBAC deny-by-default 는 유지되어 권한 없는 경로는 403 이지만 갱신 쿠키는 보존된다", async () => {
      const fetchMock = vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            access_token: "order-fresh-access",
            expires_in: 300,
            refresh_token: "order-fresh-refresh",
            refresh_expires_in: 1800,
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      );
      vi.stubGlobal("fetch", fetchMock);

      vi.mocked(verifyAdminToken).mockImplementation(async (tok) => {
        if (tok === "order-fresh-access") {
          return { email: "order@posselect.com", roles: ["ORDER_MANAGER"] };
        }
        return null;
      });

      const res = await proxy(
        createRequest("/api/admin/products", undefined, {
          refreshToken: "order-rt",
        }),
      );
      expect(res.status).toBe(403);
      expect(await res.json()).toEqual({ error: "forbidden" });
      expect(res.headers.getSetCookie().join("\n")).toContain(
        "ADMIN_ACCESS_TOKEN=order-fresh-access",
      );
      expect(res.headers.getSetCookie().join("\n")).toContain(
        "ADMIN_REFRESH_TOKEN=order-fresh-refresh",
      );
    });
  });

  describe("deny-by-default (미등록 경로 거부)", () => {
    it("등록되지 않은 페이지는 SYSTEM_ADMIN이어도 403 안내 화면을 반환한다", async () => {
      mockAuthenticatedRoles(["SYSTEM_ADMIN"]);

      const res = await proxy(createRequest("/admin/unknown", "valid-token"));

      expect(res.status).toBe(403);
      expect(await res.text()).toContain("열 수 없는 화면입니다");
    });

    it("등록되지 않은 API는 SYSTEM_ADMIN이어도 403 forbidden JSON을 반환한다", async () => {
      mockAuthenticatedRoles(["SYSTEM_ADMIN"]);

      const res = await proxy(
        createRequest("/api/admin/unknown", "valid-token"),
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
          "/admin/questions",
          "/api/admin/questions",
          "/admin/inventory",
          "/api/admin/inventory/transactions",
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
        denied: [
          "/admin/products",
          "/api/admin/products",
          "/admin/questions",
          "/api/admin/questions",
          "/admin/inventory",
          "/api/admin/inventory/transactions",
        ],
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
        denied: [
          "/admin/products",
          "/api/admin/orders",
          "/admin/questions",
          "/api/admin/questions",
          "/admin/inventory",
          "/api/admin/inventory/transactions",
        ],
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
          "/admin/questions",
          "/api/admin/questions",
          "/admin/inventory",
          "/api/admin/inventory/transactions",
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
