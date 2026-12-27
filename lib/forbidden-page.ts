import { STAFF_ROLE_LABELS } from "./staff-roles";

const HTML_ESCAPES: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => HTML_ESCAPES[char]);
}

/** Keycloak 이 모든 계정에 자동으로 붙이는 역할. 직원에게 의미가 없어 화면에서 뺀다. */
function isKeycloakDefaultRole(role: string): boolean {
  return role === "offline_access" || role === "uma_authorization" || role.startsWith("default-roles-");
}

function roleText(role: string): string {
  const label = Object.hasOwn(STAFF_ROLE_LABELS, role) ? STAFF_ROLE_LABELS[role] : undefined;
  return escapeHtml(label ? `${label} (${role})` : role);
}

function roleList(roles: string[], emptyText: string): string {
  if (roles.length === 0) return emptyText;
  return roles.map(roleText).join("<br>");
}

export interface ForbiddenPageInput {
  /** 막힌 화면의 메뉴 이름. 접근 규칙이 없는 주소면 `undefined`. */
  screenTitle?: string;
  /** 하나만 있으면 열 수 있는 역할 목록. */
  requiredRoles: string[];
  userRoles: string[];
  /** 로그인한 직원의 이름 또는 이메일. */
  accountName: string;
}

/**
 * 권한이 없는 화면의 403 안내 HTML(admin.front#138).
 *
 * `proxy.ts`가 직접 응답하는 본문이라 React·공용 스타일시트를 쓸 수 없다. 그래서 문자열로 만들고
 * 색은 `@posselect/ui` 토큰 값을 옮겨 적었다. 토큰에서 온 값(역할·이름)은 모두 이스케이프한다.
 */
export function renderForbiddenPage({
  screenTitle,
  requiredRoles,
  userRoles,
  accountName,
}: ForbiddenPageInput): string {
  const heading = screenTitle
    ? `「${escapeHtml(screenTitle)}」 화면을 볼 권한이 없습니다`
    : "열 수 없는 화면입니다";
  const guide = screenTitle
    ? "업무에 필요하면 시스템 관리자에게 아래 권한 중 하나를 요청하세요. 권한을 받은 뒤에는 로그아웃했다가 다시 로그인해 주세요."
    : "주소가 잘못됐거나 아직 등록되지 않은 화면입니다. 주소를 확인해 주세요.";
  const required = screenTitle
    ? `<dt>필요한 권한</dt><dd>${roleList(requiredRoles, "없음")}</dd>`
    : "";
  const ownRoles = roleList(
    userRoles.filter((role) => !isKeycloakDefaultRole(role)),
    "지정된 역할 없음",
  );

  return `<!DOCTYPE html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>권한이 없습니다 | 관리자</title>
<style>
*{box-sizing:border-box}
body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;padding:24px 16px;background:#f2f2f3;color:#1d1f20;font:15px/1.6 system-ui,-apple-system,"Apple SD Gothic Neo","Malgun Gothic",sans-serif;word-break:keep-all;overflow-wrap:anywhere}
main{width:100%;max-width:520px;padding:32px 24px;background:#fff;border:1px solid #d4d4d7}
h1{margin:0 0 12px;font-size:22px;line-height:1.35}
p{margin:0 0 20px}
dl{display:grid;grid-template-columns:auto minmax(0,1fr);gap:10px 16px;margin:0 0 24px;padding:16px;background:#f5f5f8}
dt{color:#5d5d60}
dd{margin:0;font-weight:700}
nav{display:flex;flex-wrap:wrap;gap:8px}
a{display:inline-flex;align-items:center;min-height:44px;padding:0 18px;border:1px solid #234e95;color:#234e95;font-weight:700;text-decoration:none}
a.primary{background:#234e95;color:#fff}
a:focus-visible{outline:2px solid #234e95;outline-offset:2px}
</style>
</head>
<body>
<main>
<h1>${heading}</h1>
<p>${guide}</p>
<dl>${required}<dt>지금 계정</dt><dd>${escapeHtml(accountName)}</dd><dt>지금 역할</dt><dd>${ownRoles}</dd></dl>
<nav aria-label="이동"><a class="primary" href="/admin">운영 홈으로</a><a href="/api/logout">로그아웃</a></nav>
</main>
</body>
</html>`;
}
