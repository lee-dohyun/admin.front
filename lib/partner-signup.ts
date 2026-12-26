import { AUTH_API_URL, adminHeaders } from "@/lib/backend";

/**
 * 화면으로 가입 신청한 판매자의 로그인 계정 열기(gateway#433). 계정은 신청 때 정한 비밀번호로 auth.api 가 만든다.
 * 승인된 판매자인지도 auth.api 가 product.api 에 다시 묻는다.
 */
export type SignupAccountResult =
  | { status: "opened"; username: string }
  /** 담당 직원이 등록한 판매자 — 화면 가입 신청이 없다. */
  | { status: "none" }
  | { status: "failed"; error: string };

const FAILED = "가입 신청 때 정한 비밀번호로 계정을 만들지 못했습니다. 잠시 후 다시 시도해 주세요.";

export async function openSignupAccount(sellerId: number, token: string): Promise<SignupAccountResult> {
  try {
    const res = await fetch(`${AUTH_API_URL}/api/admin/partner-signups/${sellerId}/account`, {
      method: "POST",
      headers: adminHeaders(token),
      cache: "no-store",
    });
    if (res.status === 404) return { status: "none" };
    const body = (await res.json().catch(() => null)) as { username?: string; error?: string } | null;
    if (res.ok && body?.username) return { status: "opened", username: body.username };
    console.error(`[partner-signup] 계정 열기 실패 sellerId=${sellerId} status=${res.status}`);
    return { status: "failed", error: (res.status === 409 && body?.error) || FAILED };
  } catch (e) {
    console.error(`[partner-signup] auth-api 호출 실패 sellerId=${sellerId}`, e);
    return { status: "failed", error: FAILED };
  }
}
