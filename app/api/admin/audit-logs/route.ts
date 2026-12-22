import { NextRequest, NextResponse } from "next/server";
import { AUTH_API_URL, ORDER_API_URL, PRODUCT_API_URL, adminHeaders, adminToken, relay } from "@/lib/backend";
import { isAuditService, isDate, type AuditService } from "@/lib/audit-logs";
import { DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE, parseBoundedInt } from "@/lib/inquiries";

const UPSTREAM: Record<AuditService, string> = {
  auth: AUTH_API_URL,
  product: PRODUCT_API_URL,
  order: ORDER_API_URL,
};

/**
 * 감사 기록 조회 중계(gateway#416). `service` 로 고른 백엔드 한 곳을 부른다.
 * 권한은 proxy 가 「감사 기록」 규칙(SYSTEM_ADMIN)으로 강제하고, 각 백엔드가 같은 토큰으로 다시 검사한다.
 */
export async function GET(request: NextRequest) {
  const sp = request.nextUrl.searchParams;
  const service = sp.get("service");
  const page = parseBoundedInt(sp.get("page"), 0, 0);
  const size = parseBoundedInt(sp.get("size"), DEFAULT_PAGE_SIZE, 1, MAX_PAGE_SIZE);
  const from = sp.get("from");
  const to = sp.get("to");
  if (
    !isAuditService(service) ||
    page === "invalid" ||
    size === "invalid" ||
    (from && !isDate(from)) ||
    (to && !isDate(to))
  ) {
    return NextResponse.json({ error: "invalid query" }, { status: 400 });
  }

  const upstream = new URLSearchParams({ page: String(page), size: String(size) });
  for (const key of ["from", "to", "actor", "action", "targetId"]) {
    const value = sp.get(key);
    if (value) upstream.set(key, value);
  }
  return relay(
    await fetch(`${UPSTREAM[service]}/api/admin/audit-logs?${upstream}`, {
      cache: "no-store",
      headers: adminHeaders(adminToken(request)),
    }),
  );
}
