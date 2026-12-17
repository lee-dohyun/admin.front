"use client";

import { Fragment, useEffect, useState } from "react";
import { Button, Table, Tag } from "@posselect/ui";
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
    <div className="flex flex-col gap-2 p-3 rounded border border-gray-200 bg-gray-50">
      <div className="flex items-center justify-between text-xs text-gray-600">
        <label htmlFor={`inquiry-answer-${inquiry.id}`} className="font-medium">
          문의 #{inquiry.id} {submitLabel}
        </label>
        <span>
          {draft.length.toLocaleString()} / {ANSWER_CONTENT_MAX.toLocaleString()}자
        </span>
      </div>
      <textarea
        id={`inquiry-answer-${inquiry.id}`}
        aria-label={`문의 ${inquiry.id} 답변`}
        className="w-full rounded border border-gray-300 bg-white p-2 text-sm"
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

/**
 * 관리자 1:1 고객 문의 조회·답변 화면(gateway#335).
 * 상태(전체/답변 대기/답변 완료)로 필터링하고 각 문의에 인라인으로 답변을 등록하거나 수정한다.
 */
export default function AdminInquiriesPage() {
  const [statusFilter, setStatusFilter] = useState<"ALL" | InquiryStatus>("ALL");
  const [page, setPage] = useState(0);

  const [inquiries, setInquiries] = useState<AdminInquiry[] | null>(null);
  const [totalCount, setTotalCount] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const [drafts, setDrafts] = useState<Record<number, string>>({});
  const [busyId, setBusyId] = useState<number | null>(null);

  const startLoading = () => {
    setLoading(true);
    setError("");
  };

  const changeStatusFilter = (next: "ALL" | InquiryStatus) => {
    startLoading();
    setStatusFilter(next);
    setPage(0);
    setExpandedId(null);
  };

  const goToPage = (next: number) => {
    startLoading();
    setPage(next);
    setExpandedId(null);
  };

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
          setInquiries(list);
          setTotalCount(
            parsedTotal !== null && Number.isFinite(parsedTotal) ? parsedTotal : list.length,
          );
        }
      })
      .catch((e: Error) => {
        if (!stale) {
          setError(e.message);
          setInquiries(null);
        }
      })
      .finally(() => {
        if (!stale) setLoading(false);
      });

    return () => {
      stale = true;
    };
  }, [statusFilter, page]);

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
    setError("");
  };

  const handleSubmitAnswer = async (inquiry: AdminInquiry) => {
    const trimmed = (drafts[inquiry.id] ?? "").trim();
    if (!trimmed) {
      setError("답변 내용을 입력해 주세요.");
      return;
    }
    setBusyId(inquiry.id);
    setError("");
    try {
      const res = await fetch(`/api/admin/inquiries/${inquiry.id}/answer`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ answerContent: trimmed }),
      });
      if (!res.ok) {
        const text = (await res.text()).trim();
        setError(text && !text.startsWith("{") ? text : `답변을 저장하지 못했습니다 (${res.status}).`);
        return;
      }
      const updated = (await res.json()) as AdminInquiry;
      setInquiries((prev) =>
        prev ? prev.map((item) => (item.id === updated.id ? updated : item)) : prev,
      );
      setDrafts((prev) => {
        const next = { ...prev };
        delete next[inquiry.id];
        return next;
      });
      setExpandedId(null);
    } catch {
      setError("답변을 저장하지 못했습니다.");
    } finally {
      setBusyId(null);
    }
  };

  const totalPages =
    totalCount !== null ? Math.max(1, Math.ceil(totalCount / DEFAULT_PAGE_SIZE)) : 1;

  return (
    <main className="max-w-6xl mx-auto p-6">
      <div className="flex items-baseline justify-between mb-4 flex-wrap gap-2">
        <h1 className="text-2xl font-bold">1:1 문의 관리</h1>
        {totalCount !== null && !loading && (
          <span className="text-sm text-gray-600">총 {totalCount.toLocaleString()}건</span>
        )}
      </div>

      <div className="flex items-center justify-between gap-4 mb-4 flex-wrap">
        <div className="flex gap-2 flex-wrap" role="group" aria-label="문의 상태 필터">
          {INQUIRY_STATUS_FILTERS.map((f) => (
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
      </div>

      {error && (
        <p role="alert" className="mb-4" style={{ color: "var(--color-danger)" }}>
          {error}
        </p>
      )}
      {loading && <p>불러오는 중...</p>}
      {!loading && !error && inquiries?.length === 0 && <p>조건에 맞는 1:1 문의가 없습니다.</p>}

      {!loading && inquiries && inquiries.length > 0 && (
        <>
          <div style={{ overflowX: "auto" }}>
            <Table>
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
                        <td>{inq.id}</td>
                        <td style={{ whiteSpace: "nowrap" }}>
                          <Tag variant={statusMeta.variant}>{statusMeta.label}</Tag>
                        </td>
                        <td style={{ whiteSpace: "nowrap" }}>
                          <Tag variant="neutral">{getInquiryCategoryLabel(inq.category)}</Tag>
                        </td>
                        <td style={{ whiteSpace: "nowrap" }}>
                          {inq.orderId !== null ? `#${inq.orderId}` : "-"}
                        </td>
                        <td style={{ maxWidth: 420, whiteSpace: "pre-wrap", wordBreak: "break-word" }}>
                          <div className="font-semibold">{inq.title}</div>
                          <div className="text-sm text-gray-700 mt-1">{inq.content}</div>
                          {inq.answerContent && (
                            <div className="mt-2 p-2 rounded bg-gray-100 text-sm">
                              <div className="text-xs font-medium text-gray-600 mb-1">
                                관리자 답변
                                {inq.answeredAt
                                  ? ` · ${new Date(inq.answeredAt).toLocaleString("ko-KR")}`
                                  : ""}
                              </div>
                              <div>{inq.answerContent}</div>
                            </div>
                          )}
                        </td>
                        <td style={{ whiteSpace: "nowrap" }}>
                          {new Date(inq.createdAt).toLocaleString("ko-KR")}
                        </td>
                        <td style={{ whiteSpace: "nowrap" }}>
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
                          <td colSpan={7}>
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
