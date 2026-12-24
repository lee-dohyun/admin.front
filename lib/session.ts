import type { NextResponse } from "next/server";
import type { TokenSet } from "./auth";

export const ACCESS_COOKIE = "ADMIN_ACCESS_TOKEN";
export const REFRESH_COOKIE = "ADMIN_REFRESH_TOKEN";
export const VERIFIED_TOKEN_HEADER = "x-verified-admin-token";
export const MAX_IDLE_SECONDS = 1800;

const BASE = { httpOnly: true, secure: true, sameSite: "lax" as const, path: "/" };

/**
 * 액세스 토큰 수명은 realm 설정상 5분(300초)이다. 쿠키를 그것만 두면 상품 등록처럼
 * 입력이 5분을 넘길 때 저장이 401로 거절된다 — 그래서 refresh 토큰을 함께 두고
 * `proxy.ts`가 조용히 갱신한다. 유휴 시간 상한은 30분(1800초)을 넘기지 않는다.
 */
export function setSessionCookies(res: NextResponse, tokens: TokenSet): void {
  res.cookies.set(ACCESS_COOKIE, tokens.access_token, {
    ...BASE,
    maxAge: tokens.expires_in,
  });
  if (tokens.refresh_token) {
    const rawRefreshTtl =
      typeof tokens.refresh_expires_in === "number" && tokens.refresh_expires_in > 0
        ? tokens.refresh_expires_in
        : MAX_IDLE_SECONDS;
    res.cookies.set(REFRESH_COOKIE, tokens.refresh_token, {
      ...BASE,
      maxAge: Math.min(rawRefreshTtl, MAX_IDLE_SECONDS),
    });
  }
}

/** 액세스/갱신 쿠키를 모두 만료시켜 로그아웃 또는 인증 실패 시 잔류 세션을 지운다. */
export function clearSessionCookies(res: NextResponse): void {
  res.cookies.delete(ACCESS_COOKIE);
  res.cookies.delete(REFRESH_COOKIE);
}

/**
 * 로그인 후 복귀할 `next` 파라미터를 검증한다(오픈 리다이렉트 방지).
 * `/admin` 정확 일치 또는 `/admin/`, `/admin?`로 시작하는 상대 경로만 허용하고,
 * `//`, `\`, 제어문자(0x00~0x1f, 0x7f)가 포함되면 `/admin`으로 되돌린다.
 */
export function resolveSafeNext(raw: string | null | undefined): string {
  if (!raw) return "/admin";
  if (raw.startsWith("//") || raw.includes("\\")) return "/admin";
  for (let i = 0; i < raw.length; i++) {
    const code = raw.charCodeAt(i);
    if (code <= 0x1f || code === 0x7f) return "/admin";
  }
  if (raw === "/admin" || raw.startsWith("/admin/") || raw.startsWith("/admin?")) {
    return raw;
  }
  return "/admin";
}
