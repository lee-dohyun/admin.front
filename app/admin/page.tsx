import type { Metadata } from "next";
import Link from "next/link";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import {
  AdminPageHeader,
  AdminPanel,
  AdminWorkQueue,
  EmptyState,
  Table,
  Tag,
} from "@posselect/ui";
import { verifyAdminToken } from "@/lib/auth";
import { ACCESS_COOKIE, VERIFIED_TOKEN_HEADER } from "@/lib/session";
import { serverTime } from "@/lib/claims";
import {
  type DashboardWidgetState,
  type RecentOrdersResult,
  getQuickLinks,
  getStaffRoleLabels,
  loadDashboardData,
  loadRecentOrders,
  toAdminWorkItems,
} from "@/lib/dashboard";
import { orderStatusLabel, orderStatusVariant, won } from "@/lib/orders";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "운영 홈 | 관리자",
};

const ORDER_DATE_FORMATTER = new Intl.DateTimeFormat("ko-KR", {
  timeZone: "Asia/Seoul",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
});

/**
 * 주문 일시 문자열을 한국 시간(KST) 표시 문구로 변환한다.
 *
 * 서버 컴포넌트는 컨테이너 기본 시간대(UTC)에서 실행되므로 시간대를 고정해
 * 주문 관리 화면과 동일한 날짜를 보여 준다.
 */
function formatOrderDate(createdAt: string): string {
  const date = serverTime(createdAt);
  if (Number.isNaN(date.getTime())) return createdAt;
  return ORDER_DATE_FORMATTER.format(date);
}

/**
 * 대기 여부가 아닌 전체 현황 지표(예: 전체 등록 상품) 영역.
 *
 * `AdminWorkQueue`에 섞으면 등록 상품 수 전체가 처리 대기 업무처럼 오인되므로
 * 별도 「현황」 패널에 분리해 표시한다.
 *
 * @author leedohyun
 * @since 2026-12-24
 * @see {@link https://github.com/lee-dohyun/admin.front/issues/122}
 */
function TotalSummaryPanel({
  widgets,
}: Readonly<{ widgets: DashboardWidgetState[] }>) {
  return (
    <AdminPanel title="현황" flush>
      <ul className="admin-queue-list">
        {widgets.map((widget) => (
          <li key={widget.id}>
            <Link className="admin-queue-item" href={widget.href}>
              <span className="admin-queue-text">
                <span className="admin-queue-label">{widget.title}</span>
                <span className="admin-queue-desc">{widget.description}</span>
              </span>
              {widget.result.status === "error" ? (
                <span className="admin-queue-error">조회 실패</span>
              ) : (
                <span className="admin-queue-count">
                  {widget.result.count.toLocaleString("ko-KR")}
                  <small>건</small>
                </span>
              )}
              <span className="admin-queue-arrow" aria-hidden="true">
                →
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </AdminPanel>
  );
}

/**
 * 최근 주문 패널 본문. 조회 실패와 0건을 명확히 구분한다.
 *
 * @author leedohyun
 * @since 2026-12-24
 * @see {@link https://github.com/lee-dohyun/admin.front/issues/122}
 */
function RecentOrdersBody({ result }: Readonly<{ result: RecentOrdersResult }>) {
  if (result.status === "error") {
    return (
      <div className="admin-panel-body" role="alert">
        <p className="m-0 font-bold" style={{ color: "var(--color-danger)" }}>
          조회 실패
        </p>
        <p className="m-0 mt-1 text-sm text-muted">
          일시적으로 최근 주문을 불러오지 못했습니다.
        </p>
      </div>
    );
  }

  if (result.orders.length === 0) {
    return <p className="admin-queue-done text-muted">최근 주문이 없습니다.</p>;
  }

  return (
    <Table className="admin-table">
      <thead>
        <tr>
          <th>주문번호</th>
          <th>주문일시</th>
          <th>주문자</th>
          <th className="num">금액</th>
          <th>상태</th>
        </tr>
      </thead>
      <tbody>
        {result.orders.map((order) => (
          <tr key={order.id}>
            <td>
              <Link href={`/admin/orders/${order.id}`}>#{order.id}</Link>
            </td>
            <td>{formatOrderDate(order.createdAt)}</td>
            <td>{order.ordererName}</td>
            <td className="num">{won(order.totalPrice)}</td>
            <td>
              <Tag variant={orderStatusVariant[order.status] ?? "neutral"}>
                {orderStatusLabel[order.status] ?? order.status}
              </Tag>
            </td>
          </tr>
        ))}
      </tbody>
    </Table>
  );
}

/**
 * 역할별 관리자 운영 홈(`/admin`, Server Component).
 *
 * 로그인 직후 처리해야 할 대기 업무를 먼저 보여 주고 0건 업무는 한 줄로 접는다.
 * 주문 권한이 있는 직원에게는 최근 주문 5건을 함께 표시하며, 왼쪽 메뉴와 중복되는
 * 「접근 가능한 운영 메뉴」 카드는 제거했다.
 *
 * @author leedohyun
 * @since 2026-12-24
 * @see {@link https://github.com/lee-dohyun/admin.front/issues/122}
 */
export default async function AdminHomePage() {
  const cookieStore = await cookies();
  const headerStore = await headers();
  const token = headerStore.get(VERIFIED_TOKEN_HEADER) ?? cookieStore.get(ACCESS_COOKIE)?.value;
  const claims = token ? await verifyAdminToken(token) : null;

  if (!claims || !token) {
    redirect("/login");
  }

  const roleLabels = getStaffRoleLabels(claims.roles);
  const quickLinks = getQuickLinks(claims.roles, claims.attributes);
  const [widgets, recentOrders] = await Promise.all([
    loadDashboardData(claims.roles, claims.attributes, token),
    loadRecentOrders(claims.roles, claims.attributes, token),
  ]);
  const displayName = claims.name ?? claims.email;
  const queueItems = toAdminWorkItems(widgets);
  const totalWidgets = widgets.filter((widget) => widget.kind === "total");
  const hasNoAccess =
    widgets.length === 0 && quickLinks.length === 0 && recentOrders === null;

  return (
    <>
      <AdminPageHeader
        title="운영 홈"
        description={
          <span className="inline-flex items-center gap-2 flex-wrap">
            <span>{displayName}</span>
            {roleLabels.length > 0 ? (
              roleLabels.map((label) => (
                <Tag key={label} variant="accent">
                  {label}
                </Tag>
              ))
            ) : (
              <Tag variant="neutral">할당된 운영 역할 없음</Tag>
            )}
          </span>
        }
      />

      {hasNoAccess ? (
        <div className="admin-panel">
          <EmptyState
            icon={<LockIcon />}
            title="접근 가능한 운영 메뉴가 없습니다"
            description="계정에 운영 역할이 할당되지 않았습니다. 시스템 관리자에게 필요한 역할을 요청해 주세요."
          />
        </div>
      ) : (
        <div className="admin-stack">
          {queueItems.length > 0 && (
            <AdminPanel title="처리할 일" flush>
              <AdminWorkQueue items={queueItems} linkComponent={Link} />
            </AdminPanel>
          )}

          {recentOrders !== null && (
            <AdminPanel
              title="최근 주문"
              actions={<Link href="/admin/orders">전체 보기</Link>}
              flush
            >
              <RecentOrdersBody result={recentOrders} />
            </AdminPanel>
          )}

          {totalWidgets.length > 0 && (
            <TotalSummaryPanel widgets={totalWidgets} />
          )}
        </div>
      )}
    </>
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
