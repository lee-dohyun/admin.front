/**
 * 관리자 입점·광고 문의(gateway#412) 순수 로직 — 네트워크·Next 에 의존하지 않는다(단위 테스트 대상).
 * 종류·상태 값은 auth.api 의 BusinessInquiryType / BusinessInquiryStatus 와 같아야 한다(gateway Wiki Glossary §6-4).
 */
export const BUSINESS_INQUIRY_TYPES = ["PARTNERSHIP", "ADVERTISING"] as const;
export type BusinessInquiryType = (typeof BUSINESS_INQUIRY_TYPES)[number];

export const BUSINESS_INQUIRY_STATUSES = ["RECEIVED", "REVIEWING", "COMPLETED"] as const;
export type BusinessInquiryStatus = (typeof BUSINESS_INQUIRY_STATUSES)[number];

export interface BusinessInquiry {
  publicId: string;
  type: BusinessInquiryType;
  companyName: string;
  contactName: string;
  phone: string;
  email: string;
  content: string;
  status: BusinessInquiryStatus;
  createdAt: string;
  updatedAt: string;
}

export const BUSINESS_INQUIRY_TYPE_LABEL: Record<BusinessInquiryType, string> = {
  PARTNERSHIP: "입점",
  ADVERTISING: "광고",
};

export const BUSINESS_INQUIRY_STATUS_LABEL: Record<BusinessInquiryStatus, string> = {
  RECEIVED: "접수",
  REVIEWING: "검토 중",
  COMPLETED: "완료",
};

export function isBusinessInquiryType(raw: unknown): raw is BusinessInquiryType {
  return (BUSINESS_INQUIRY_TYPES as readonly unknown[]).includes(raw);
}

export function isBusinessInquiryStatus(raw: unknown): raw is BusinessInquiryStatus {
  return (BUSINESS_INQUIRY_STATUSES as readonly unknown[]).includes(raw);
}

export function isPublicId(raw: string): boolean {
  return /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(raw);
}
