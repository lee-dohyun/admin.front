/** 직원 가입 신청 화면의 순수 로직(gateway#434). 최종 검사는 auth.api 가 한다. */

/** 렐름 비밀번호 정책 `length(10) and notUsername` 의 사본. 정책을 바꾸면 같이 바꿀 것. */
export const PASSWORD_MIN_LENGTH = 10;

export type StaffSignupForm = {
  name: string;
  password: string;
  passwordConfirm: string;
  privacyConsent: boolean;
};

export type StaffSignupErrors = Partial<Record<keyof StaffSignupForm, string>>;

export function validateStaffSignup(form: StaffSignupForm, email: string): StaffSignupErrors {
  const errors: StaffSignupErrors = {};
  if (!form.name.trim()) errors.name = "이름을 입력해 주세요.";
  if (form.password.length < PASSWORD_MIN_LENGTH) {
    errors.password = `비밀번호는 ${PASSWORD_MIN_LENGTH}자 이상이어야 합니다.`;
  } else if (form.password.toLowerCase() === email.trim().toLowerCase()) {
    errors.password = "이메일과 같은 비밀번호는 사용할 수 없습니다.";
  } else if (form.password !== form.passwordConfirm) {
    errors.passwordConfirm = "비밀번호가 일치하지 않습니다.";
  }
  if (!form.privacyConsent) errors.privacyConsent = "개인정보 수집·이용에 동의해 주세요.";
  return errors;
}

/**
 * auth.api 의 `{error: "문구"}` 에서 문구를 꺼낸다. 입력 검증 실패는 `{필드명: 문구}` 모양이고 한국어가 아닐 수
 * 있어 쓰지 않는다. 게이트웨이 오류(숫자 status 포함)와 기계 코드(EMAIL_NOT_VERIFIED)도 문구가 아니다.
 */
export async function readErrorMessage(res: Response): Promise<string | null> {
  const body = (await res.json().catch(() => null)) as { error?: unknown; status?: unknown } | null;
  if (!body || typeof body.status === "number" || typeof body.error !== "string") return null;
  return /^[A-Z_]+$/.test(body.error) ? null : body.error;
}
