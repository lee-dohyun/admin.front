import { NextRequest, NextResponse } from "next/server";
import { AUTH_API_URL, adminHeaders, adminToken, relay } from "@/lib/backend";
import { isPostId, type PostKind } from "@/lib/posts";

/**
 * 공지사항·FAQ 관리 API 중계(gateway#417). 두 경로는 `lib/menu.ts` 의 apiPrefixes 에 등록돼 있어야 한다 —
 * 빠지면 proxy 가 403 으로 막는다. 역할과 입력값은 auth.api 가 다시 검사한다.
 */
async function forward(request: NextRequest, path: string, method: string) {
  const hasBody = method === "POST" || method === "PUT";
  return relay(
    await fetch(`${AUTH_API_URL}/api/admin/${path}`, {
      method,
      headers: adminHeaders(adminToken(request)),
      cache: "no-store",
      ...(hasBody && { body: await request.text() }),
    }),
  );
}

export function collectionRoutes(kind: PostKind) {
  return {
    GET: (request: NextRequest) => forward(request, kind, "GET"),
    POST: (request: NextRequest) => forward(request, kind, "POST"),
  };
}

export function itemRoutes(kind: PostKind) {
  const handler = (method: "PUT" | "DELETE") =>
    async (request: NextRequest, { params }: { params: Promise<{ publicId: string }> }) => {
      const { publicId } = await params;
      if (!isPostId(publicId)) return NextResponse.json({ error: "not found" }, { status: 404 });
      return forward(request, `${kind}/${publicId}`, method);
    };
  return { PUT: handler("PUT"), DELETE: handler("DELETE") };
}
