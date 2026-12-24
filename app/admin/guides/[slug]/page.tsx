import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getStaffGuideBySlug } from "@/lib/guides";
import { isSafeHref, MarkdownContent } from "@/lib/markdown";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const guide = getStaffGuideBySlug(slug);
  return {
    title: guide ? `${guide.title} | 관리자` : "사용 설명서 | 관리자",
  };
}

export default async function AdminGuideDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const guide = getStaffGuideBySlug(slug);
  if (!guide) {
    notFound();
  }

  const metaRows: Array<{ label: string; value: string; isLink?: boolean }> = [
    { label: "대상", value: guide.target },
    { label: "화면 주소", value: guide.screenUrl, isLink: true },
    { label: "필요한 권한", value: guide.permission },
    { label: "최종 확인", value: guide.lastVerified },
    { label: "관련 이슈", value: guide.relatedIssue },
  ].filter((row) => row.value.trim().length > 0);

  return (
    <div className="max-w-4xl mx-auto px-4 py-6 sm:px-6 sm:py-8">
      <div className="mb-5">
        <Link
          href="/admin/guides"
          style={{ fontSize: "14px", color: "var(--color-accent)", textDecoration: "none" }}
        >
          ← 사용 설명서 목록
        </Link>
      </div>

      <header className="mb-6">
        <div className="mb-2">
          <span className="tag tag-accent">{guide.target || "직원 안내"}</span>
        </div>
        <h1 className="text-2xl font-bold m-0" style={{ lineHeight: 1.3, wordBreak: "keep-all" }}>
          {guide.title}
        </h1>
      </header>

      {metaRows.length > 0 && (
        <section
          aria-label="설명서 기본 정보"
          className="card mb-7"
          style={{ padding: "16px 18px", background: "var(--color-surface)" }}
        >
          <dl className="m-0 grid gap-2.5">
            {metaRows.map((row) => (
              <div
                key={row.label}
                style={{
                  display: "grid",
                  gridTemplateColumns: "92px 1fr",
                  gap: "12px",
                  fontSize: "14px",
                  lineHeight: 1.55,
                }}
              >
                <dt style={{ fontWeight: 600, color: "var(--color-neutral-700)" }}>
                  {row.label}
                </dt>
                <dd className="m-0" style={{ wordBreak: "break-word" }}>
                  {row.isLink && isSafeHref(row.value) ? (
                    <a
                      href={row.value}
                      target="_blank"
                      rel="noopener noreferrer"
                      style={{ color: "var(--color-accent)", textDecoration: "underline" }}
                    >
                      {row.value}
                    </a>
                  ) : (
                    row.value
                  )}
                </dd>
              </div>
            ))}
          </dl>
        </section>
      )}

      <MarkdownContent markdown={guide.bodyMarkdown} />

      <div className="mt-10 pt-5" style={{ borderTop: "1px solid var(--color-divider)" }}>
        <Link href="/admin/guides" className="btn btn-secondary">
          ← 사용 설명서 목록으로 돌아가기
        </Link>
      </div>
    </div>
  );
}
