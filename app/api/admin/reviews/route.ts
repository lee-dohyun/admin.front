import { NextRequest, NextResponse } from "next/server";
import { PRODUCT_API_URL, adminHeaders, adminToken, relay } from "@/lib/backend";
import {
  DEFAULT_PAGE_SIZE,
  MAX_PAGE_SIZE,
  parseBoundedInt,
  parseReportedOnly,
  parseReviewStatusFilter,
} from "@/lib/reviews";

/**
 * 관리자 리뷰 목록 조회(gateway#333).
 * 권한은 proxy 가 「리뷰 관리」 규칙(`/api/admin/reviews`, PRODUCT_MANAGER / SYSTEM_ADMIN)으로 강제한다.
 * product.api 의 `X-Total-Count` 응답 헤더를 그대로 중계한다.
 */
export async function GET(request: NextRequest) {
  const sp = request.nextUrl.searchParams;
  const status = parseReviewStatusFilter(sp.get("status"));
  if (status === "invalid") {
    return NextResponse.json({ error: "invalid status" }, { status: 400 });
  }
  const reportedOnly = parseReportedOnly(sp.get("reportedOnly"));
  if (reportedOnly === "invalid") {
    return NextResponse.json({ error: "invalid reportedOnly" }, { status: 400 });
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
  if (reportedOnly !== null) upstream.set("reportedOnly", String(reportedOnly));
  upstream.set("page", String(page));
  upstream.set("size", String(size));

  const res = await fetch(`${PRODUCT_API_URL}/api/admin/reviews?${upstream.toString()}`, {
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
