"use client";

import { useEffect, useState } from "react";
import { Button, Input, Table, Tag } from "@posselect/ui";
import {
  DEFAULT_PAGE_SIZE,
  HIDDEN_REASON_MAX,
  REVIEW_STATUS_FILTERS,
  REVIEW_STATUS_LABEL,
  buildAdminReviewsQuery,
  formatRatingStars,
  type AdminReview,
  type ReviewStatus,
} from "@/lib/reviews";

/**
 * 리뷰 행별 숨김/숨김 해제 조작 셀.
 * 노출 중인 리뷰는 선택 숨김 사유와 함께 숨김 처리하고, 숨김 리뷰는 즉시 노출로 복원한다.
 */
function ReviewActionCell({
  review,
  reason,
  busy,
  onReasonChange,
  onChangeVisibility,
}: {
  review: AdminReview;
  reason: string;
  busy: boolean;
  onReasonChange: (value: string) => void;
  onChangeVisibility: (status: ReviewStatus, reason?: string) => void;
}) {
  if (review.status === "HIDDEN") {
    return (
      <Button
        type="button"
        variant="secondary"
        disabled={busy}
        onClick={() => onChangeVisibility("VISIBLE")}
      >
        숨김 해제
      </Button>
    );
  }

  return (
    <div className="flex flex-col gap-1.5 min-w-[180px]">
      <Input
        aria-label={`리뷰 ${review.id} 숨김 사유`}
        placeholder="숨김 사유 (선택)"
        maxLength={HIDDEN_REASON_MAX}
        value={reason}
        onChange={(e) => onReasonChange(e.target.value)}
        disabled={busy}
      />
      <Button
        type="button"
        variant="secondary"
        style={{ color: "var(--color-danger)" }}
        disabled={busy}
        onClick={() => onChangeVisibility("HIDDEN", reason)}
      >
        숨김
      </Button>
    </div>
  );
}

/**
 * 관리자 상품 리뷰 모더레이션 화면(gateway#333).
 * 상태(전체/노출/숨김)와 신고 여부로 필터링하고, 부적절한 리뷰를 숨기거나 다시 노출한다.
 */
export default function AdminReviewsPage() {
  const [statusFilter, setStatusFilter] = useState<"ALL" | ReviewStatus>("ALL");
  const [reportedOnly, setReportedOnly] = useState(false);
  const [page, setPage] = useState(0);
  const [reloadKey, setReloadKey] = useState(0);

  const [reviews, setReviews] = useState<AdminReview[] | null>(null);
  const [totalCount, setTotalCount] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busyId, setBusyId] = useState<number | null>(null);
  const [reasons, setReasons] = useState<Record<number, string>>({});

  const startLoading = () => {
    setLoading(true);
    setError("");
  };

  const changeStatusFilter = (next: "ALL" | ReviewStatus) => {
    startLoading();
    setStatusFilter(next);
    setPage(0);
  };

  const toggleReportedOnly = () => {
    startLoading();
    setReportedOnly((prev) => !prev);
    setPage(0);
  };

  const goToPage = (next: number) => {
    startLoading();
    setPage(next);
  };

  const reload = () => {
    startLoading();
    setReloadKey((k) => k + 1);
  };

  useEffect(() => {
    let stale = false;
    const qs = buildAdminReviewsQuery({
      status: statusFilter,
      reportedOnly,
      page,
      size: DEFAULT_PAGE_SIZE,
    });
    fetch(`/api/admin/reviews?${qs}`, { cache: "no-store" })
      .then(async (res) => {
        if (!res.ok) {
          throw new Error(
            res.status === 403 ? "권한이 없습니다." : "리뷰 목록을 불러오지 못했습니다.",
          );
        }
        const totalHeader = res.headers.get("X-Total-Count");
        const parsedTotal = totalHeader !== null ? Number(totalHeader) : null;
        const list = (await res.json()) as AdminReview[];
        if (!stale) {
          setReviews(list);
          setTotalCount(
            parsedTotal !== null && Number.isFinite(parsedTotal) ? parsedTotal : list.length,
          );
        }
      })
      .catch((e: Error) => {
        if (!stale) {
          setError(e.message);
          setReviews(null);
        }
      })
      .finally(() => {
        if (!stale) setLoading(false);
      });

    return () => {
      stale = true;
    };
  }, [statusFilter, reportedOnly, page, reloadKey]);

  const handleChangeVisibility = async (
    review: AdminReview,
    nextStatus: ReviewStatus,
    rawReason?: string,
  ) => {
    setBusyId(review.id);
    setError("");
    try {
      const trimmedReason = rawReason?.trim() ?? "";
      const payload =
        nextStatus === "HIDDEN" && trimmedReason
          ? { status: nextStatus, reason: trimmedReason }
          : { status: nextStatus };

      const res = await fetch(`/api/admin/reviews/${review.id}/visibility`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        const text = (await res.text()).trim();
        setError(text && !text.startsWith("{") ? text : `처리하지 못했습니다 (${res.status}).`);
        return;
      }
      setReasons((prev) => {
        const next = { ...prev };
        delete next[review.id];
        return next;
      });
      reload();
    } catch {
      setError("리뷰 상태를 변경하지 못했습니다.");
    } finally {
      setBusyId(null);
    }
  };

  const totalPages =
    totalCount !== null ? Math.max(1, Math.ceil(totalCount / DEFAULT_PAGE_SIZE)) : 1;

  return (
    <main className="max-w-6xl mx-auto p-6">
      <div className="flex items-baseline justify-between mb-4 flex-wrap gap-2">
        <h1 className="text-2xl font-bold">리뷰 관리</h1>
        {totalCount !== null && !loading && (
          <span className="text-sm text-gray-600">총 {totalCount.toLocaleString()}건</span>
        )}
      </div>

      <div className="flex items-center justify-between gap-4 mb-4 flex-wrap">
        <div className="flex gap-2 flex-wrap" role="group" aria-label="리뷰 상태 필터">
          {REVIEW_STATUS_FILTERS.map((f) => (
            <Button
              key={f.value}
              type="button"
              variant={statusFilter === f.value ? "primary" : "secondary"}
              aria-pressed={statusFilter === f.value}
              onClick={() => changeStatusFilter(f.value)}
            >
              {f.label}
            </Button>
          ))}
        </div>

        <label className="inline-flex items-center gap-2 text-sm cursor-pointer select-none">
          <input
            type="checkbox"
            checked={reportedOnly}
            onChange={toggleReportedOnly}
          />
          <span>신고된 리뷰만 보기</span>
        </label>
      </div>

      {error && (
        <p role="alert" className="mb-4" style={{ color: "var(--color-danger)" }}>
          {error}
        </p>
      )}
      {loading && <p>불러오는 중...</p>}
      {!loading && !error && reviews?.length === 0 && <p>조건에 맞는 리뷰가 없습니다.</p>}

      {!loading && reviews && reviews.length > 0 && (
        <>
          <div style={{ overflowX: "auto" }}>
            <Table>
              <thead>
                <tr>
                  <th>리뷰 #</th>
                  <th>상품 #</th>
                  <th>평점</th>
                  <th>내용</th>
                  <th>신고</th>
                  <th>상태</th>
                  <th>숨김 사유</th>
                  <th>작성일</th>
                  <th>관리</th>
                </tr>
              </thead>
              <tbody>
                {reviews.map((r) => {
                  const statusMeta = REVIEW_STATUS_LABEL[r.status] ?? {
                    label: r.status,
                    variant: "neutral" as const,
                  };
                  return (
                    <tr key={r.id}>
                      <td>{r.id}</td>
                      <td>#{r.productId}</td>
                      <td style={{ whiteSpace: "nowrap" }}>
                        <span aria-label={`평점 ${r.rating}점`}>
                          {formatRatingStars(r.rating)}
                        </span>{" "}
                        <span>({r.rating})</span>
                      </td>
                      <td style={{ maxWidth: 320, whiteSpace: "pre-wrap", wordBreak: "break-word" }}>
                        <div>{r.content}</div>
                        {r.authorDisplayName && (
                          <div className="text-xs text-gray-500 mt-1">{r.authorDisplayName}</div>
                        )}
                      </td>
                      <td>
                        <Tag variant={r.reportCount > 0 ? "danger" : "neutral"}>
                          {r.reportCount}건
                        </Tag>
                      </td>
                      <td>
                        <Tag variant={statusMeta.variant}>{statusMeta.label}</Tag>
                      </td>
                      <td style={{ maxWidth: 180, wordBreak: "break-word" }}>
                        {r.hiddenReason || "-"}
                      </td>
                      <td style={{ whiteSpace: "nowrap" }}>
                        {new Date(r.createdAt).toLocaleString("ko-KR")}
                      </td>
                      <td>
                        <ReviewActionCell
                          review={r}
                          reason={reasons[r.id] ?? ""}
                          busy={busyId === r.id}
                          onReasonChange={(val) =>
                            setReasons((prev) => ({ ...prev, [r.id]: val }))
                          }
                          onChangeVisibility={(nextStatus, reason) =>
                            handleChangeVisibility(r, nextStatus, reason)
                          }
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </Table>
          </div>

          <div className="flex items-center justify-center gap-3 mt-4">
            <Button
              type="button"
              variant="secondary"
              disabled={page <= 0}
              onClick={() => goToPage(page - 1)}
            >
              이전
            </Button>
            <span className="text-sm">
              {page + 1} / {totalPages}
            </span>
            <Button
              type="button"
              variant="secondary"
              disabled={page + 1 >= totalPages}
              onClick={() => goToPage(page + 1)}
            >
              다음
            </Button>
          </div>
        </>
      )}
    </main>
  );
}
