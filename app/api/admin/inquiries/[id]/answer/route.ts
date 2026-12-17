import { NextRequest, NextResponse } from "next/server";
import { AUTH_API_URL, adminHeaders, adminToken, relay } from "@/lib/backend";
import { isValidInquiryId, parseAnswerPayload } from "@/lib/inquiries";

/**
 * 관리자 1:1 고객 문의 답변 등록/수정(gateway#335).
 * 권한은 proxy 가 「1:1 문의 관리」 규칙(`/api/admin/inquiries`, MEMBER_MANAGER / SYSTEM_ADMIN)으로 강제한다.
 */
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  if (!isValidInquiryId(id)) {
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

  const res = await fetch(`${AUTH_API_URL}/api/admin/inquiries/${id}/answer`, {
    method: "PATCH",
    headers: adminHeaders(adminToken(request)),
    body: JSON.stringify({ answerContent: parsed.answerContent }),
  });
  return relay(res);
}
