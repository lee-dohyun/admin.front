import { NextRequest, NextResponse } from "next/server";
import {
  type AdminClaims,
  refreshAdminTokenSingleFlight,
  type TokenSet,
  verifyAdminToken,
} from "@/lib/auth";
import { renderForbiddenPage } from "@/lib/forbidden-page";
import { type MenuItem, adminMenus, hasPermission, resolveAccess } from "@/lib/menu";
import {
  ACCESS_COOKIE,
  REFRESH_COOKIE,
  VERIFIED_TOKEN_HEADER,
  clearSessionCookies,
  setSessionCookies,
} from "@/lib/session";

export const config = {
  matcher: ["/admin/:path*", "/api/admin/:path*"],
};

/**
 * [인증 + 인가 미들웨어]
 *
 * `admin.posselect.com`은 게이트웨이의 `protected-hosts`/`optional-auth-hosts` 어디에도 없어
 * 신원 헤더가 주입되지 않는다. 즉 이 미들웨어가 이 저장소의 보안 경계 **전부**다.
 *
 * 인가는 **deny-by-default**로 동작한다. `lib/menu.ts`에 규칙이 정의되지 않은 경로는
 * 통과가 아니라 거부다.
 *
 * 왜 그렇게 바꿨는가(2026-08-21, admin.front#12): 이전 구현은 규칙을 못 찾으면
 * `NextResponse.next()`로 통과시켰다. 그런데 규칙 탐색이 화면 경로(`/admin/products` 등)만
 * 보고 있어서 `/api/admin/**`은 어떤 규칙에도 매칭되지 않았고, 결과적으로 **관리 API 전체가
 * 인증만 되면 역할과 무관하게 호출 가능**했다. 화면에서 버튼이 안 보이는 것과 API가 막히는 것은
 * 다른 문제이며, 우회는 API를 직접 부르면 그만이었다.
 */
export async function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const isApi = pathname.startsWith("/api/");

  let token = request.cookies.get(ACCESS_COOKIE)?.value;
  let claims = token ? await verifyAdminToken(token) : null;

  // 액세스 토큰(5분)이 만료됐으면 refresh 토큰으로 조용히 갱신한다 — 입력 중 튕기지 않게(admin.front#129).
  let refreshed: TokenSet | null = null;
  if (!claims) {
    const refreshToken = request.cookies.get(REFRESH_COOKIE)?.value;
    if (refreshToken) {
      refreshed = await refreshAdminTokenSingleFlight(refreshToken);
      token = refreshed?.access_token;
      claims = token ? await verifyAdminToken(token) : null;
    }
  }

  // 1) 인증
  if (!claims || !token) {
    const res = isApi
      ? NextResponse.json({ error: "unauthorized" }, { status: 401 })
      : // Next.js 16 미들웨어 어댑터(adapter.js)는 Location 을 `new NextURL(redirect)` 로 파싱해
        // 상대 경로를 넘기면 ERR_INVALID_URL 로 500 이 난다. request.url 기준으로 절대 URL 을
        // 만들면 같은 host 인 경우 어댑터가 응답 헤더를 자동으로 상대 경로(`/login?next=...`)로 바꾼다.
        // (반대로 route handler 인 app/api/logout 은 어댑터를 거치지 않아 상대 경로를 직접 써야 한다, gateway#283.)
        NextResponse.redirect(
          new URL(`/login?next=${encodeURIComponent(pathname + search)}`, request.url),
        );
    clearSessionCookies(res);
    return res;
  }

  // 2) 인가 — 규칙이 없으면 거부한다
  const access = resolveAccess(adminMenus, pathname);
  if (!access) {
    console.warn(
      `[RBAC/middleware] 접근 규칙 미정의로 거부 - 속성: { path: "${pathname}", ` +
        `userId: "${claims.userId ?? "?"}" }. lib/menu.ts 에 이 경로의 href 또는 apiPrefixes 를 등록해야 합니다.`
    );
    const res = deny(isApi, claims);
    if (refreshed) setSessionCookies(res, refreshed);
    return res;
  }

  if (!hasPermission(access.requiredRoles, claims.roles, access.requiredAttributes, claims.attributes)) {
    console.warn(
      `[RBAC/middleware] 권한 거부 - 속성: { path: "${pathname}", userId: "${claims.userId ?? "?"}", ` +
        `roles: [${claims.roles.join(",")}], attributes: [${Object.keys(claims.attributes ?? {}).join(",")}] }`
    );
    const res = deny(isApi, claims, access);
    if (refreshed) setSessionCookies(res, refreshed);
    return res;
  }

  // 클라이언트가 같은 이름의 헤더를 보내 와도 믿지 않는다 — 항상 지우고 검증된 값으로 덮는다.
  const headers = new Headers(request.headers);
  headers.delete(VERIFIED_TOKEN_HEADER);
  headers.set(VERIFIED_TOKEN_HEADER, token);

  const res = NextResponse.next({ request: { headers } });
  if (refreshed) setSessionCookies(res, refreshed);
  return res;
}

/** 권한 거부 응답. API 는 JSON, 화면은 필요한 권한과 지금 역할을 알려 주는 안내 화면이다(admin.front#138). */
function deny(isApi: boolean, claims: AdminClaims, access?: MenuItem) {
  if (isApi) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }
  const html = renderForbiddenPage({
    screenTitle: access?.title,
    requiredRoles: access?.requiredRoles ?? [],
    userRoles: claims.roles,
    accountName: claims.name ?? claims.email,
  });
  return new NextResponse(html, {
    status: 403,
    headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" },
  });
}
