import { NextRequest } from "next/server";
import { AUTH_API_URL, adminHeaders, adminToken, relay } from "@/lib/backend";

/**
 * 회원 목록 중계.
 *
 * `adminToken(request)`는 `proxy.ts`가 검증·갱신한 토큰(`x-verified-admin-token`)을 우선 반환한다.
 * (이 라우트는 `/api/admin/**` 이라 matcher 안에 있다). 경로를 옮기면 그 전제가 사라진다.
 */
export async function GET(request: NextRequest) {
  const token = adminToken(request);
  const params = request.nextUrl.searchParams;

  const query = new URLSearchParams({
    page: params.get("page") ?? "0",
    size: params.get("size") ?? "20",
  });
  const search = params.get("search");
  if (search) {
    query.set("search", search);
  }

  const res = await fetch(`${AUTH_API_URL}/api/admin/members?${query}`, {
    headers: adminHeaders(token),
    cache: "no-store",
  });
  return relay(res);
}
