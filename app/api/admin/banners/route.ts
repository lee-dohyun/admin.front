import { NextRequest } from "next/server";
import { PRODUCT_API_URL, adminHeaders, adminToken, relay } from "@/lib/backend";

/**
 * 메인 배너 목록·생성 중계(gateway#415).
 * 권한은 proxy 가 「배너 관리」 규칙(`/api/admin/banners`, PRODUCT_MANAGER / SYSTEM_ADMIN)으로 강제하고,
 * product.api `AdminAuthInterceptor` 가 같은 토큰으로 다시 검사한다.
 */
export async function GET(request: NextRequest) {
  const res = await fetch(`${PRODUCT_API_URL}/api/admin/banners`, {
    headers: adminHeaders(adminToken(request)),
    cache: "no-store",
  });
  return relay(res);
}

/** 생성. `Idempotency-Key` 가 같은 요청은 product.api 가 새로 만들지 않고 먼저 만든 배너를 돌려준다. */
export async function POST(request: NextRequest) {
  const res = await fetch(`${PRODUCT_API_URL}/api/admin/banners`, {
    method: "POST",
    headers: {
      ...adminHeaders(adminToken(request)),
      "Idempotency-Key": request.headers.get("Idempotency-Key") ?? "",
    },
    body: await request.text(),
    cache: "no-store",
  });
  return relay(res);
}
