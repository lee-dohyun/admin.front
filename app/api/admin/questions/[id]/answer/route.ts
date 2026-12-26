import { NextRequest, NextResponse } from "next/server";
import { PRODUCT_API_URL, adminHeaders, adminToken, relay } from "@/lib/backend";
import { isValidQuestionId, parseAnswerPayload } from "@/lib/questions";

/**
 * 관리자 상품 Q&A 답변 등록/수정(gateway#461).
 */
export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  if (!isValidQuestionId(id)) {
    return NextResponse.json({ error: "not found" }, { status: 404 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "invalid json" }, { status: 400 });
  }

  const parsed = parseAnswerPayload(body);
  if (!parsed.ok) {
    return NextResponse.json({ error: parsed.error }, { status: 400 });
  }

  const res = await fetch(`${PRODUCT_API_URL}/api/admin/questions/${encodeURIComponent(id)}/answer`, {
    method: "PUT",
    headers: adminHeaders(adminToken(request)),
    body: JSON.stringify({ answerContent: parsed.answerContent }),
  });
  return relay(res);
}
