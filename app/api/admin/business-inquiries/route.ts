import { NextRequest, NextResponse } from "next/server";
import { AUTH_API_URL, adminHeaders, adminToken, relay } from "@/lib/backend";
import { isBusinessInquiryStatus, isBusinessInquiryType } from "@/lib/business-inquiries";
import { DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE, parseBoundedInt } from "@/lib/inquiries";

/**
 * 관리자 입점·광고 문의 목록 조회(gateway#412).
 * 권한은 proxy 가 「입점·광고 문의」 규칙(`/api/admin/business-inquiries`, PARTNER / SYSTEM_ADMIN)으로 강제한다.
 */
export async function GET(request: NextRequest) {
  const sp = request.nextUrl.searchParams;
  const type = sp.get("type");
  const status = sp.get("status");
  const page = parseBoundedInt(sp.get("page"), 0, 0);
  const size = parseBoundedInt(sp.get("size"), DEFAULT_PAGE_SIZE, 1, MAX_PAGE_SIZE);
  if (
    (type && !isBusinessInquiryType(type)) ||
    (status && !isBusinessInquiryStatus(status)) ||
    page === "invalid" ||
    size === "invalid"
  ) {
    return NextResponse.json({ error: "invalid query" }, { status: 400 });
  }

  const upstream = new URLSearchParams({ page: String(page), size: String(size) });
  if (type) upstream.set("type", type);
  if (status) upstream.set("status", status);

  const res = await fetch(`${AUTH_API_URL}/api/admin/business-inquiries?${upstream}`, {
    cache: "no-store",
    headers: adminHeaders(adminToken(request)),
  });
  const out = await relay(res);
  const totalCount = res.headers.get("X-Total-Count");
  if (totalCount !== null) {
    out.headers.set("X-Total-Count", totalCount);
  }
  return out;
}
