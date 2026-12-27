import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { type MenuItem, adminMenus } from "./menu";
import { menuMetadata } from "./page-title";

const flatten = (menus: MenuItem[]): MenuItem[] => menus.flatMap((menu) => [menu, ...flatten(menu.children ?? [])]);

/** 승인 화면은 gateway#434 작업과 겹쳐 이번에 고치지 않았다. 제목을 넣으면 이 목록에서 뺀다. */
const TITLE_PENDING = new Set(["/admin/staff-signups"]);

describe("화면 제목 (#141)", () => {
  it("메뉴 이름으로 「주문 관리 | 관리자」 형식을 만들고, 메뉴에 없는 주소는 빌드에서 실패한다", () => {
    expect(menuMetadata("/admin/orders").title).toBe("주문 관리 | 관리자");
    expect(menuMetadata("/admin/orders/claims").title).toBe("취소·반품 신청 | 관리자");
    expect(() => menuMetadata("/admin/nope")).toThrow();
  });

  it.each(flatten(adminMenus).filter((menu) => !TITLE_PENDING.has(menu.href)).map((menu) => [menu.title, menu.href]))(
    "「%s」 화면이 제 제목을 내보낸다",
    (title, href) => {
      const dir = path.join(process.cwd(), "app", href);
      const sources = ["layout.tsx", "page.tsx"]
        .map((file) => path.join(dir, file))
        .filter((file) => fs.existsSync(file))
        .map((file) => fs.readFileSync(file, "utf8"))
        .join("\n");
      expect(sources.includes(`menuMetadata("${href}")`) || sources.includes(`"${title} | 관리자"`)).toBe(true);
    },
  );
});
