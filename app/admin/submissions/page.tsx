"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  AdminPageHeader,
  AdminPanel,
  AdminViewTabs,
  Button,
  EmptyState,
  SkeletonBlock,
  Table,
  Tag,
} from "@posselect/ui";
import { STATUS_LABEL } from "@/lib/submissions";

type SubmissionSummary = {
  id: number;
  productId: number;
  productName: string;
  status: string;
  updatedAt: string;
};

type FetchState = {
  key: string;
  items: SubmissionSummary[];
  error: string;
};

// 기본은 "심사 대기" — 사람이 판단해야 하는 것만 먼저 보인다.
const FILTERS: { value: string; label: string }[] = [
  { value: "IN_REVIEW", label: "심사 대기" },
  { value: "NEEDS_FIX", label: "보완 요청" },
  { value: "LIVE", label: "승인" },
  { value: "ALL", label: "전체" },
];

const FILTER_VALUES = new Set(FILTERS.map((f) => f.value));

function parseFilter(raw: string | null): string {
  return raw && FILTER_VALUES.has(raw) ? raw : "IN_REVIEW";
}

function buildHref(status: string): string {
  return status === "IN_REVIEW" ? "/admin/submissions" : `/admin/submissions?status=${status}`;
}

function EmptyClipboardIcon() {
  return (
    <svg width={36} height={36} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} aria-hidden="true">
      <path d="M9 3h6v4H9zM15 5h4v16H5V5h4M9 14l2 2 4-4" />
    </svg>
  );
}

function SubmissionsFallback() {
  return (
    <div>
      <AdminPageHeader
        title="상품 검수"
        description="파트너가 제출한 상품을 상태별로 확인하고 승인하거나 보완을 요청합니다."
      />
      <AdminPanel>
        <div className="admin-stack" role="status" aria-label="불러오는 중">
          <SkeletonBlock className="skeleton-line" style={{ width: "40%" }} />
          <SkeletonBlock className="skeleton-line" />
          <SkeletonBlock className="skeleton-line" />
        </div>
      </AdminPanel>
    </div>
  );
}

export default function SubmissionQueuePage() {
  return (
    <Suspense fallback={<SubmissionsFallback />}>
      <SubmissionQueueContent />
    </Suspense>
  );
}

function SubmissionQueueContent() {
  const searchParams = useSearchParams();
  const filter = parseFilter(searchParams.get("status"));
  const [reloadKey, setReloadKey] = useState(0);
  const [result, setResult] = useState<FetchState | null>(null);

  const requestKey = `${filter}|${reloadKey}`;
  const loading = result?.key !== requestKey;
  const items = result?.key === requestKey ? result.items : [];
  const error = result?.key === requestKey ? result.error : "";

  useEffect(() => {
    let stale = false;
    fetch(`/api/admin/submissions?status=${filter}`, { cache: "no-store" })
      .then(async (res) => {
        if (!res.ok) throw new Error(String(res.status));
        const list = (await res.json()) as SubmissionSummary[];
        if (!stale) setResult({ key: requestKey, items: list, error: "" });
      })
      .catch(() => {
        if (!stale) setResult({ key: requestKey, items: [], error: "검수 목록을 불러오지 못했습니다." });
      });
    return () => {
      stale = true;
    };
  }, [filter, reloadKey, requestKey]);

  const tabs = FILTERS.map((f) => ({ label: f.label, href: buildHref(f.value) }));
  const currentTabHref = buildHref(filter);

  return (
    <div>
      <AdminPageHeader
        title="상품 검수"
        description="파트너가 제출한 상품을 상태별로 확인하고 승인하거나 보완을 요청합니다."
      />

      <AdminPanel flush>
        <AdminViewTabs
          tabs={tabs}
          currentHref={currentTabHref}
          label="검수 상태별 보기"
          linkComponent={Link}
        />

        {loading && (
          <div className="admin-panel-body" role="status" aria-label="불러오는 중">
            <div className="admin-stack">
              <SkeletonBlock className="skeleton-line" />
              <SkeletonBlock className="skeleton-line" />
              <SkeletonBlock className="skeleton-line" />
            </div>
          </div>
        )}

        {!loading && error && (
          <div className="admin-panel-body" role="alert">
            <div className="admin-stack" style={{ alignItems: "flex-start" }}>
              <p className="m-0" style={{ color: "var(--color-danger)" }}>
                {error}
              </p>
              <Button type="button" variant="secondary" onClick={() => setReloadKey((k) => k + 1)}>
                다시 시도
              </Button>
            </div>
          </div>
        )}

        {!loading && !error && items.length === 0 && (
          <div className="admin-panel-body">
            <EmptyState
              icon={<EmptyClipboardIcon />}
              title="해당 상태의 제출이 없습니다"
              description="다른 상태 탭을 선택해 전체 검수 내역을 확인해 보세요."
            />
          </div>
        )}

        {!loading && !error && items.length > 0 && (
          <>
            <Table className="admin-table">
              <thead>
                <tr>
                  <th>제출 #</th>
                  <th>상품</th>
                  <th>상태</th>
                  <th>최근 변경</th>
                </tr>
              </thead>
              <tbody>
                {items.map((s) => (
                  <tr key={s.id}>
                    <td style={{ fontVariantNumeric: "tabular-nums" }}>{s.id}</td>
                    <td className="admin-truncate">
                      <Link href={`/admin/submissions/${s.id}`}>{s.productName}</Link>
                    </td>
                    <td>
                      <Tag variant={STATUS_LABEL[s.status]?.variant ?? "neutral"}>
                        {STATUS_LABEL[s.status]?.label ?? s.status}
                      </Tag>
                    </td>
                    <td>{new Date(s.updatedAt).toLocaleString("ko-KR")}</td>
                  </tr>
                ))}
              </tbody>
            </Table>
            <div className="admin-list-foot">
              <span className="text-sm" style={{ fontVariantNumeric: "tabular-nums" }}>
                총 {items.length.toLocaleString("ko-KR")}건
              </span>
            </div>
          </>
        )}
      </AdminPanel>
    </div>
  );
}
