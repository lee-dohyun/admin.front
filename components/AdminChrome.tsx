"use client";

import type { ReactNode } from "react";
import { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  AdminCommandMenu,
  AdminShell,
  Tag,
  type AdminNavSection,
  type AdminSearchTarget,
} from "@posselect/ui";
import {
  type AdminMenuIconKey,
  type MenuItem,
  buildAdminNavSections,
} from "@/lib/menu";

/**
 * 사이드바 메뉴 아이콘 SVG 경로(스토리북 `adminFixtures.tsx` 기준).
 */
const MENU_ICON_PATHS: Record<AdminMenuIconKey, string> = {
  home: "M3 10l9-7 9 7v11h-6v-7H9v7H3z",
  orders: "M5 3h14v18l-3-2-2 2-2-2-2 2-2-2-3 2zM9 8h6M9 12h6",
  claims: "M9 14 4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3",
  products: "M12 3l9 5v8l-9 5-9-5V8zM3 8l9 5 9-5M12 13v8",
  submissions: "M9 3h6v4H9zM15 5h4v16H5V5h4M9 14l2 2 4-4",
  categories: "M3 6h7l2 3h9v11H3z",
  reviews: "M12 3l2.8 5.7 6.2.9-4.5 4.4 1.1 6.2L12 17.3l-5.6 2.9 1.1-6.2L3 9.6l6.2-.9z",
  questions: "M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z",
  inventory: "M3 12h4l3-8 4 16 3-8h4",
  sellers: "M4 10v11h16V10M3 10l2-7h14l2 7zM10 21v-6h4v6",
  businessInquiries: "M3 5h18v14H3zM3 6l9 7 9-7",
  members:
    "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8M22 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8",
  memberGrades: "M12 15a6 6 0 1 0 0-12 6 6 0 0 0 0 12M8.5 14 7 22l5-3 5 3-1.5-8",
  inquiries: "M21 4H3v13h5v4l5-4h8z",
  banners: "M3 5h18v14H3zM3 16l5-5 4 4 3-3 6 6",
  notices: "M3 11v3l4 .5L18 19V5L7 10.5zM7 14.5V20h3v-4",
  faqs: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.3-1 .8-1 1.7M12 17v.01",
  staffSignups: "M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8M2 21v-1a6 6 0 0 1 12 0v1M19 8v6M16 11h6",
  auditLogs: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18M12 7v5l3 2",
  guides:
    "M4 19.5A2.5 2.5 0 0 1 6.5 17H20M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z",
};

const COLLAPSE_COOKIE_NAME = "admin_nav_collapsed";
const COLLAPSE_COOKIE_MAX_AGE = 31536000;

function MenuIcon({ iconKey }: Readonly<{ iconKey: AdminMenuIconKey }>) {
  return (
    <svg
      width={18}
      height={18}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={MENU_ICON_PATHS[iconKey]} />
    </svg>
  );
}

export interface AdminChromeProps {
  /** 서버에서 권한 필터를 거친 메뉴 목록. */
  permittedMenus: MenuItem[];
  /** 성공한 대기 큐 조회 결과(`widgetId -> count`). 실패한 항목은 키 자체를 생략한다. */
  queueCounts: Record<string, number>;
  /** 서버에서 읽은 `admin_nav_collapsed` 쿠키 값(hydration 불일치 방지). */
  initialCollapsed: boolean;
  /** 로그인 직원 표시명(이름 또는 이메일). */
  displayName: string | null;
  /** 운영 역할 한국어 배지 목록. */
  roleLabels: string[];
  /** 인증 여부. 미인증이면 화면 틀 없이 본문만 렌더링한다. */
  authenticated: boolean;
  children: ReactNode;
}

const COMMAND_SEARCH_SPECS: readonly {
  href: string;
  label: string;
  buildHref: (query: string) => string;
}[] = [
  {
    href: "/admin/orders",
    label: "주문",
    buildHref: (query) => `/admin/orders?q=${encodeURIComponent(query)}`,
  },
  {
    href: "/admin/products",
    label: "상품",
    buildHref: (query) => `/admin/products?q=${encodeURIComponent(query)}`,
  },
  {
    href: "/admin/members",
    label: "회원",
    buildHref: (query) => `/admin/members?search=${encodeURIComponent(query)}`,
  },
];

/**
 * 권한이 허용된 사이드바 섹션 기준으로 `Ctrl+K` 검색 대상을 구성한다.
 *
 * 권한 없는 도메인의 검색 대상을 노출하면 검색 직후 403 화면으로 떨어지므로,
 * 이미 역할 필터를 통과한 `sections`에 포함된 경로만 등록한다.
 * 쿼리 파라미터는 각 목록 화면(`/admin/orders?q=`, `/admin/products?q=`,
 * `/admin/members?search=`)이 실제로 읽는 이름과 맞춘다.
 *
 * @author leedohyun
 * @since 2026-12-25
 * @see {@link https://github.com/lee-dohyun/admin.front/issues/142}
 */
export function buildAdminSearchTargets(sections: AdminNavSection[]): AdminSearchTarget[] {
  const permittedHrefs = new Set(sections.flatMap((section) => section.items.map((item) => item.href)));
  return COMMAND_SEARCH_SPECS.filter((spec) => permittedHrefs.has(spec.href)).map((spec) => ({
    label: spec.label,
    href: spec.buildHref,
  }));
}

/**
 * 관리자 공통 화면 틀(`@posselect/ui` `AdminShell` + `AdminCommandMenu`).
 *
 * 미인증 상태이거나 `/login` 경로에서는 메뉴와 상단바 없이 본문만 그린다.
 * 메뉴 접힘 상태는 쿠키로 저장해 새로고침 뒤에도 유지한다.
 *
 * @author leedohyun
 * @since 2026-12-25
 * @see {@link https://github.com/lee-dohyun/admin.front/issues/142}
 */
export function AdminChrome({
  permittedMenus,
  queueCounts,
  initialCollapsed,
  displayName,
  roleLabels,
  authenticated,
  children,
}: Readonly<AdminChromeProps>) {
  const pathname = usePathname();
  const router = useRouter();
  const [searchOpen, setSearchOpen] = useState(false);

  if (!authenticated || pathname === "/login" || pathname === "/signup") {
    return <>{children}</>;
  }

  const sections: AdminNavSection[] = buildAdminNavSections(
    permittedMenus,
    queueCounts
  ).map((group) => ({
    title: group.title,
    items: group.items.map((item) => ({
      label: item.title,
      href: item.href,
      exact: item.exact,
      count: item.count,
      icon: <MenuIcon iconKey={item.iconKey} />,
    })),
  }));

  const searchTargets = buildAdminSearchTargets(sections);

  const handleCollapsedChange = (next: boolean) => {
    document.cookie = `${COLLAPSE_COOKIE_NAME}=${next ? "1" : "0"}; path=/; max-age=${COLLAPSE_COOKIE_MAX_AGE}; SameSite=Lax`;
  };

  return (
    <AdminShell
      brand={
        <Link href="/admin" style={{ color: "inherit", textDecoration: "none" }}>
          PosSelect 관리자
        </Link>
      }
      sections={sections}
      currentPath={pathname ?? ""}
      defaultCollapsed={initialCollapsed}
      onCollapsedChange={handleCollapsedChange}
      onOpenSearch={() => setSearchOpen(true)}
      linkComponent={Link}
      account={
        <>
          {displayName && (
            <span className="truncate max-w-[100px] sm:max-w-[200px]">
              {displayName}
            </span>
          )}
          {roleLabels.map((label) => (
            <Tag key={label} variant="accent">
              {label}
            </Tag>
          ))}
          <a href="/api/logout">로그아웃</a>
        </>
      }
    >
      {children}
      {searchOpen && (
        <AdminCommandMenu
          sections={sections}
          searchTargets={searchTargets}
          onSelect={(href) => {
            setSearchOpen(false);
            router.push(href);
          }}
          onClose={() => setSearchOpen(false)}
        />
      )}
    </AdminShell>
  );
}
