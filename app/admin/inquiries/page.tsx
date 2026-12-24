"use client";

import { Fragment, Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  AdminPageHeader,
  AdminPanel,
  AdminViewTabs,
  Button,
  EmptyState,
  Pagination,
  SkeletonBlock,
  Table,
  Tag,
  Textarea,
  Toast,
} from "@posselect/ui";
import {
  ANSWER_CONTENT_MAX,
  DEFAULT_PAGE_SIZE,
  INQUIRY_STATUS_FILTERS,
  INQUIRY_STATUS_LABEL,
  buildAdminInquiriesQuery,
  getInquiryCategoryLabel,
  type AdminInquiry,
  type InquiryStatus,
} from "@/lib/inquiries";

type FetchState = {
  key: string;
  items: AdminInquiry[];
  totalCount: number;
  error: string;
};

function parseStatus(raw: string | null): "ALL" | InquiryStatus {
  return raw === "OPEN" || raw === "ANSWERED" ? raw : "ALL";
}

function parsePage(raw: string | null): number {
  if (!raw || !/^\d+$/.test(raw)) return 0;
  const n = Number(raw);
  return Number.isSafeInteger(n) && n >= 0 ? n : 0;
}

function buildHref(status: "ALL" | InquiryStatus, page: number): string {
  const sp = new URLSearchParams();
  if (status !== "ALL") sp.set("status", status);
  if (page > 0) sp.set("page", String(page));
  const qs = sp.toString();
  return qs ? `/admin/inquiries?${qs}` : "/admin/inquiries";
}

function EmptyChatIcon() {
  return (
    <svg width={36} height={36} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} aria-hidden="true">
      <path d="M21 4H3v13h5v4l5-4h8z" />
    </svg>
  );
}

/**
 * 문의별 인라인 답변 편집 패널.
 * 미답변 문의에는 "답변 등록", 이미 답변된 문의에는 "답변 수정"으로 동작한다.
 */
function InquiryAnswerEditor({
  inquiry,
  draft,
  busy,
  onDraftChange,
  onSubmit,
  onCancel,
}: {
  inquiry: AdminInquiry;
  draft: string;
  busy: boolean;
  onDraftChange: (value: string) => void;
  onSubmit: () => void;
  onCancel: () => void;
}) {
  const isAnswered = inquiry.status === "ANSWERED";
  const submitLabel = isAnswered ? "답변 수정" : "답변 등록";
  const trimmedLength = draft.trim().length;

  return (
    <div
      className="flex flex-col gap-2 p-3"
      style={{ border: "1px solid var(--color-divider)", background: "var(--color-bg)" }}
    >
      <div className="flex items-center justify-between text-xs text-muted">
        <label htmlFor={`inquiry-answer-${inquiry.id}`} className="font-medium">
          문의 #{inquiry.id} {submitLabel}
        </label>
        <span>
          {draft.length.toLocaleString("ko-KR")} / {ANSWER_CONTENT_MAX.toLocaleString("ko-KR")}자
        </span>
      </div>
      <Textarea
        id={`inquiry-answer-${inquiry.id}`}
        aria-label={`문의 ${inquiry.id} 답변`}
        rows={4}
        maxLength={ANSWER_CONTENT_MAX}
        placeholder="고객에게 전달할 답변 내용을 입력해 주세요."
        value={draft}
        onChange={(e) => onDraftChange(e.target.value)}
        disabled={busy}
      />
      <div className="flex items-center justify-end gap-2">
        <Button type="button" variant="secondary" disabled={busy} onClick={onCancel}>
          취소
        </Button>
        <Button
          type="button"
          variant="primary"
          disabled={busy || trimmedLength === 0}
          onClick={onSubmit}
        >
          {busy ? "저장 중..." : submitLabel}
        </Button>
      </div>
    </div>
  );
}

function InquiriesFallback() {
  return (
    <div>
      <AdminPageHeader
        title="1:1 문의 관리"
        description="고객이 남긴 문의를 상태별로 확인하고 인라인으로 답변을 등록하거나 수정합니다."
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
 * 관리자 1:1 고객 문의 조회·답변 화면(gateway#335).
 * 상태(전체/답변 대기/답변 완료)로 필터링하고 각 문의에 인라인으로 답변을 등록하거나 수정한다.
 */
export default function AdminInquiriesPage() {
  return (
    <Suspense fallback={<InquiriesFallback />}>
      <AdminInquiriesContent />
    </Suspense>
  );
}

function AdminInquiriesContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const statusFilter = parseStatus(searchParams.get("status"));
  const page = parsePage(searchParams.get("page"));

  const [reloadKey, setReloadKey] = useState(0);
  const [result, setResult] = useState<FetchState | null>(null);
  const [actionError, setActionError] = useState("");
  const [toastMessage, setToastMessage] = useState("");
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const [drafts, setDrafts] = useState<Record<number, string>>({});
  const [busyId, setBusyId] = useState<number | null>(null);

  const requestKey = `${statusFilter}|${page}|${reloadKey}`;
  const loading = result?.key !== requestKey;
  const inquiries = result?.key === requestKey ? result.items : [];
  const totalCount = result?.key === requestKey ? result.totalCount : 0;
  const fetchError = result?.key === requestKey ? result.error : "";

  const navigate = (nextStatus: "ALL" | InquiryStatus, nextPage: number) => {
    setActionError("");
    setExpandedId(null);
    router.replace(buildHref(nextStatus, nextPage), { scroll: false });
  };

  useEffect(() => {
    if (!toastMessage) return;
    const timer = window.setTimeout(() => setToastMessage(""), 4000);
    return () => window.clearTimeout(timer);
  }, [toastMessage]);

  useEffect(() => {
    let stale = false;
    const qs = buildAdminInquiriesQuery({
      status: statusFilter,
      page,
      size: DEFAULT_PAGE_SIZE,
    });
    fetch(`/api/admin/inquiries?${qs}`, { cache: "no-store" })
      .then(async (res) => {
        if (!res.ok) {
          throw new Error(
            res.status === 403 ? "권한이 없습니다." : "1:1 문의 목록을 불러오지 못했습니다.",
          );
        }
        const totalHeader = res.headers.get("X-Total-Count");
        const parsedTotal = totalHeader !== null ? Number(totalHeader) : null;
        const list = (await res.json()) as AdminInquiry[];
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
  }, [statusFilter, page, reloadKey, requestKey]);

  const toggleEditor = (inquiry: AdminInquiry) => {
    if (expandedId === inquiry.id) {
      setExpandedId(null);
      return;
    }
    setDrafts((prev) => ({
      ...prev,
      [inquiry.id]: prev[inquiry.id] ?? inquiry.answerContent ?? "",
    }));
    setExpandedId(inquiry.id);
    setActionError("");
  };

  const handleSubmitAnswer = async (inquiry: AdminInquiry) => {
    const trimmed = (drafts[inquiry.id] ?? "").trim();
    if (!trimmed) {
      setActionError("답변 내용을 입력해 주세요.");
      return;
    }
    setBusyId(inquiry.id);
    setActionError("");
    try {
      const res = await fetch(`/api/admin/inquiries/${inquiry.id}/answer`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ answerContent: trimmed }),
      });
      if (!res.ok) {
        const text = (await res.text()).trim();
        setActionError(text && !text.startsWith("{") ? text : `답변을 저장하지 못했습니다 (${res.status}).`);
        return;
      }
      const updated = (await res.json()) as AdminInquiry;
      setResult((prev) =>
        prev && prev.key === requestKey
          ? { ...prev, items: prev.items.map((item) => (item.id === updated.id ? updated : item)) }
          : prev,
      );
      setDrafts((prev) => {
        const next = { ...prev };
        delete next[inquiry.id];
        return next;
      });
      setExpandedId(null);
      setToastMessage(inquiry.status === "ANSWERED" ? "답변을 수정했습니다." : "답변을 등록했습니다.");
    } catch {
      setActionError("답변을 저장하지 못했습니다.");
    } finally {
      setBusyId(null);
    }
  };

  const totalPages = Math.max(1, Math.ceil(totalCount / DEFAULT_PAGE_SIZE));
  const tabs = INQUIRY_STATUS_FILTERS.map((f) => ({
    label: f.label,
    href: buildHref(f.value, 0),
  }));
  const currentTabHref = buildHref(statusFilter, 0);

  return (
    <div>
      <AdminPageHeader
        title="1:1 문의 관리"
        description="고객이 남긴 문의를 상태별로 확인하고 인라인으로 답변을 등록하거나 수정합니다."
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
          label="문의 상태별 보기"
          linkComponent={Link}
        />

        {!loading && !fetchError && (
          <div className="admin-toolbar">
            <span className="text-sm text-muted" style={{ marginLeft: "auto", whiteSpace: "nowrap" }}>
              총 {totalCount.toLocaleString("ko-KR")}건
            </span>
          </div>
        )}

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
              <Button type="button" variant="secondary" onClick={() => setReloadKey((k) => k + 1)}>
                다시 시도
              </Button>
            </div>
          </div>
        )}

        {!loading && !fetchError && inquiries.length === 0 && (
          <div className="admin-panel-body">
            <EmptyState
              icon={<EmptyChatIcon />}
              title="조건에 맞는 1:1 문의가 없습니다"
              description="다른 상태 탭을 선택해 문의 내역을 확인해 보세요."
            />
          </div>
        )}

        {!loading && !fetchError && inquiries.length > 0 && (
          <>
            <Table className="admin-table">
              <thead>
                <tr>
                  <th>문의 #</th>
                  <th>상태</th>
                  <th>유형</th>
                  <th>주문 #</th>
                  <th>제목 / 내용</th>
                  <th>작성일</th>
                  <th>관리</th>
                </tr>
              </thead>
              <tbody>
                {inquiries.map((inq) => {
                  const statusMeta = INQUIRY_STATUS_LABEL[inq.status] ?? {
                    label: inq.status,
                    variant: "neutral" as const,
                  };
                  const isExpanded = expandedId === inq.id;
                  const closedLabel = inq.status === "ANSWERED" ? "답변 수정" : "답변 작성";
                  const toggleLabel = isExpanded ? "닫기" : closedLabel;

                  return (
                    <Fragment key={inq.id}>
                      <tr>
                        <td style={{ fontVariantNumeric: "tabular-nums" }}>{inq.id}</td>
                        <td>
                          <Tag variant={statusMeta.variant}>{statusMeta.label}</Tag>
                        </td>
                        <td>
                          <Tag variant="neutral">{getInquiryCategoryLabel(inq.category)}</Tag>
                        </td>
                        <td style={{ fontVariantNumeric: "tabular-nums" }}>
                          {inq.orderId !== null ? `#${inq.orderId}` : "-"}
                        </td>
                        <td style={{ maxWidth: 420, whiteSpace: "pre-wrap", wordBreak: "break-word" }}>
                          <div className="font-semibold">{inq.title}</div>
                          <div className="text-sm text-muted mt-1">{inq.content}</div>
                          {inq.answerContent && (
                            <div
                              className="mt-2 p-2 text-sm"
                              style={{ background: "var(--color-bg)", border: "1px solid var(--color-divider)" }}
                            >
                              <div className="text-xs font-medium text-muted mb-1">
                                관리자 답변
                                {inq.answeredAt
                                  ? ` · ${new Date(inq.answeredAt).toLocaleString("ko-KR")}`
                                  : ""}
                              </div>
                              <div>{inq.answerContent}</div>
                            </div>
                          )}
                        </td>
                        <td>{new Date(inq.createdAt).toLocaleString("ko-KR")}</td>
                        <td>
                          <Button
                            type="button"
                            variant="secondary"
                            aria-expanded={isExpanded}
                            onClick={() => toggleEditor(inq)}
                          >
                            {toggleLabel}
                          </Button>
                        </td>
                      </tr>
                      {isExpanded && (
                        <tr>
                          <td colSpan={7} style={{ whiteSpace: "normal" }}>
                            <InquiryAnswerEditor
                              inquiry={inq}
                              draft={drafts[inq.id] ?? ""}
                              busy={busyId === inq.id}
                              onDraftChange={(val) =>
                                setDrafts((prev) => ({ ...prev, [inq.id]: val }))
                              }
                              onSubmit={() => handleSubmitAnswer(inq)}
                              onCancel={() => setExpandedId(null)}
                            />
                          </td>
                        </tr>
                      )}
                    </Fragment>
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
                onPageChange={(nextOneBased) => navigate(statusFilter, nextOneBased - 1)}
              />
            </div>
          </>
        )}
      </AdminPanel>

      {toastMessage && <Toast variant="success">{toastMessage}</Toast>}
    </div>
  );
}
