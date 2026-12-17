import { NextRequest, NextResponse } from "next/server";
import { PRODUCT_API_URL, adminHeaders, adminToken, relay } from "@/lib/backend";
import { isValidReviewId, parseVisibilityPayload } from "@/lib/reviews";

/**
 * 관리자 리뷰 노출/숨김 전환(gateway#333).
 * 권한은 proxy 가 「리뷰 관리」 규칙(`/api/admin/reviews`, PRODUCT_MANAGER / SYSTEM_ADMIN)으로 강제한다.
 */
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  if (!isValidReviewId(id)) {
    return NextResponse.json({ error: "not found" }, { status: 404 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "invalid json" }, { status: 400 });
  }

  const parsed = parseVisibilityPayload(body);
  if (!parsed.ok) {
    return NextResponse.json({ error: parsed.error }, { status: 400 });
  }

  const payload = parsed.reason
    ? { status: parsed.status, reason: parsed.reason }
    : { status: parsed.status };

  const res = await fetch(`${PRODUCT_API_URL}/api/admin/reviews/${id}/visibility`, {
    method: "PATCH",
    headers: adminHeaders(adminToken(request)),
    body: JSON.stringify(payload),
  });
  return relay(res);
}
