/**
 * 직원 가입 신청 심사(gateway#434) 순수 로직. 값은 auth.api 의 StaffSignupStatus / StaffRole 과 같아야 한다.
 * SYSTEM_ADMIN 은 가입 승인으로 줄 수 없다(서버도 400).
 */
export const STAFF_SIGNUP_STATUSES = ["PENDING", "APPROVED", "REJECTED"] as const;
export type StaffSignupStatus = (typeof STAFF_SIGNUP_STATUSES)[number];

export const STAFF_SIGNUP_STATUS_LABEL: Record<StaffSignupStatus, string> = {
  PENDING: "승인 대기",
  APPROVED: "승인",
  REJECTED: "반려",
};

export const STAFF_ROLES = ["PRODUCT_MANAGER", "ORDER_MANAGER", "MEMBER_MANAGER", "PARTNER"] as const;
export type StaffRole = (typeof STAFF_ROLES)[number];

export const STAFF_ROLE_LABEL: Record<StaffRole, string> = {
  PRODUCT_MANAGER: "상품 담당",
  ORDER_MANAGER: "주문 담당",
  MEMBER_MANAGER: "회원·고객지원 담당",
  PARTNER: "입점 담당",
};

export interface StaffSignup {
  publicId: string;
  email: string;
  name: string;
  status: StaffSignupStatus;
  roles: StaffRole[];
  /** 승인했는데 false 면 계정 생성이 끝나지 않았다 — 승인을 다시 눌러 이어서 한다. */
  accountReady: boolean;
  submittedAt: string;
  decidedAt: string | null;
}

export function isStaffSignupStatus(raw: unknown): raw is StaffSignupStatus {
  return (STAFF_SIGNUP_STATUSES as readonly unknown[]).includes(raw);
}

export function isStaffRole(raw: unknown): raw is StaffRole {
  return (STAFF_ROLES as readonly unknown[]).includes(raw);
}
