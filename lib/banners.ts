/**
 * 메인 배너 관리(gateway#415) 순수 로직 — 네트워크·Next 에 의존하지 않는다(단위 테스트 대상).
 * 최종 검증은 product.api `BannerRules` 가 한다. 여기 규칙은 저장 전에 알려 주기 위한 것이라 값이 같아야 한다.
 */
export interface AdminBanner {
  id: number;
  title: string;
  subtitle: string | null;
  imageUrl: string | null;
  link: string;
  bgColor: string;
  sortOrder: number;
  active: boolean;
  startsAt: string | null;
  endsAt: string | null;
}

/**
 * 배경색 선택지. `@posselect/ui` tokens.css 에 실존하고 흰 글씨가 읽히는 색만 둔다 — 없는 토큰을 쓰면
 * 고객 화면에서 배경이 에러 없이 투명해진다. 실존 여부는 banners.test.ts 가 설치된 tokens.css 와 대조한다.
 */
export const BANNER_COLORS: { value: string; label: string }[] = [
  { value: "var(--color-accent)", label: "파랑" },
  { value: "var(--color-accent-600)", label: "차분한 파랑" },
  { value: "var(--color-accent-700)", label: "진한 파랑" },
  { value: "var(--color-accent-800)", label: "남색" },
  { value: "var(--color-accent-2-600)", label: "청회색" },
  { value: "var(--color-accent-2-700)", label: "진한 청회색" },
  { value: "var(--color-highlight-600)", label: "주홍" },
  { value: "var(--color-highlight-700)", label: "진한 주홍" },
  { value: "var(--color-neutral-800)", label: "먹색" },
];

export interface BannerForm {
  title: string;
  subtitle: string;
  imageUrl: string;
  link: string;
  bgColor: string;
  sortOrder: string;
  active: boolean;
  /** `<input type="datetime-local">` 값. 한국 시간으로 읽는다. */
  startsAt: string;
  endsAt: string;
}

export const EMPTY_BANNER_FORM: BannerForm = {
  title: "",
  subtitle: "",
  imageUrl: "",
  link: "/",
  bgColor: BANNER_COLORS[0].value,
  sortOrder: "0",
  active: true,
  startsAt: "",
  endsAt: "",
};

const KST_OFFSET_MS = 9 * 60 * 60 * 1000;

/** 서버 시각(UTC)을 datetime-local 입력값(한국 시간, 분 단위)으로 바꾼다. */
export function toKstInput(iso: string | null): string {
  if (!iso) return "";
  return new Date(new Date(iso).getTime() + KST_OFFSET_MS).toISOString().slice(0, 16);
}

/** datetime-local 입력값을 한국 시간으로 읽어 UTC ISO 문자열로 바꾼다. 빈 값은 "제한 없음"(null). */
export function fromKstInput(value: string): string | null {
  return value ? new Date(`${value}:00+09:00`).toISOString() : null;
}

export function toBannerForm(b: AdminBanner): BannerForm {
  return {
    title: b.title,
    subtitle: b.subtitle ?? "",
    imageUrl: b.imageUrl ?? "",
    link: b.link,
    bgColor: b.bgColor,
    sortOrder: String(b.sortOrder),
    active: b.active,
    startsAt: toKstInput(b.startsAt),
    endsAt: toKstInput(b.endsAt),
  };
}

export function toBannerBody(f: BannerForm) {
  return {
    title: f.title.trim(),
    subtitle: f.subtitle.trim() || null,
    imageUrl: f.imageUrl.trim() || null,
    link: f.link.trim(),
    bgColor: f.bgColor,
    sortOrder: Number(f.sortOrder),
    active: f.active,
    startsAt: fromKstInput(f.startsAt),
    endsAt: fromKstInput(f.endsAt),
  };
}

/** 저장 전 확인. 문제가 없으면 null. 연결·이미지 주소의 세부 규칙은 서버가 판정한다. */
export function validateBannerForm(f: BannerForm): string | null {
  if (!f.title.trim()) return "제목을 입력해 주세요.";
  if (!f.link.trim()) return "연결 주소를 입력해 주세요.";
  if (!BANNER_COLORS.some((c) => c.value === f.bgColor)) return "배경색을 목록에서 골라 주세요.";
  if (!/^\d{1,4}$/.test(f.sortOrder.trim())) return "정렬 순서는 0~9999 사이 정수로 입력해 주세요.";
  if (f.startsAt && f.endsAt && f.endsAt <= f.startsAt) return "노출 종료는 노출 시작보다 뒤여야 합니다.";
  return null;
}

export type BannerState = { label: string; variant: "success" | "accent" | "neutral" | "outline" };

/** 지금 고객에게 보이는지를 한 단어로. 판정은 product.api `BannerRepository.findVisible` 과 같다. */
export function bannerState(b: Pick<AdminBanner, "active" | "startsAt" | "endsAt">, now: Date): BannerState {
  if (!b.active) return { label: "사용 안 함", variant: "neutral" };
  if (b.endsAt && new Date(b.endsAt) <= now) return { label: "종료", variant: "outline" };
  if (b.startsAt && new Date(b.startsAt) > now) return { label: "예정", variant: "accent" };
  return { label: "노출 중", variant: "success" };
}

export function formatPeriod(b: Pick<AdminBanner, "startsAt" | "endsAt">): string {
  if (!b.startsAt && !b.endsAt) return "제한 없음";
  const text = (iso: string | null) => toKstInput(iso).replace("T", " ");
  return `${text(b.startsAt)} ~ ${text(b.endsAt)}`.trim();
}

export function isValidBannerId(raw: string): boolean {
  return /^[1-9]\d{0,18}$/.test(raw);
}
