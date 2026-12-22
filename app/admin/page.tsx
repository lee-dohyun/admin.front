import type { Metadata } from "next";
import Link from "next/link";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { BlueprintCorners, EmptyState, Tag } from "@posselect/ui";
import { verifyAdminToken } from "@/lib/auth";
import {
  type DashboardWidgetState,
  getQuickLinks,
  getStaffRoleLabels,
  loadDashboardData,
} from "@/lib/dashboard";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "운영 홈 | 관리자",
};

/**
 * 위젯 조회 결과에 맞는 상태 배지를 렌더링한다.
 *
 * 조회 실패와 0건을 시각적으로 명확히 구분해, 데이터가 없거나 일시 오류가 난 경우를
 * "대기 없음(0건)"으로 오인하지 않도록 한다.
 */
function WidgetStatusTag({ widget }: Readonly<{ widget: DashboardWidgetState }>) {
  if (widget.result.status === "error") {
    return <Tag variant="danger">조회 실패</Tag>;
  }
  if (widget.kind === "total") {
    return <Tag variant="neutral">현황</Tag>;
  }
  if (widget.result.count > 0) {
    return <Tag variant="warning">처리 필요</Tag>;
  }
  return <Tag variant="success">대기 없음</Tag>;
}

/**
 * 위젯 건수 표시 영역. 실패 시 0으로 추정하지 않고 실패 안내를 노출한다.
 */
function WidgetCount({ widget }: Readonly<{ widget: DashboardWidgetState }>) {
  if (widget.result.status === "error") {
    return (
      <div className="my-1">
        <div
          className="text-xl font-bold"
          style={{ color: "var(--color-danger)" }}
        >
          조회 실패
        </div>
        <p className="text-xs text-muted m-0 mt-1">
          일시적으로 건수를 불러오지 못했습니다.
        </p>
      </div>
    );
  }
  return (
    <div
      className="text-3xl font-bold tabular-nums my-1"
      style={{ color: "var(--color-text)" }}
    >
      {widget.result.count.toLocaleString("ko-KR")}건
    </div>
  );
}

/**
 * 역할별 관리자 운영 홈(`/admin`, Server Component).
 *
 * 로그인 직후 모든 역할이 403 없이 진입할 수 있는 공통 홈이다.
 * 검증된 `ADMIN_ACCESS_TOKEN`의 역할에 따라 접근 가능한 대기 업무 큐와 메뉴 바로가기만
 * 서버에서 렌더링·조회해 권한 없는 API 호출(403)을 원천 방지한다.
 *
 * @author leedohyun
 * @since 2026-12-22
 * @see {@link https://github.com/lee-dohyun/admin.front/issues/107}
 */
export default async function AdminHomePage() {
  const cookieStore = await cookies();
  const token = cookieStore.get("ADMIN_ACCESS_TOKEN")?.value;
  const claims = token ? await verifyAdminToken(token) : null;

  if (!claims || !token) {
    redirect("/login");
  }

  const roleLabels = getStaffRoleLabels(claims.roles);
  const quickLinks = getQuickLinks(claims.roles, claims.attributes);
  const widgets = await loadDashboardData(claims.roles, claims.attributes, token);
  const displayName = claims.name ?? claims.email;

  return (
    <main className="max-w-5xl mx-auto px-4 py-6 sm:px-6 sm:py-8">
      <header className="mb-6 pb-4" style={{ borderBottom: "1px solid var(--color-divider)" }}>
        <div className="flex flex-col gap-2 sm:flex-row sm:items-baseline sm:justify-between">
          <h1 className="text-2xl font-bold m-0">운영 홈</h1>
          <div className="flex items-center gap-2 flex-wrap text-sm min-w-0">
            <span className="font-medium break-all">{displayName}</span>
            {roleLabels.length > 0 ? (
              roleLabels.map((label) => (
                <Tag key={label} variant="accent">
                  {label}
                </Tag>
              ))
            ) : (
              <Tag variant="neutral">할당된 운영 역할 없음</Tag>
            )}
          </div>
        </div>
        <p className="text-sm text-muted mt-2 mb-0">
          부여된 권한 범위의 대기 업무 현황과 바로가기를 확인할 수 있습니다.
        </p>
      </header>

      {widgets.length === 0 && quickLinks.length === 0 ? (
        <div className="py-8">
          <EmptyState
            icon={<LockIcon />}
            title="접근 가능한 운영 메뉴가 없습니다"
            description="계정에 운영 역할이 할당되지 않았습니다. 시스템 관리자에게 필요한 역할을 요청해 주세요."
          />
        </div>
      ) : (
        <>
          {widgets.length > 0 && (
            <section aria-labelledby="dashboard-queues-heading" className="mb-8">
              <h2 id="dashboard-queues-heading" className="text-lg font-bold mb-3">
                대기 업무 현황
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {widgets.map((widget) => (
                  <article
                    key={widget.id}
                    className="card blueprint elev-sm"
                    style={{ padding: "16px" }}
                  >
                    <BlueprintCorners />
                    <div className="flex items-center justify-between gap-2">
                      <span className="card-kicker">{widget.kicker}</span>
                      <WidgetStatusTag widget={widget} />
                    </div>
                    <h3 className="card-title m-0">{widget.title}</h3>
                    <WidgetCount widget={widget} />
                    <p className="card-body">{widget.description}</p>
                    <div className="pt-2">
                      <Link
                        href={widget.href}
                        className="btn btn-secondary"
                        style={{ width: "100%" }}
                      >
                        {widget.linkLabel}
                      </Link>
                    </div>
                  </article>
                ))}
              </div>
            </section>
          )}

          {quickLinks.length > 0 && (
            <section aria-labelledby="dashboard-menus-heading">
              <h2 id="dashboard-menus-heading" className="text-lg font-bold mb-3">
                접근 가능한 운영 메뉴
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {quickLinks.map((item) => (
                  <Link
                    key={item.href}
                    href={item.href}
                    className="card blueprint elev-sm"
                    style={{
                      padding: "14px 16px",
                      textDecoration: "none",
                      color: "var(--color-text)",
                    }}
                  >
                    <BlueprintCorners />
                    <div className="flex items-center justify-between gap-2">
                      <span className="card-title m-0">{item.title}</span>
                      <span aria-hidden="true" style={{ color: "var(--color-accent)" }}>
                        →
                      </span>
                    </div>
                    {item.description && (
                      <p className="card-body">{item.description}</p>
                    )}
                  </Link>
                ))}
              </div>
            </section>
          )}
        </>
      )}
    </main>
  );
}

/** EmptyState 아이콘 자리에 들어가는 40px 자물쇠 라인 아이콘. */
function LockIcon() {
  return (
    <svg
      width={40}
      height={40}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      strokeLinecap="square"
      aria-hidden="true"
    >
      <rect x="4" y="10" width="16" height="11" />
      <path d="M8 10V7a4 4 0 0 1 8 0v3" />
      <path d="M12 14.5v2" />
    </svg>
  );
}
