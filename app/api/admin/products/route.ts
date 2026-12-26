import { NextRequest, NextResponse } from "next/server";
import { PRODUCT_API_URL, adminHeaders, relay, adminToken } from "@/lib/backend";
import { PRODUCT_PAGE_SIZE, parseProductStatusFilter } from "@/lib/products";
import { parseBoundedInt } from "@/lib/reviews";

/**
 * 관리자 상품 목록 — 상태·판매자 포함(admin.front#50). 공개 목록(`/api/products`)이 아니라 직원 전용
 * `/api/products/manage` 를 부른다(product.api 가 PRODUCT_MANAGER 토큰이 아니면 404).
 * 한 쪽씩 받고 전체 개수는 `X-Total-Count` 헤더로 중계한다(product.api#160).
 */
const ALLOWED_STOCK_FILTERS = new Set([
  "OUT_OF_STOCK",
  "LOW_STOCK",
  "LOW_OR_OUT",
  "IN_STOCK",
]);

export async function GET(request: NextRequest) {
  const status = parseProductStatusFilter(request.nextUrl.searchParams.get("status"));
  if (status === "invalid") {
    return NextResponse.json({ error: "invalid status" }, { status: 400 });
  }
  const page = parseBoundedInt(request.nextUrl.searchParams.get("page"), 0, 0);
  if (page === "invalid") {
    return NextResponse.json({ error: "invalid page" }, { status: 400 });
  }
  const rawStockFilter = request.nextUrl.searchParams.get("stockFilter")?.trim().toUpperCase() ?? "";
  if (rawStockFilter && rawStockFilter !== "ALL" && !ALLOWED_STOCK_FILTERS.has(rawStockFilter)) {
    return NextResponse.json({ error: "invalid stockFilter" }, { status: 400 });
  }
  const lowStockThreshold = parseBoundedInt(
    request.nextUrl.searchParams.get("lowStockThreshold"),
    5,
    1,
    100,
  );
  if (lowStockThreshold === "invalid") {
    return NextResponse.json({ error: "invalid lowStockThreshold" }, { status: 400 });
  }
  const q = request.nextUrl.searchParams.get("q")?.trim();
  const upstream = new URLSearchParams({ page: String(page), size: String(PRODUCT_PAGE_SIZE) });
  if (status) upstream.set("status", status);
  if (q) upstream.set("q", q);
  if (rawStockFilter && rawStockFilter !== "ALL") upstream.set("stockFilter", rawStockFilter);
  if (request.nextUrl.searchParams.has("lowStockThreshold")) {
    upstream.set("lowStockThreshold", String(lowStockThreshold));
  }
  const res = await fetch(`${PRODUCT_API_URL}/api/products/manage?${upstream}`, {
    cache: "no-store",
    headers: adminHeaders(adminToken(request)),
  });
  const out = await relay(res);
  const totalCount = res.headers.get("X-Total-Count");
  if (totalCount !== null) out.headers.set("X-Total-Count", totalCount);
  return out;
}

export async function POST(request: NextRequest) {
  const token = adminToken(request);
  const body = await request.text();
  const res = await fetch(`${PRODUCT_API_URL}/api/products`, {
    method: "POST",
    headers: adminHeaders(token),
    body,
  });
  const text = await res.text();
  return new NextResponse(text, {
    status: res.status,
    headers: { "Content-Type": "application/json" },
  });
}
