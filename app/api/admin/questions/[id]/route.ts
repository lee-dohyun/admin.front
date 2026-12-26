import { NextRequest, NextResponse } from "next/server";
import { PRODUCT_API_URL, adminHeaders, adminToken, relay } from "@/lib/backend";
import { isValidQuestionId } from "@/lib/questions";

/**
 * 관리자 상품 Q&A 삭제(gateway#461).
 */
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  if (!isValidQuestionId(id)) {
    return NextResponse.json({ error: "not found" }, { status: 404 });
  }

  const res = await fetch(`${PRODUCT_API_URL}/api/admin/questions/${encodeURIComponent(id)}`, {
    method: "DELETE",
    headers: adminHeaders(adminToken(request)),
  });
  if (res.status === 204) {
    return new NextResponse(null, { status: 204 });
  }
  return relay(res);
}
