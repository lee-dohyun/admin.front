import { jwtVerify, createRemoteJWKSet } from "jose";

// 네트워크 호출(JWKS 조회)은 클러스터 내부 DNS로 하지만, Keycloak이 실제로 토큰에 박아 넣는
// issuer는 (내부 URL로 요청해도) 항상 공개 URL이므로 검증 기준은 공개 URL을 써야 한다.
const KEYCLOAK_INTERNAL_URL =
  process.env.KEYCLOAK_REALM_URL ??
  "http://keycloak-service.keycloak.svc.cluster.local/realms/staff";
const EXPECTED_ISSUER =
  process.env.KEYCLOAK_EXPECTED_ISSUER ?? "https://keycloak.posselect.com/realms/staff";
const CLIENT_ID = process.env.KEYCLOAK_CLIENT_ID ?? "admin-front";

const JWKS = createRemoteJWKSet(new URL(`${KEYCLOAK_INTERNAL_URL}/protocol/openid-connect/certs`));

export type TokenSet = {
  access_token: string;
  expires_in: number;
  refresh_token?: string;
  refresh_expires_in?: number;
};

const REFRESH_GRACE_MS = 10_000;
type RefreshCacheEntry = {
  promise: Promise<TokenSet | null>;
  expiresAt: number;
};
const refreshCache = new Map<string, RefreshCacheEntry>();

function pruneExpiredRefreshEntries(now: number): void {
  for (const [key, entry] of refreshCache.entries()) {
    if (entry.expiresAt <= now) {
      refreshCache.delete(key);
    }
  }
}

/**
 * Keycloak staff realm 토큰 엔드포인트 호출(ROPC 로그인 / refresh 공용).
 * 네트워크 오류나 비정상 응답은 null로 돌려 호출부가 401/재로그인으로 일관 처리하게 한다.
 */
export async function requestAdminToken(
  params: Record<string, string>,
): Promise<TokenSet | null> {
  try {
    const res = await fetch(`${KEYCLOAK_INTERNAL_URL}/protocol/openid-connect/token`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ client_id: CLIENT_ID, ...params }),
      cache: "no-store",
    });
    if (!res.ok) return null;
    const data = (await res.json()) as Partial<TokenSet>;
    if (!data.access_token || typeof data.expires_in !== "number") {
      return null;
    }
    return data as TokenSet;
  } catch {
    return null;
  }
}

/**
 * Keycloak staff realm 로그아웃 엔드포인트로 refresh 토큰을 폐기한다.
 * 로컬 single-flight 캐시에서도 즉시 제거해 로그아웃 직후 유예 시간 내 재사용을 차단한다.
 * 네트워크 오류는 경고만 남기고 삼켜 로그아웃 쿠키 삭제가 항상 완료되도록 한다.
 */
export async function revokeAdminRefreshToken(refreshToken: string): Promise<void> {
  refreshCache.delete(refreshToken);
  try {
    const res = await fetch(`${KEYCLOAK_INTERNAL_URL}/protocol/openid-connect/logout`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: CLIENT_ID,
        refresh_token: refreshToken,
      }),
      cache: "no-store",
    });
    if (!res.ok) {
      console.warn(`[auth] refresh 토큰 폐기 실패 (status=${res.status})`);
    }
  } catch (err) {
    console.warn(
      `[auth] refresh 토큰 폐기 요청 오류: ${err instanceof Error ? err.message : "unknown"}`,
    );
  }
}

/**
 * 동일 refresh 토큰으로 겹친 동시 요청을 한 번의 Keycloak 갱신으로 합친다(single-flight).
 * 성공한 결과는 회전 직후 뒤따르는 요청을 위해 10초간 재사용하고, 실패(null)는 즉시
 * 비워 다음 재시도가 막히지 않게 한다.
 */
export function refreshAdminTokenSingleFlight(refreshToken: string): Promise<TokenSet | null> {
  const now = Date.now();
  const existing = refreshCache.get(refreshToken);
  if (existing && existing.expiresAt > now) {
    return existing.promise;
  }
  if (existing) {
    refreshCache.delete(refreshToken);
  }
  if (refreshCache.size > 100) {
    pruneExpiredRefreshEntries(now);
  }

  const promise = requestAdminToken({
    grant_type: "refresh_token",
    refresh_token: refreshToken,
  }).then((tokens) => {
    const current = refreshCache.get(refreshToken);
    if (current?.promise !== promise) {
      return tokens;
    }
    if (!tokens) {
      refreshCache.delete(refreshToken);
    } else {
      current.expiresAt = Date.now() + REFRESH_GRACE_MS;
    }
    return tokens;
  });

  refreshCache.set(refreshToken, {
    promise,
    expiresAt: Number.POSITIVE_INFINITY,
  });
  return promise;
}

/** 테스트 격리용: single-flight refresh 캐시를 비운다. */
export function clearRefreshCacheForTest(): void {
  refreshCache.clear();
}

export type AdminClaims = { 
  /** Keycloak 사용자 ID(sub). 로그에는 이메일 대신 이것을 남긴다. */
  userId?: string;
  email: string; 
  name?: string; 
  roles: string[];
  attributes?: Record<string, string | string[]>;
};

export async function verifyAdminToken(token: string): Promise<AdminClaims | null> {
  try {
    const { payload } = await jwtVerify(token, JWKS, { issuer: EXPECTED_ISSUER });
    if (!payload.email) return null;
    const realmAccess = payload.realm_access as { roles?: string[] } | undefined;
    const roles = realmAccess?.roles || [];
    
    // Keycloak 토큰 페이로드에서 표준 클레임 외의 커스텀 속성(Attributes) 추출
    const standardClaims = new Set([
      'exp', 'iat', 'auth_time', 'jti', 'iss', 'aud', 'sub', 'typ', 'azp', 'nonce',
      'session_state', 'acr', 'allowed-origins', 'realm_access', 'resource_access', 
      'scope', 'sid', 'email_verified', 'name', 'preferred_username', 'given_name', 'family_name', 'email'
    ]);
    
    const attributes: Record<string, string | string[]> = {};
    for (const [key, value] of Object.entries(payload)) {
      if (!standardClaims.has(key)) {
        if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
          attributes[key] = String(value);
        } else if (Array.isArray(value)) {
          attributes[key] = value.map(String);
        }
      }
    }

    return { 
      userId: payload.sub,
      email: String(payload.email), 
      name: payload.name ? String(payload.name) : undefined, 
      roles,
      attributes: Object.keys(attributes).length > 0 ? attributes : undefined
    };
  } catch {
    return null;
  }
}
