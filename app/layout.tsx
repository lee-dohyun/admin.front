import type { Metadata } from "next";
import { cookies, headers } from "next/headers";
import { verifyAdminToken } from "@/lib/auth";
import { ACCESS_COOKIE, VERIFIED_TOKEN_HEADER } from "@/lib/session";
import { getStaffRoleLabels, loadDashboardData } from "@/lib/dashboard";
import { adminMenus, filterMenus } from "@/lib/menu";
import { AdminChrome } from "@/components/AdminChrome";
import "./globals.css";

export const metadata: Metadata = {
  title: "관리자",
  description: "posselect.com 쇼핑몰 관리자",
  icons: {
    icon: "https://image.posselect.com/cdn/favicons/favicon-transparent-red-256.png",
  },
  openGraph: {
    title: "관리자 | PosSelect",
    description: "posselect.com 쇼핑몰 관리자",
    url: "https://admin.posselect.com",
    siteName: "PosSelect",
    images: [
      {
        url: "https://image.posselect.com/cdn/logos/posselect-og-share.png",
        width: 1200,
        height: 630,
        alt: "PosSelect 대표 이미지",
      },
    ],
    locale: "ko_KR",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "관리자 | PosSelect",
    description: "posselect.com 쇼핑몰 관리자",
    images: ["https://image.posselect.com/cdn/logos/posselect-og-share.png"],
  },
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const cookieStore = await cookies();
  const headerStore = await headers();
  const token = headerStore.get(VERIFIED_TOKEN_HEADER) ?? cookieStore.get(ACCESS_COOKIE)?.value;
  const claims = token ? await verifyAdminToken(token) : null;
  const initialCollapsed = cookieStore.get("admin_nav_collapsed")?.value === "1";

  // 미인증 상태(/login 등)에서는 requiredRoles: []인 「운영 홈」 메뉴도 노출하지 않는다(admin.front#107).
  const permittedMenus = claims
    ? filterMenus(adminMenus, claims.roles, claims.attributes)
    : [];

  const queueCounts: Record<string, number> = {};
  if (claims && token) {
    const widgets = await loadDashboardData(claims.roles, claims.attributes, token);
    for (const widget of widgets) {
      if (widget.result.status === "ok") {
        queueCounts[widget.id] = widget.result.count;
      }
    }
  }

  const displayName = claims ? (claims.name ?? claims.email) : null;
  const roleLabels = claims ? getStaffRoleLabels(claims.roles) : [];

  return (
    <html lang="ko">
      <body>
        <AdminChrome
          permittedMenus={permittedMenus}
          queueCounts={queueCounts}
          initialCollapsed={initialCollapsed}
          displayName={displayName}
          roleLabels={roleLabels}
          authenticated={claims !== null}
        >
          {children}
        </AdminChrome>
      </body>
    </html>
  );
}
