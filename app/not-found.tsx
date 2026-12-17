import type { Metadata } from "next";
import Link from "next/link";
import { BlueprintCorners, EmptyState } from "@posselect/ui";

export const metadata: Metadata = {
  title: "페이지를 찾을 수 없습니다 | 관리자",
};

/**
 * 관리자 앱 404 화면 (Server Component).
 *
 * 존재하지 않는 경로 접근 시 Next 기본 404 대신 한글 안내와 관리자 홈 복귀 동선을 제공한다.
 *
 * @see {@link https://github.com/lee-dohyun/gateway/issues/400}
 */
export default function NotFound() {
  return (
    <main
      style={{
        minHeight: "60vh",
        background: "var(--color-bg)",
        color: "var(--color-text)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: "48px 24px 96px",
      }}
    >
      <div style={{ width: "100%", maxWidth: 480 }}>
        <EmptyState
          icon={<CompassIcon />}
          title="페이지를 찾을 수 없습니다"
          description="요청하신 관리자 페이지의 주소가 잘못되었거나 삭제되었습니다."
          action={
            <Link href="/admin/products" className="btn btn-primary blueprint">
              <BlueprintCorners />
              관리자 홈으로
            </Link>
          }
        />
      </div>
    </main>
  );
}

/** EmptyState 아이콘 자리에 들어가는 40px 나침반 라인 아이콘. */
function CompassIcon() {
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
      <circle cx="12" cy="12" r="9.5" />
      <path d="m15.5 8.5-2 5-5 2 2-5 5-2Z" />
    </svg>
  );
}
