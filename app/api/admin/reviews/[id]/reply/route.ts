import { NextRequest, NextResponse } from "next/server";
import { PRODUCT_API_URL, adminHeaders, adminToken, relay } from "@/lib/backend";
import { isValidReviewId, parseReplyPayload } from "@/lib/reviews";

/**
 * 관리자 리뷰 공식 답글 작성/수정/삭제(gateway#465).
 */
export async function PUT(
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

  const parsed = parseReplyPayload(body);
  if (!parsed.ok) {
    return NextResponse.json({ error: parsed.error }, { status: 400 });
  }

  const res = await fetch(`${PRODUCT_API_URL}/api/admin/reviews/${id}/reply`, {
    method: "PUT",
    headers: adminHeaders(adminToken(request)),
    body: JSON.stringify({ content: parsed.content }),
  });
  return relay(res);
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  if (!isValidReviewId(id)) {
    return NextResponse.json({ error: "not found" }, { status: 404 });
  }

  const res = await fetch(`${PRODUCT_API_URL}/api/admin/reviews/${id}/reply`, {
    method: "DELETE",
    headers: adminHeaders(adminToken(request)),
  });
  if (res.status === 204) {
    return new NextResponse(null, { status: 204 });
  }
  return relay(res);
}
