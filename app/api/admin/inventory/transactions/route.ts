import { NextRequest, NextResponse } from "next/server";
import { PRODUCT_API_URL, adminHeaders, adminToken, relay } from "@/lib/backend";
import { DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE, parseBoundedInt } from "@/lib/reviews";

const ALLOWED_TYPES = new Set([
  "RESTOCK",
  "ADJUSTMENT",
  "ORDER_DEDUCT",
  "ORDER_RESTORE",
  "EXCHANGE_DEDUCT",
]);

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * 관리자 재고 입출고 이력 조회(gateway#464).
 * 권한은 proxy 가 「재고 이력」 규칙(`/api/admin/inventory`, PRODUCT_MANAGER / SYSTEM_ADMIN)으로 강제한다.
 */
export async function GET(request: NextRequest) {
  const sp = request.nextUrl.searchParams;
  const upstream = new URLSearchParams();

  const productId = sp.get("productId")?.trim() ?? "";
  if (productId) {
    if (!/^[1-9]\d{0,18}$/.test(productId)) {
      return NextResponse.json({ error: "invalid productId" }, { status: 400 });
    }
    upstream.set("productId", productId);
  }

  const variantId = sp.get("variantId")?.trim() ?? "";
  if (variantId) {
    if (!/^[1-9]\d{0,18}$/.test(variantId)) {
      return NextResponse.json({ error: "invalid variantId" }, { status: 400 });
    }
    upstream.set("variantId", variantId);
  }

  const type = sp.get("type")?.trim() ?? "";
  if (type && type !== "ALL") {
    if (!ALLOWED_TYPES.has(type)) {
      return NextResponse.json({ error: "invalid type" }, { status: 400 });
    }
    upstream.set("type", type);
  }

  const from = sp.get("from")?.trim() ?? "";
  if (from) {
    if (!DATE_RE.test(from)) {
      return NextResponse.json({ error: "invalid from" }, { status: 400 });
    }
    upstream.set("from", from);
  }

  const to = sp.get("to")?.trim() ?? "";
  if (to) {
    if (!DATE_RE.test(to)) {
      return NextResponse.json({ error: "invalid to" }, { status: 400 });
    }
    upstream.set("to", to);
  }

  const page = parseBoundedInt(sp.get("page"), 0, 0);
  if (page === "invalid") {
    return NextResponse.json({ error: "invalid page" }, { status: 400 });
  }
  const size = parseBoundedInt(sp.get("size"), DEFAULT_PAGE_SIZE, 1, MAX_PAGE_SIZE);
  if (size === "invalid") {
    return NextResponse.json({ error: "invalid size" }, { status: 400 });
  }

  upstream.set("page", String(page));
  upstream.set("size", String(size));

  const res = await fetch(`${PRODUCT_API_URL}/api/admin/inventory/transactions?${upstream.toString()}`, {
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
