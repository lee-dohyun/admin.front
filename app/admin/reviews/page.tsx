"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  AdminPageHeader,
  AdminPanel,
  AdminViewTabs,
  Button,
  Dialog,
  EmptyState,
  Input,
  Pagination,
  SkeletonBlock,
  Table,
  Tag,
  Textarea,
  Toast,
} from "@posselect/ui";
import {
  DEFAULT_PAGE_SIZE,
  HIDDEN_REASON_MAX,
  REPLY_CONTENT_MAX,
  REVIEW_STATUS_FILTERS,
  REVIEW_STATUS_LABEL,
  buildAdminReviewsQuery,
  formatRatingStars,
  type AdminReview,
  type ReviewStatus,
} from "@/lib/reviews";

type FetchState = {
  key: string;
  items: AdminReview[];
  totalCount: number;
  error: string;
};

function parseStatus(raw: string | null): "ALL" | ReviewStatus {
  return raw === "VISIBLE" || raw === "HIDDEN" ? raw : "ALL";
}

function parsePage(raw: string | null): number {
  if (!raw || !/^\d+$/.test(raw)) return 0;
  const n = Number(raw);
  return Number.isSafeInteger(n) && n >= 0 ? n : 0;
}

function buildHref(status: "ALL" | ReviewStatus, reportedOnly: boolean, page: number): string {
  const sp = new URLSearchParams();
  if (status !== "ALL") sp.set("status", status);
  if (reportedOnly) sp.set("reportedOnly", "true");
  if (page > 0) sp.set("page", String(page));
  const qs = sp.toString();
  return qs ? `/admin/reviews?${qs}` : "/admin/reviews";
}

function EmptyStarIcon() {
  return (
    <svg width={36} height={36} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} aria-hidden="true">
      <path d="M12 3l2.8 5.7 6.2.9-4.5 4.4 1.1 6.2L12 17.3l-5.6 2.9 1.1-6.2L3 9.6l6.2-.9z" />
    </svg>
  );
}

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

function ReviewsFallback() {
  return (
    <div>
      <AdminPageHeader
        title="리뷰 관리"
        description="상태와 신고 여부로 리뷰를 확인하고 숨김 처리하거나 다시 노출합니다."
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

/**
 * 관리자 상품 리뷰 모더레이션 화면(gateway#333).
 * 상태(전체/노출/숨김)와 신고 여부로 필터링하고, 부적절한 리뷰를 숨기거나 다시 노출한다.
 */
export default function AdminReviewsPage() {
  return (
    <Suspense fallback={<ReviewsFallback />}>
      <AdminReviewsContent />
    </Suspense>
  );
}

function AdminReviewsContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const statusFilter = parseStatus(searchParams.get("status"));
  const reportedOnly = searchParams.get("reportedOnly") === "true";
  const page = parsePage(searchParams.get("page"));

  const [reloadKey, setReloadKey] = useState(0);
  const [result, setResult] = useState<FetchState | null>(null);
  const [actionError, setActionError] = useState("");
  const [toastMessage, setToastMessage] = useState("");
  const [busyId, setBusyId] = useState<number | null>(null);
  const [reasons, setReasons] = useState<Record<number, string>>({});
  const [replyEditingId, setReplyEditingId] = useState<number | null>(null);
  const [replyDraft, setReplyDraft] = useState("");
  const [replyDeleteTarget, setReplyDeleteTarget] = useState<AdminReview | null>(null);

  const requestKey = `${statusFilter}|${reportedOnly}|${page}|${reloadKey}`;
  const loading = result?.key !== requestKey;
  const reviews = result?.key === requestKey ? result.items : [];
  const totalCount = result?.key === requestKey ? result.totalCount : 0;
  const fetchError = result?.key === requestKey ? result.error : "";

  const navigate = (nextStatus: "ALL" | ReviewStatus, nextReported: boolean, nextPage: number) => {
    setActionError("");
    router.replace(buildHref(nextStatus, nextReported, nextPage), { scroll: false });
  };

  const reload = () => {
    setActionError("");
    setReloadKey((k) => k + 1);
  };

  useEffect(() => {
    if (!toastMessage) return;
    const timer = window.setTimeout(() => setToastMessage(""), 4000);
    return () => window.clearTimeout(timer);
  }, [toastMessage]);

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
          setResult({
            key: requestKey,
            items: list,
            totalCount:
              parsedTotal !== null && Number.isFinite(parsedTotal) ? parsedTotal : list.length,
            error: "",
          });
        }
      })
      .catch((e: Error) => {
        if (!stale) {
          setResult({ key: requestKey, items: [], totalCount: 0, error: e.message });
        }
      });

    return () => {
      stale = true;
    };
  }, [statusFilter, reportedOnly, page, reloadKey, requestKey]);

  const handleChangeVisibility = async (
    review: AdminReview,
    nextStatus: ReviewStatus,
    rawReason?: string,
  ) => {
    setBusyId(review.id);
    setActionError("");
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
        setActionError(text && !text.startsWith("{") ? text : `처리하지 못했습니다 (${res.status}).`);
        return;
      }
      setReasons((prev) => {
        const next = { ...prev };
        delete next[review.id];
        return next;
      });
      setToastMessage(nextStatus === "HIDDEN" ? "리뷰를 숨김 처리했습니다." : "리뷰 숨김을 해제했습니다.");
      reload();
    } catch {
      setActionError("리뷰 상태를 변경하지 못했습니다.");
    } finally {
      setBusyId(null);
    }
  };

  const handleSaveReply = async (review: AdminReview) => {
    const trimmed = replyDraft.trim();
    if (!trimmed) {
      setActionError("답글 내용을 입력해 주세요.");
      return;
    }
    setBusyId(review.id);
    setActionError("");
    try {
      const res = await fetch(`/api/admin/reviews/${review.id}/reply`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content: trimmed }),
      });
      if (!res.ok) {
        setActionError(`답글을 저장하지 못했습니다 (${res.status}).`);
        return;
      }
      setReplyEditingId(null);
      setReplyDraft("");
      setToastMessage("공식 답글을 저장했습니다.");
      reload();
    } catch {
      setActionError("답글을 저장하지 못했습니다.");
    } finally {
      setBusyId(null);
    }
  };

  const confirmDeleteReply = async () => {
    if (!replyDeleteTarget) return;
    setBusyId(replyDeleteTarget.id);
    setActionError("");
    try {
      const res = await fetch(`/api/admin/reviews/${replyDeleteTarget.id}/reply`, {
        method: "DELETE",
      });
      if (!res.ok) {
        setActionError(`답글을 삭제하지 못했습니다 (${res.status}).`);
        return;
      }
      setReplyDeleteTarget(null);
      setToastMessage("공식 답글을 삭제했습니다.");
      reload();
    } catch {
      setActionError("답글을 삭제하지 못했습니다.");
    } finally {
      setBusyId(null);
    }
  };

  const totalPages = Math.max(1, Math.ceil(totalCount / DEFAULT_PAGE_SIZE));
  const tabs = REVIEW_STATUS_FILTERS.map((f) => ({
    label: f.label,
    href: buildHref(f.value, reportedOnly, 0),
  }));
  const currentTabHref = buildHref(statusFilter, reportedOnly, 0);

  return (
    <div>
      <AdminPageHeader
        title="리뷰 관리"
        description="상태와 신고 여부로 리뷰를 확인하고 숨김 처리하거나 다시 노출합니다."
      />

      {actionError && (
        <p role="alert" className="mb-3 text-sm" style={{ color: "var(--color-danger)" }}>
          {actionError}
        </p>
      )}

      <AdminPanel flush>
        <AdminViewTabs
          tabs={tabs}
          currentHref={currentTabHref}
          label="리뷰 상태별 보기"
          linkComponent={Link}
        />

        <div className="admin-toolbar">
          <label className="inline-flex items-center gap-2 text-sm cursor-pointer select-none">
            <input
              type="checkbox"
              checked={reportedOnly}
              onChange={(e) => navigate(statusFilter, e.target.checked, 0)}
            />
            <span>신고된 리뷰만 보기</span>
          </label>
          {!loading && !fetchError && (
            <span className="text-sm text-muted" style={{ marginLeft: "auto", whiteSpace: "nowrap" }}>
              총 {totalCount.toLocaleString("ko-KR")}건
            </span>
          )}
        </div>

        {loading && (
          <div className="admin-panel-body" role="status" aria-label="불러오는 중">
            <div className="admin-stack">
              <SkeletonBlock className="skeleton-line" />
              <SkeletonBlock className="skeleton-line" />
              <SkeletonBlock className="skeleton-line" />
            </div>
          </div>
        )}

        {!loading && fetchError && (
          <div className="admin-panel-body" role="alert">
            <div className="admin-stack" style={{ alignItems: "flex-start" }}>
              <p className="m-0" style={{ color: "var(--color-danger)" }}>
                {fetchError}
              </p>
              <Button type="button" variant="secondary" onClick={reload}>
                다시 시도
              </Button>
            </div>
          </div>
        )}

        {!loading && !fetchError && reviews.length === 0 && (
          <div className="admin-panel-body">
            <EmptyState
              icon={<EmptyStarIcon />}
              title="조건에 맞는 리뷰가 없습니다"
              description="상태 탭이나 신고 여부 필터를 바꿔 다시 확인해 보세요."
            />
          </div>
        )}

        {!loading && !fetchError && reviews.length > 0 && (
          <>
            <Table className="admin-table">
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
                      <td style={{ fontVariantNumeric: "tabular-nums" }}>{r.id}</td>
                      <td style={{ fontVariantNumeric: "tabular-nums" }}>#{r.productId}</td>
                      <td>
                        <span aria-label={`평점 ${r.rating}점`}>
                          {formatRatingStars(r.rating)}
                        </span>{" "}
                        <span>({r.rating})</span>
                      </td>
                      <td style={{ maxWidth: 360, whiteSpace: "pre-wrap", wordBreak: "break-word" }}>
                        <div>{r.content}</div>
                        <div className="admin-sub flex items-center gap-2 flex-wrap">
                          {r.authorDisplayName && <span>{r.authorDisplayName}</span>}
                          {(r.helpfulCount ?? 0) > 0 && (
                            <span>도움이 돼요 {(r.helpfulCount ?? 0).toLocaleString("ko-KR")}</span>
                          )}
                        </div>
                        {r.replyContent && replyEditingId !== r.id && (
                          <div
                            className="mt-2 p-2 text-sm"
                            style={{
                              background: "var(--color-surface-2)",
                              borderRadius: "var(--radius-sm)",
                            }}
                          >
                            <div className="text-muted mb-1 flex items-center justify-between gap-2">
                              <span>
                                공식 답글 ({r.replyAuthorType === "SELLER" ? "판매자" : "관리자"})
                              </span>
                              <span className="flex gap-1">
                                <button
                                  type="button"
                                  className="btn btn-ghost"
                                  onClick={() => {
                                    setActionError("");
                                    setReplyEditingId(r.id);
                                    setReplyDraft(r.replyContent ?? "");
                                  }}
                                >
                                  답글 수정
                                </button>
                                <button
                                  type="button"
                                  className="btn btn-ghost"
                                  style={{ color: "var(--color-danger)" }}
                                  onClick={() => setReplyDeleteTarget(r)}
                                >
                                  답글 삭제
                                </button>
                              </span>
                            </div>
                            <div>{r.replyContent}</div>
                          </div>
                        )}
                        {replyEditingId === r.id && (
                          <div className="mt-2 flex flex-col gap-2">
                            <Textarea
                              aria-label={`리뷰 ${r.id} 공식 답글`}
                              rows={3}
                              maxLength={REPLY_CONTENT_MAX}
                              value={replyDraft}
                              onChange={(e) => setReplyDraft(e.target.value)}
                              placeholder="공식 답글 내용을 입력해 주세요."
                              disabled={busyId === r.id}
                            />
                            <div className="flex gap-2">
                              <Button
                                type="button"
                                variant="primary"
                                disabled={busyId === r.id}
                                onClick={() => handleSaveReply(r)}
                              >
                                {busyId === r.id ? "저장 중…" : "답글 저장"}
                              </Button>
                              <Button
                                type="button"
                                variant="secondary"
                                disabled={busyId === r.id}
                                onClick={() => {
                                  setReplyEditingId(null);
                                  setReplyDraft("");
                                }}
                              >
                                취소
                              </Button>
                            </div>
                          </div>
                        )}
                        {!r.replyContent && replyEditingId !== r.id && (
                          <div className="mt-1">
                            <button
                              type="button"
                              className="btn btn-ghost"
                              onClick={() => {
                                setActionError("");
                                setReplyEditingId(r.id);
                                setReplyDraft("");
                              }}
                            >
                              답글 작성
                            </button>
                          </div>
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
                      <td style={{ maxWidth: 180, whiteSpace: "normal", wordBreak: "break-word" }}>
                        {r.hiddenReason || "-"}
                      </td>
                      <td>{new Date(r.createdAt).toLocaleString("ko-KR")}</td>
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

            <div className="admin-list-foot">
              <span className="text-sm" style={{ fontVariantNumeric: "tabular-nums" }}>
                {page + 1} / {totalPages}
              </span>
              <Pagination
                page={page + 1}
                totalPages={totalPages}
                onPageChange={(nextOneBased) => navigate(statusFilter, reportedOnly, nextOneBased - 1)}
              />
            </div>
          </>
        )}
      </AdminPanel>

      {replyDeleteTarget && (
        <Dialog
          title="공식 답글 삭제"
          onClose={() => busyId === null && setReplyDeleteTarget(null)}
          actions={
            <>
              <Button
                type="button"
                variant="secondary"
                disabled={busyId !== null}
                onClick={() => setReplyDeleteTarget(null)}
              >
                취소
              </Button>
              <Button
                type="button"
                variant="secondary"
                disabled={busyId !== null}
                onClick={confirmDeleteReply}
                style={{ color: "var(--color-danger)", borderColor: "var(--color-danger)" }}
              >
                {busyId !== null ? "삭제 중…" : "삭제"}
              </Button>
            </>
          }
        >
          <p className="m-0">리뷰 #{replyDeleteTarget.id}의 공식 답글을 삭제할까요?</p>
          <p className="mt-2 mb-0 text-muted text-sm">삭제한 답글은 되돌릴 수 없습니다.</p>
        </Dialog>
      )}

      {toastMessage && <Toast variant="success">{toastMessage}</Toast>}
    </div>
  );
}
