import { NextRequest, NextResponse } from "next/server";
import { PRODUCT_API_URL, adminHeaders, adminToken, relay } from "@/lib/backend";
import {
  QUESTION_PAGE_SIZE,
  parseQuestionStatusFilter,
} from "@/lib/questions";
import { MAX_PAGE_SIZE, parseBoundedInt } from "@/lib/reviews";

/**
 * 관리자 상품 Q&A 목록 조회(gateway#461).
 * 권한은 proxy 가 「상품 Q&A」 규칙(`/api/admin/questions`, PRODUCT_MANAGER / SYSTEM_ADMIN)으로 강제한다.
 */
export async function GET(request: NextRequest) {
  const sp = request.nextUrl.searchParams;
  const status = parseQuestionStatusFilter(sp.get("status"));
  if (status === "invalid") {
    return NextResponse.json({ error: "invalid status" }, { status: 400 });
  }
  const productIdRaw = sp.get("productId");
  let productId: number | null = null;
  if (productIdRaw !== null && productIdRaw !== "") {
    if (!/^[1-9]\d{0,18}$/.test(productIdRaw)) {
      return NextResponse.json({ error: "invalid productId" }, { status: 400 });
    }
    productId = Number(productIdRaw);
  }
  const page = parseBoundedInt(sp.get("page"), 0, 0);
  if (page === "invalid") {
    return NextResponse.json({ error: "invalid page" }, { status: 400 });
  }
  const size = parseBoundedInt(sp.get("size"), QUESTION_PAGE_SIZE, 1, MAX_PAGE_SIZE);
  if (size === "invalid") {
    return NextResponse.json({ error: "invalid size" }, { status: 400 });
  }

  const upstream = new URLSearchParams();
  if (status) upstream.set("status", status);
  if (productId !== null) upstream.set("productId", String(productId));
  upstream.set("page", String(page));
  upstream.set("size", String(size));

  const res = await fetch(`${PRODUCT_API_URL}/api/admin/questions?${upstream.toString()}`, {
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
