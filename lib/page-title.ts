import type { Metadata } from "next";
import { type MenuItem, adminMenus } from "./menu";

/** 브라우저 탭 제목 형식. 여러 탭을 열었을 때 앞쪽만 보여도 구분되게 화면 이름을 앞에 둔다. */
export function pageTitle(name: string): string {
  return `${name} | 관리자`;
}

function findMenu(menus: MenuItem[], href: string): MenuItem | undefined {
  for (const menu of menus) {
    const found = menu.href === href ? menu : findMenu(menu.children ?? [], href);
    if (found) return found;
  }
  return undefined;
}

/**
 * 메뉴 이름을 그대로 쓰는 화면 제목(admin.front#141). 제목을 따로 적지 않아 메뉴 이름과 어긋나지 않는다.
 *
 * 화면 파일이 클라이언트 컴포넌트면 `metadata` 를 내보낼 수 없어, 같은 폴더의 `layout.tsx` 에서 쓴다.
 */
export function menuMetadata(href: string): Metadata {
  const menu = findMenu(adminMenus, href);
  if (!menu) throw new Error(`lib/menu.ts 에 없는 화면입니다: ${href}`);
  return { title: pageTitle(menu.title) };
}
