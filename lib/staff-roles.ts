/**
 * Keycloak `staff` realm의 도메인 역할별 한국어 표시명.
 *
 * 토큰의 `realm_access.roles`에는 `default-roles-staff`, `offline_access`,
 * `uma_authorization` 등 Keycloak 내부 역할도 섞여 들어오므로, 이 사전에
 * 등록된 PosSelect 운영 역할만 화면 배지로 노출한다.
 *
 * `proxy.ts`도 쓰므로 이 파일에서 백엔드 호출 코드를 import하지 않는다.
 */
export const STAFF_ROLE_LABELS: Record<string, string> = {
  SYSTEM_ADMIN: "시스템 관리자",
  PRODUCT_MANAGER: "상품 담당",
  ORDER_MANAGER: "주문 담당",
  MEMBER_MANAGER: "회원 담당",
  PARTNER: "입점 담당",
};
