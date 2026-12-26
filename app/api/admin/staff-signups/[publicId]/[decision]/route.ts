import { NextRequest, NextResponse } from "next/server";
import { AUTH_API_URL, adminHeaders, adminToken, relay } from "@/lib/backend";
import { isPublicId } from "@/lib/business-inquiries";
import { isStaffRole } from "@/lib/staff-signups";

type Ctx = { params: Promise<{ publicId: string; decision: string }> };

/** 직원 가입 승인(역할 지정)·반려(gateway#434). 처리자는 auth.api 가 토큰에서 읽어 감사 기록에 남긴다. */
export async function POST(request: NextRequest, { params }: Ctx) {
  const { publicId, decision } = await params;
  if (!isPublicId(publicId) || (decision !== "approve" && decision !== "reject")) {
    return NextResponse.json({ error: "not found" }, { status: 404 });
  }
  let body = "{}";
  if (decision === "approve") {
    const input = (await request.json().catch(() => null)) as { roles?: unknown } | null;
    const roles = input?.roles;
    if (!Array.isArray(roles) || roles.length === 0 || !roles.every(isStaffRole)) {
      return NextResponse.json({ error: "역할을 하나 이상 선택해 주세요." }, { status: 400 });
    }
    body = JSON.stringify({ roles });
  }
  return relay(
    await fetch(`${AUTH_API_URL}/api/admin/staff-signups/${publicId}/${decision}`, {
      method: "POST",
      headers: adminHeaders(adminToken(request)),
      body,
    }),
  );
}
