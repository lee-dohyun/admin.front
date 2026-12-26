import { NextRequest, NextResponse } from "next/server";
import { AUTH_API_URL } from "./backend";

/**
 * 가입 신청 요청을 auth.api 로 넘긴다(gateway#434). 로그인 전에 부르는 공개 경로다 — IP 당 한도는 게이트웨이의
 * admin-front-signup* 라우트가, 주소당 한도는 auth.api 가 건다.
 *
 * 화면이 쓰는 칸만 골라 보낸다. 역할이나 상태를 끼워 넣어도 여기서 버려지고 auth.api 도 읽지 않는다.
 */
export async function forwardSignup(
  request: NextRequest,
  path: "" | "/send-otp" | "/verify-otp",
  fields: readonly string[],
): Promise<NextResponse> {
  let input: Record<string, unknown>;
  try {
    const parsed: unknown = await request.json();
    if (!parsed || typeof parsed !== "object") throw new Error("not an object");
    input = parsed as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "입력값을 확인해 주세요." }, { status: 400 });
  }

  let res: Response;
  try {
    res = await fetch(`${AUTH_API_URL}/internal/staff-signup${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "Accept-Language": "ko" },
      body: JSON.stringify(Object.fromEntries(fields.map((f) => [f, input[f]]))),
      cache: "no-store",
    });
  } catch (e) {
    console.error(`[signup] auth-api 호출 실패 ${path || "/"}`, e);
    return NextResponse.json({ error: "일시적인 오류입니다. 잠시 후 다시 시도해 주세요." }, { status: 502 });
  }

  const headers = new Headers({ "Cache-Control": "no-store" });
  const contentType = res.headers.get("Content-Type");
  if (contentType) headers.set("Content-Type", contentType);
  const retryAfter = res.headers.get("Retry-After");
  if (retryAfter) headers.set("Retry-After", retryAfter);
  return new NextResponse((await res.text()) || null, { status: res.status, headers });
}
