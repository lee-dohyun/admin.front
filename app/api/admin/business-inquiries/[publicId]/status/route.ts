import { NextRequest, NextResponse } from "next/server";
import { AUTH_API_URL, adminHeaders, adminToken, relay } from "@/lib/backend";
import { isBusinessInquiryStatus, isPublicId } from "@/lib/business-inquiries";

/** 관리자 입점·광고 문의 처리 상태 변경(gateway#412). 권한 규칙은 목록 조회와 같다. */
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ publicId: string }> },
) {
  const { publicId } = await params;
  if (!isPublicId(publicId)) {
    return NextResponse.json({ error: "not found" }, { status: 404 });
  }
  const body = (await request.json().catch(() => null)) as { status?: unknown } | null;
  if (!isBusinessInquiryStatus(body?.status)) {
    return NextResponse.json({ error: "invalid status" }, { status: 400 });
  }

  const res = await fetch(`${AUTH_API_URL}/api/admin/business-inquiries/${publicId}/status`, {
    method: "PATCH",
    headers: adminHeaders(adminToken(request)),
    body: JSON.stringify({ status: body.status }),
  });
  return relay(res);
}
