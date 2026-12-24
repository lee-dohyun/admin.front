"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import type { StaffGuide } from "@/lib/guides";

function getVerificationBadge(lastVerified: string): { label: string; className: string } {
  const dateMatch = /\d{4}-\d{2}-\d{2}/.exec(lastVerified);
  if (lastVerified.startsWith("(미확인)") || lastVerified.startsWith("**(미확인)")) {
    return { label: "화면 확인 예정", className: "tag tag-warning" };
  }
  if (dateMatch) {
    return { label: `최종 확인 ${dateMatch[0]}`, className: "tag tag-success" };
  }
  return { label: "직원 문서", className: "tag tag-neutral" };
}

export default function GuideList({ guides }: Readonly<{ guides: StaffGuide[] }>) {
  const [query, setQuery] = useState("");

  const filtered = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    if (normalized.length === 0) return guides;
    return guides.filter((guide) => {
      const haystack =
        `${guide.title}\n${guide.summary}\n${guide.target}\n${guide.permission}\n${guide.bodyMarkdown}`.toLowerCase();
      return haystack.includes(normalized);
    });
  }, [guides, query]);

  return (
    <div>
      <div className="mb-6">
        <label htmlFor="admin-guide-search" className="block text-xs text-muted mb-1">
          설명서 검색 ({filtered.length} / {guides.length}건)
        </label>
        <input
          id="admin-guide-search"
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="업무명, 역할, 화면 주소, 내용으로 검색해 보세요 (예: 환불, 검수, SYSTEM_ADMIN)"
          className="input"
        />
      </div>

      {filtered.length === 0 ? (
        <div className="card p-6 text-center text-sm text-muted">
          조건에 맞는 사용 설명서가 없습니다.
        </div>
      ) : (
        <ul className="list-none p-0 m-0 grid gap-3">
          {filtered.map((guide) => {
            const badge = getVerificationBadge(guide.lastVerified);
            return (
              <li key={guide.slug}>
                <Link
                  href={`/admin/guides/${guide.slug}`}
                  className="card"
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    gap: "8px",
                    padding: "16px 18px",
                    textDecoration: "none",
                    color: "var(--color-text)",
                    background: "var(--color-bg)",
                  }}
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="tag tag-accent">{guide.target || "직원"}</span>
                    <span className={badge.className}>{badge.label}</span>
                  </div>
                  <h2 className="text-lg font-semibold m-0" style={{ wordBreak: "keep-all" }}>
                    {guide.title}
                  </h2>
                  {guide.summary && (
                    <p
                      className="text-sm text-muted m-0"
                      style={{ lineHeight: 1.55, wordBreak: "keep-all" }}
                    >
                      {guide.summary}
                    </p>
                  )}
                  {guide.permission && (
                    <div className="text-xs text-muted">필요 권한: {guide.permission}</div>
                  )}
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
