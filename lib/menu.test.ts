import { describe, expect, it } from "vitest";
import { type MenuItem, adminMenus, hasPermission, resolveAccess } from "./menu";

describe("hasPermission", () => {
  describe("RBAC (역할) 검사", () => {
    it("requiredRoles가 undefined면 userRoles와 무관하게 허용한다", () => {
      expect(hasPermission(undefined, undefined)).toBe(true);
      expect(hasPermission(undefined, [])).toBe(true);
      expect(hasPermission(undefined, ["PRODUCT_MANAGER"])).toBe(true);
    });

    it("requiredRoles가 빈 배열이면(전원 공개 명시) 허용한다", () => {
      expect(hasPermission([], undefined)).toBe(true);
      expect(hasPermission([], [])).toBe(true);
    });

    it("requiredRoles가 있는데 userRoles가 undefined면 거부한다", () => {
      expect(hasPermission(["PRODUCT_MANAGER"], undefined)).toBe(false);
    });

    it("requiredRoles가 있는데 userRoles가 빈 배열이면 거부한다", () => {
      expect(hasPermission(["PRODUCT_MANAGER"], [])).toBe(false);
    });

    it("userRoles가 requiredRoles 중 어느 것도 포함하지 않으면 거부한다", () => {
      expect(hasPermission(["PRODUCT_MANAGER"], ["ORDER_MANAGER"])).toBe(false);
    });

    it("userRoles가 requiredRoles 중 하나라도 포함하면(OR) 허용한다", () => {
      expect(
        hasPermission(["PRODUCT_MANAGER", "SYSTEM_ADMIN"], ["SYSTEM_ADMIN"])
      ).toBe(true);
    });

    it("userRoles가 requiredRoles를 정확히 하나만 가져도 허용한다(부분 일치)", () => {
      expect(
        hasPermission(
          ["PRODUCT_MANAGER", "SYSTEM_ADMIN"],
          ["ORDER_MANAGER", "PRODUCT_MANAGER"]
        )
      ).toBe(true);
    });
  });

  describe("ABAC (속성) 검사", () => {
    it("requiredAttributes가 undefined면 역할만 통과해도 허용한다", () => {
      expect(hasPermission(undefined, undefined, undefined, undefined)).toBe(
        true
      );
    });

    it("requiredAttributes가 빈 객체면 허용한다", () => {
      expect(hasPermission(undefined, undefined, {}, undefined)).toBe(true);
    });

    it("requiredAttributes가 있는데 userAttributes가 undefined면 거부한다", () => {
      expect(
        hasPermission(undefined, undefined, { region: "seoul" }, undefined)
      ).toBe(false);
    });

    it("요구하는 속성 키가 userAttributes에 없으면 거부한다", () => {
      expect(
        hasPermission(undefined, undefined, { region: "seoul" }, { team: "a" })
      ).toBe(false);
    });

    it("문자열 대 문자열 속성값이 일치하면 허용한다", () => {
      expect(
        hasPermission(
          undefined,
          undefined,
          { region: "seoul" },
          { region: "seoul" }
        )
      ).toBe(true);
    });

    it("문자열 대 문자열 속성값이 불일치하면 거부한다", () => {
      expect(
        hasPermission(
          undefined,
          undefined,
          { region: "seoul" },
          { region: "busan" }
        )
      ).toBe(false);
    });

    it("요구값이 배열이고 사용자값이 그 중 하나를 포함하면(OR) 허용한다", () => {
      expect(
        hasPermission(
          undefined,
          undefined,
          { region: ["seoul", "busan"] },
          { region: "busan" }
        )
      ).toBe(true);
    });

    it("사용자값이 배열이고 요구값(문자열)을 포함하면 허용한다", () => {
      expect(
        hasPermission(
          undefined,
          undefined,
          { region: "seoul" },
          { region: ["seoul", "incheon"] }
        )
      ).toBe(true);
    });

    it("요구값 배열과 사용자값 배열의 교집합이 없으면 거부한다", () => {
      expect(
        hasPermission(
          undefined,
          undefined,
          { region: ["seoul", "busan"] },
          { region: ["daegu", "incheon"] }
        )
      ).toBe(false);
    });

    it("requiredAttributes에 여러 키가 있으면 전부(AND) 만족해야 허용한다", () => {
      const required = { region: "seoul", team: "a" };
      expect(
        hasPermission(undefined, undefined, required, {
          region: "seoul",
          team: "a",
        })
      ).toBe(true);
      // 하나만 만족하면 여전히 거부
      expect(
        hasPermission(undefined, undefined, required, {
          region: "seoul",
          team: "b",
        })
      ).toBe(false);
    });
  });

  describe("RBAC + ABAC 결합", () => {
    it("역할은 통과하지만 속성이 불일치하면 거부한다", () => {
      expect(
        hasPermission(
          ["PRODUCT_MANAGER"],
          ["PRODUCT_MANAGER"],
          { region: "seoul" },
          { region: "busan" }
        )
      ).toBe(false);
    });

    it("속성은 통과하지만 역할이 불일치하면 거부한다", () => {
      expect(
        hasPermission(
          ["PRODUCT_MANAGER"],
          ["ORDER_MANAGER"],
          { region: "seoul" },
          { region: "seoul" }
        )
      ).toBe(false);
    });

    it("역할과 속성이 모두 통과하면 허용한다", () => {
      expect(
        hasPermission(
          ["PRODUCT_MANAGER", "SYSTEM_ADMIN"],
          ["SYSTEM_ADMIN"],
          { region: "seoul" },
          { region: "seoul" }
        )
      ).toBe(true);
    });
  });
});

describe("resolveAccess / matchesPrefix (stretch)", () => {
  const menus: MenuItem[] = [
    {
      title: "상품 관리",
      href: "/admin/products",
      apiPrefixes: ["/api/admin/products"],
      requiredRoles: ["PRODUCT_MANAGER", "SYSTEM_ADMIN"],
      children: [
        {
          title: "상품 옵션 관리",
          href: "/admin/products/options",
          apiPrefixes: ["/api/admin/products/options"],
          requiredRoles: ["SYSTEM_ADMIN"],
        },
      ],
    },
    {
      title: "주문 관리",
      href: "/admin/orders",
      apiPrefixes: ["/api/admin/orders"],
      requiredRoles: ["ORDER_MANAGER", "SYSTEM_ADMIN"],
    },
  ];

  it("정확히 일치하는 화면 경로(href)에 규칙을 매칭한다", () => {
    expect(resolveAccess(menus, "/admin/products")?.title).toBe("상품 관리");
  });

  it("하위 경로도 세그먼트 경계 기준으로 매칭한다", () => {
    expect(resolveAccess(menus, "/admin/orders/123")?.title).toBe("주문 관리");
  });

  it("이름이 비슷할 뿐인 별개 경로는 매칭하지 않는다 (세그먼트 경계)", () => {
    expect(resolveAccess(menus, "/admin/products-secret")).toBeUndefined();
  });

  it("apiPrefixes 경로도 화면 경로와 동일하게 매칭한다", () => {
    expect(resolveAccess(menus, "/api/admin/orders/123")?.title).toBe(
      "주문 관리"
    );
  });

  it("자식 메뉴가 더 구체적인 규칙을 가지면 자식을 우선 매칭한다", () => {
    expect(resolveAccess(menus, "/admin/products/options")?.title).toBe(
      "상품 옵션 관리"
    );
  });

  it("규칙이 정의되지 않은 경로는 undefined를 반환한다 (deny-by-default 전제)", () => {
    expect(resolveAccess(menus, "/admin/unknown")).toBeUndefined();
  });

  it("exactMatch가 true인 메뉴는 정확히 같은 경로만 매칭하고 하위 경로는 물려주지 않는다", () => {
    const menusWithHome: MenuItem[] = [
      {
        title: "운영 홈",
        href: "/admin",
        exactMatch: true,
        requiredRoles: [],
      },
      ...menus,
    ];

    expect(resolveAccess(menusWithHome, "/admin")?.title).toBe("운영 홈");
    expect(resolveAccess(menusWithHome, "/admin/products")?.title).toBe("상품 관리");
    expect(resolveAccess(menusWithHome, "/admin/unknown")).toBeUndefined();
    expect(resolveAccess(menusWithHome, "/admin-secret")).toBeUndefined();
  });
});

/**
 * 실제 `adminMenus` 를 대상으로 하는 회귀 방지 테스트.
 *
 * 위 테스트들은 로컬 픽스처를 쓰므로 "실제 메뉴에 등록을 빠뜨렸다"를 잡지 못한다.
 * `apiPrefixes` 누락은 화면만 열리고 API 는 deny-by-default 로 403 이 되는 형태로
 * 드러나는데, 화면을 열어보기 전까지 눈에 띄지 않는다(admin.front#12).
 */
describe("adminMenus 등록 상태", () => {
  it("회원 관리 화면 경로가 등록돼 있다", () => {
    expect(resolveAccess(adminMenus, "/admin/members")?.title).toBe("회원 관리");
  });

  it("회원 관리 API 경로도 등록돼 있다 (누락하면 API가 403이 된다)", () => {
    expect(resolveAccess(adminMenus, "/api/admin/members")?.title).toBe("회원 관리");
    expect(resolveAccess(adminMenus, "/api/admin/members/some-uuid")?.title).toBe("회원 관리");
  });

  it("회원 관리는 MEMBER_MANAGER 또는 SYSTEM_ADMIN 만 접근한다", () => {
    const rule = resolveAccess(adminMenus, "/api/admin/members")!;

    expect(hasPermission(rule.requiredRoles, ["MEMBER_MANAGER"])).toBe(true);
    expect(hasPermission(rule.requiredRoles, ["SYSTEM_ADMIN"])).toBe(true);
    expect(hasPermission(rule.requiredRoles, ["ORDER_MANAGER"])).toBe(false);
    expect(hasPermission(rule.requiredRoles, ["PRODUCT_MANAGER"])).toBe(false);
  });

  /**
   * 카테고리 수정/삭제는 `/api/admin/categories/{id}` 로 나간다(admin.front#40).
   * 등록된 apiPrefixes 는 `/api/admin/categories` 하나뿐이라, 하위 경로가 이 규칙에
   * 매칭되는지가 기능의 전제다 — 매칭되지 않으면 미들웨어가 deny-by-default 로 막아
   * 수정/삭제 버튼이 전부 403 이 된다. 접두사를 지우거나 좁히는 변경을 잡는다.
   */
  it("카테고리 하위 API 경로가 같은 규칙에 매칭된다 (수정/삭제의 전제)", () => {
    expect(resolveAccess(adminMenus, "/api/admin/categories")?.title).toBe("카테고리 관리");
    expect(resolveAccess(adminMenus, "/api/admin/categories/9001")?.title).toBe("카테고리 관리");
  });

  it("카테고리 관리는 PRODUCT_MANAGER 또는 SYSTEM_ADMIN 만 접근한다", () => {
    const rule = resolveAccess(adminMenus, "/api/admin/categories/9001")!;

    expect(hasPermission(rule.requiredRoles, ["PRODUCT_MANAGER"])).toBe(true);
    expect(hasPermission(rule.requiredRoles, ["SYSTEM_ADMIN"])).toBe(true);
    expect(hasPermission(rule.requiredRoles, ["ORDER_MANAGER"])).toBe(false);
    expect(hasPermission(rule.requiredRoles, [])).toBe(false);
  });
});

describe("상품 검수(admin.front#47) 접근 규칙", () => {
  it("화면과 API 모두 규칙이 있고 PRODUCT_MANAGER/SYSTEM_ADMIN 만 허용한다", () => {
    for (const path of ["/admin/submissions", "/admin/submissions/3", "/api/admin/submissions", "/api/admin/submissions/3/approve"]) {
      const access = resolveAccess(adminMenus, path);
      expect(access?.title).toBe("상품 검수");
      expect(hasPermission(access!.requiredRoles, ["PRODUCT_MANAGER"])).toBe(true);
      expect(hasPermission(access!.requiredRoles, ["SYSTEM_ADMIN"])).toBe(true);
      expect(hasPermission(access!.requiredRoles, ["ORDER_MANAGER"])).toBe(false);
    }
  });
  it("비슷한 이름의 경로는 규칙을 물려받지 않는다", () => {
    expect(resolveAccess(adminMenus, "/api/admin/submissions-export")).toBeUndefined();
  });
});

describe("회원 등급 관리(gateway#80) 접근 규칙", () => {
  it("등급 정책 화면과 API 는 「등급 관리」 규칙, MEMBER_MANAGER/SYSTEM_ADMIN 만 허용한다", () => {
    for (const path of ["/admin/member-grades", "/api/admin/member-grades", "/api/admin/member-grades/SILVER"]) {
      const access = resolveAccess(adminMenus, path);
      expect(access?.title).toBe("등급 관리");
      expect(hasPermission(access!.requiredRoles, ["MEMBER_MANAGER"])).toBe(true);
      expect(hasPermission(access!.requiredRoles, ["SYSTEM_ADMIN"])).toBe(true);
      expect(hasPermission(access!.requiredRoles, ["ORDER_MANAGER"])).toBe(false);
      expect(hasPermission(access!.requiredRoles, [])).toBe(false);
    }
  });
  it("회원 등급 수동 조정 API 는 「회원 관리」 규칙을 탄다", () => {
    expect(resolveAccess(adminMenus, "/api/admin/members/some-uuid/grade")?.title).toBe("회원 관리");
  });
});

describe("리뷰 관리(gateway#333) 접근 규칙", () => {
  it("화면과 API 모두 규칙이 있고 PRODUCT_MANAGER/SYSTEM_ADMIN 만 허용한다", () => {
    for (const path of [
      "/admin/reviews",
      "/api/admin/reviews",
      "/api/admin/reviews/42/visibility",
    ]) {
      const access = resolveAccess(adminMenus, path);
      expect(access?.title).toBe("리뷰 관리");
      expect(hasPermission(access!.requiredRoles, ["PRODUCT_MANAGER"])).toBe(true);
      expect(hasPermission(access!.requiredRoles, ["SYSTEM_ADMIN"])).toBe(true);
      expect(hasPermission(access!.requiredRoles, ["ORDER_MANAGER"])).toBe(false);
      expect(hasPermission(access!.requiredRoles, [])).toBe(false);
    }
  });

  it("비슷한 이름의 경로는 규칙을 물려받지 않는다", () => {
    expect(resolveAccess(adminMenus, "/api/admin/reviews-export")).toBeUndefined();
  });
});

describe("1:1 문의 관리(gateway#335) 접근 규칙", () => {
  it("화면과 API 모두 규칙이 있고 MEMBER_MANAGER/SYSTEM_ADMIN 만 허용한다", () => {
    for (const path of [
      "/admin/inquiries",
      "/api/admin/inquiries",
      "/api/admin/inquiries/15/answer",
    ]) {
      const access = resolveAccess(adminMenus, path);
      expect(access?.title).toBe("1:1 문의 관리");
      expect(hasPermission(access!.requiredRoles, ["MEMBER_MANAGER"])).toBe(true);
      expect(hasPermission(access!.requiredRoles, ["SYSTEM_ADMIN"])).toBe(true);
      expect(hasPermission(access!.requiredRoles, ["ORDER_MANAGER"])).toBe(false);
      expect(hasPermission(access!.requiredRoles, ["PRODUCT_MANAGER"])).toBe(false);
      expect(hasPermission(access!.requiredRoles, [])).toBe(false);
    }
  });

  it("비슷한 이름의 경로는 규칙을 물려받지 않는다", () => {
    expect(resolveAccess(adminMenus, "/api/admin/inquiries-export")).toBeUndefined();
  });
});

describe("배너 관리(gateway#415) 접근 규칙", () => {
  it("화면과 API 모두 규칙이 있고 PRODUCT_MANAGER/SYSTEM_ADMIN 만 허용한다", () => {
    for (const path of ["/admin/banners", "/api/admin/banners", "/api/admin/banners/9001"]) {
      const access = resolveAccess(adminMenus, path);
      expect(access?.title).toBe("배너 관리");
      expect(hasPermission(access!.requiredRoles, ["PRODUCT_MANAGER"])).toBe(true);
      expect(hasPermission(access!.requiredRoles, ["SYSTEM_ADMIN"])).toBe(true);
      expect(hasPermission(access!.requiredRoles, ["ORDER_MANAGER"])).toBe(false);
      expect(hasPermission(access!.requiredRoles, ["MEMBER_MANAGER"])).toBe(false);
    }
  });
});

describe("입점·광고 문의(gateway#412) 접근 규칙", () => {
  it("화면과 API 모두 PARTNER/SYSTEM_ADMIN 만 허용한다", () => {
    for (const path of [
      "/admin/business-inquiries",
      "/api/admin/business-inquiries",
      "/api/admin/business-inquiries/some-uuid/status",
    ]) {
      const access = resolveAccess(adminMenus, path);
      expect(access?.title).toBe("입점·광고 문의");
      expect(hasPermission(access!.requiredRoles, ["PARTNER"])).toBe(true);
      expect(hasPermission(access!.requiredRoles, ["SYSTEM_ADMIN"])).toBe(true);
      expect(hasPermission(access!.requiredRoles, ["MEMBER_MANAGER"])).toBe(false);
      expect(hasPermission(access!.requiredRoles, [])).toBe(false);
    }
  });
});

describe("감사 기록(gateway#416) 접근 규칙", () => {
  it("화면과 API 모두 SYSTEM_ADMIN 만 허용한다", () => {
    for (const path of ["/admin/audit-logs", "/api/admin/audit-logs"]) {
      const access = resolveAccess(adminMenus, path);
      expect(access?.title).toBe("감사 기록");
      expect(hasPermission(access!.requiredRoles, ["SYSTEM_ADMIN"])).toBe(true);
      for (const role of ["PRODUCT_MANAGER", "ORDER_MANAGER", "MEMBER_MANAGER", "PARTNER"]) {
        expect(hasPermission(access!.requiredRoles, [role])).toBe(false);
      }
      expect(hasPermission(access!.requiredRoles, [])).toBe(false);
    }
  });
});

describe("공지사항·FAQ 관리(gateway#417) 접근 규칙", () => {
  it.each([
    ["공지사항 관리", ["/admin/notices", "/api/admin/notices", "/api/admin/notices/9"]],
    ["FAQ 관리", ["/admin/faqs", "/api/admin/faqs", "/api/admin/faqs/some-uuid"]],
  ])("%s 는 화면과 API 모두 MEMBER_MANAGER/SYSTEM_ADMIN 만 허용한다", (title, paths) => {
    for (const path of paths) {
      const access = resolveAccess(adminMenus, path);
      expect(access?.title).toBe(title);
      expect(hasPermission(access!.requiredRoles, ["MEMBER_MANAGER"])).toBe(true);
      expect(hasPermission(access!.requiredRoles, ["SYSTEM_ADMIN"])).toBe(true);
      expect(hasPermission(access!.requiredRoles, ["PARTNER"])).toBe(false);
      expect(hasPermission(access!.requiredRoles, [])).toBe(false);
    }
  });
});

describe("운영 홈(/admin, admin.front#107) 접근 규칙", () => {
  it("/admin은 exactMatch와 requiredRoles: []로 등록되어 인증된 모든 staff 역할을 허용한다", () => {
    const access = resolveAccess(adminMenus, "/admin");
    expect(access).toBeDefined();
    expect(access?.title).toBe("운영 홈");
    expect(access?.href).toBe("/admin");
    expect(access?.exactMatch).toBe(true);
    expect(access?.requiredRoles).toEqual([]);
    expect(access?.apiPrefixes).toBeUndefined();

    for (const roles of [
      ["ORDER_MANAGER"],
      ["MEMBER_MANAGER"],
      ["PARTNER"],
      ["PRODUCT_MANAGER"],
      ["SYSTEM_ADMIN"],
      [],
    ]) {
      expect(hasPermission(access!.requiredRoles, roles)).toBe(true);
    }
  });

  it("/admin 규칙은 하위 미등록 경로로 확장되지 않는다 (deny-by-default 유지)", () => {
    expect(resolveAccess(adminMenus, "/admin/unknown")).toBeUndefined();
    expect(resolveAccess(adminMenus, "/admin/settings")).toBeUndefined();
    expect(resolveAccess(adminMenus, "/admin/products-secret")).toBeUndefined();
    expect(resolveAccess(adminMenus, "/api/admin/unknown")).toBeUndefined();
  });

  it("기존 하위 경로의 역할 제한은 /admin 추가로 인해 약화되지 않는다", () => {
    const productsRule = resolveAccess(adminMenus, "/admin/products");
    expect(productsRule?.title).toBe("상품 관리");
    expect(hasPermission(productsRule!.requiredRoles, ["ORDER_MANAGER"])).toBe(false);
    expect(hasPermission(productsRule!.requiredRoles, ["MEMBER_MANAGER"])).toBe(false);
    expect(hasPermission(productsRule!.requiredRoles, ["PARTNER"])).toBe(false);
  });
});
