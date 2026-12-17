import { NextRequest, NextResponse } from "next/server";
import { AUTH_API_URL, adminHeaders, adminToken, relay } from "@/lib/backend";
import {
  DEFAULT_PAGE_SIZE,
  MAX_PAGE_SIZE,
  parseBoundedInt,
  parseInquiryStatusFilter,
} from "@/lib/inquiries";

/**
 * 관리자 1:1 고객 문의 목록 조회(gateway#335).
 * 권한은 proxy 가 「1:1 문의 관리」 규칙(`/api/admin/inquiries`, MEMBER_MANAGER / SYSTEM_ADMIN)으로 강제한다.
 * auth.api 의 `X-Total-Count` 응답 헤더를 그대로 중계한다.
 */
export async function GET(request: NextRequest) {
  const sp = request.nextUrl.searchParams;
  const status = parseInquiryStatusFilter(sp.get("status"));
  if (status === "invalid") {
    return NextResponse.json({ error: "invalid status" }, { status: 400 });
  }
  const page = parseBoundedInt(sp.get("page"), 0, 0);
  if (page === "invalid") {
    return NextResponse.json({ error: "invalid page" }, { status: 400 });
  }
  const size = parseBoundedInt(sp.get("size"), DEFAULT_PAGE_SIZE, 1, MAX_PAGE_SIZE);
  if (size === "invalid") {
    return NextResponse.json({ error: "invalid size" }, { status: 400 });
  }

  const upstream = new URLSearchParams();
  if (status) upstream.set("status", status);
  upstream.set("page", String(page));
  upstream.set("size", String(size));

  const res = await fetch(`${AUTH_API_URL}/api/admin/inquiries?${upstream.toString()}`, {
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
