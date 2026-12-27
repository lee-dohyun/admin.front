import { describe, expect, it } from "vitest";
import { renderForbiddenPage } from "./forbidden-page";

function parse(html: string): Document {
  return new DOMParser().parseFromString(html, "text/html");
}

describe("renderForbiddenPage (#138)", () => {
  it("필요한 권한, 지금 계정의 역할, 운영 홈 링크를 한국어로 보여준다", () => {
    const doc = parse(
      renderForbiddenPage({
        screenTitle: "카테고리 관리",
        requiredRoles: ["PRODUCT_MANAGER", "SYSTEM_ADMIN"],
        userRoles: ["ORDER_MANAGER", "offline_access", "default-roles-staff"],
        accountName: "김직원",
      }),
    );
    expect(doc.documentElement.lang).toBe("ko");
    expect(doc.querySelector("h1")?.textContent).toBe("「카테고리 관리」 화면을 볼 권한이 없습니다");
    const values = [...doc.querySelectorAll("dd")].map((dd) => dd.innerHTML);
    expect(values).toEqual([
      "상품 담당 (PRODUCT_MANAGER)<br>시스템 관리자 (SYSTEM_ADMIN)",
      "김직원",
      "주문 담당 (ORDER_MANAGER)",
    ]);
    expect(doc.querySelector('a[href="/admin"]')?.textContent).toBe("운영 홈으로");
  });

  it("역할과 이름에 든 HTML 을 태그로 해석하지 않는다", () => {
    const evil = `<img src=x onerror="alert(1)">&'`;
    const doc = parse(
      renderForbiddenPage({ screenTitle: "주문 관리", requiredRoles: [], userRoles: [evil], accountName: evil }),
    );
    expect(doc.querySelector("img")).toBeNull();
    const values = [...doc.querySelectorAll("dd")].map((dd) => dd.textContent);
    expect(values.slice(1)).toEqual([evil, evil]);
  });

  it("운영 역할이 없으면 없다고 알리고, 접근 규칙이 없는 주소는 권한 항목을 빼고 안내한다", () => {
    const doc = parse(renderForbiddenPage({ requiredRoles: [], userRoles: ["uma_authorization"], accountName: "a@b.c" }));
    expect(doc.body.textContent).toContain("지정된 역할 없음");
    expect(doc.body.textContent).toContain("열 수 없는 화면입니다");
    expect(doc.body.textContent).not.toContain("필요한 권한");
  });
});
