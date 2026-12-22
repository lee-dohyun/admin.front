import { NextRequest, NextResponse } from "next/server";
import { PRODUCT_API_URL, adminHeaders, adminToken, relay } from "@/lib/backend";
import { isValidBannerId } from "@/lib/banners";

type Ctx = { params: Promise<{ id: string }> };

async function forward(request: NextRequest, { params }: Ctx, method: "PUT" | "DELETE") {
  const { id } = await params;
  if (!isValidBannerId(id)) {
    return NextResponse.json({ error: "not found" }, { status: 404 });
  }
  const res = await fetch(`${PRODUCT_API_URL}/api/admin/banners/${id}`, {
    method,
    headers: adminHeaders(adminToken(request)),
    body: method === "PUT" ? await request.text() : undefined,
    cache: "no-store",
  });
  return relay(res);
}

/** 배너 수정(전체 교체). */
export async function PUT(request: NextRequest, ctx: Ctx) {
  return forward(request, ctx, "PUT");
}

/** 배너 삭제. */
export async function DELETE(request: NextRequest, ctx: Ctx) {
  return forward(request, ctx, "DELETE");
}
