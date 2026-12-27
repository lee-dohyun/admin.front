"use client";

import { useEffect } from "react";
import { pageTitle } from "./page-title";

/**
 * 화면이 이미 불러온 값(상품 이름 등)으로 브라우저 제목을 바꾼다(admin.front#141).
 *
 * `generateMetadata` 에서 이름을 조회하면 화면이 부르는 같은 API 를 한 번 더 부르게 되어 쓰지 않는다.
 * 값이 오기 전에는 서버가 준 제목을 그대로 둔다.
 */
export function usePageTitle(name: string | undefined): void {
  useEffect(() => {
    if (name) document.title = pageTitle(name);
  }, [name]);
}
