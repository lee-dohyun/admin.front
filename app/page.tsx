import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { verifyAdminToken } from "@/lib/auth";

export const dynamic = "force-dynamic";

/**
 * 관리자 루트(`/`) 진입점.
 *
 * 기존에는 상품 관리(`/admin/products`)로 무조건 리다이렉트해 비-상품관리자 역할
 * (`ORDER_MANAGER`, `MEMBER_MANAGER`, `PARTNER`)이 접속 즉시 403을 받는 문제가 있었다.
 * 인증된 직원은 역할별 운영 홈(`/admin`)으로, 미인증 요청은 `/login`으로 보낸다.
 *
 * @author leedohyun
 * @since 2026-12-22
 * @see {@link https://github.com/lee-dohyun/admin.front/issues/107}
 */
export default async function RootPage() {
  const cookieStore = await cookies();
  const token = cookieStore.get("ADMIN_ACCESS_TOKEN")?.value;
  const claims = token ? await verifyAdminToken(token) : null;

  redirect(claims ? "/admin" : "/login");
}
