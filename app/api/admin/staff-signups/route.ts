import { NextRequest, NextResponse } from "next/server";
import { AUTH_API_URL, adminHeaders, adminToken, relay } from "@/lib/backend";
import { DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE, parseBoundedInt } from "@/lib/inquiries";
import { isStaffSignupStatus } from "@/lib/staff-signups";

/** 직원 가입 신청 목록(gateway#434). 권한은 proxy 와 auth.api 가 SYSTEM_ADMIN 으로 강제한다. */
export async function GET(request: NextRequest) {
  const sp = request.nextUrl.searchParams;
  const status = sp.get("status");
  const page = parseBoundedInt(sp.get("page"), 0, 0);
  const size = parseBoundedInt(sp.get("size"), DEFAULT_PAGE_SIZE, 1, MAX_PAGE_SIZE);
  if ((status && !isStaffSignupStatus(status)) || page === "invalid" || size === "invalid") {
    return NextResponse.json({ error: "invalid query" }, { status: 400 });
  }
  const upstream = new URLSearchParams({ page: String(page), size: String(size) });
  if (status) upstream.set("status", status);

  const res = await fetch(`${AUTH_API_URL}/api/admin/staff-signups?${upstream}`, {
    cache: "no-store",
    headers: adminHeaders(adminToken(request)),
  });
  const out = await relay(res);
  const totalCount = res.headers.get("X-Total-Count");
  if (totalCount !== null) out.headers.set("X-Total-Count", totalCount);
  return out;
}
