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
  Pagination,
  SkeletonBlock,
  Table,
  Tag,
  Textarea,
  Toast,
} from "@posselect/ui";
import {
  ANSWER_CONTENT_MAX,
  QUESTION_PAGE_SIZE,
  QUESTION_STATUS_FILTERS,
  QUESTION_STATUS_LABEL,
  buildAdminQuestionsQuery,
  type AdminQuestion,
  type QuestionStatus,
} from "@/lib/questions";

type FetchState = {
  key: string;
  items: AdminQuestion[];
  totalCount: number;
  error: string;
};

function parseStatus(raw: string | null): "ALL" | QuestionStatus {
  return raw === "OPEN" || raw === "ANSWERED" ? raw : "ALL";
}

function parsePage(raw: string | null): number {
  if (!raw || !/^\d+$/.test(raw)) return 0;
  const n = Number(raw);
  return Number.isSafeInteger(n) && n >= 0 ? n : 0;
}

function buildHref(status: "ALL" | QuestionStatus, page: number): string {
  const sp = new URLSearchParams();
  if (status !== "ALL") sp.set("status", status);
  if (page > 0) sp.set("page", String(page));
  const qs = sp.toString();
  return qs ? `/admin/questions?${qs}` : "/admin/questions";
}

function EmptyQuestionIcon() {
  return (
    <svg width={36} height={36} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} aria-hidden="true">
      <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z" />
    </svg>
  );
}

function QuestionsFallback() {
  return (
    <div>
      <AdminPageHeader
        title="상품 Q&A"
        description="고객이 남긴 상품 문의를 확인하고 답변하거나 부적절한 문의를 삭제합니다."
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

export default function AdminQuestionsPage() {
  return (
    <Suspense fallback={<QuestionsFallback />}>
      <AdminQuestionsContent />
    </Suspense>
  );
}

function AdminQuestionsContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const statusFilter = parseStatus(searchParams.get("status"));
  const page = parsePage(searchParams.get("page"));

  const [reloadKey, setReloadKey] = useState(0);
  const [result, setResult] = useState<FetchState | null>(null);
  const [actionError, setActionError] = useState("");
  const [toastMessage, setToastMessage] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftAnswer, setDraftAnswer] = useState("");
  const [savingId, setSavingId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<AdminQuestion | null>(null);
  const [deleting, setDeleting] = useState(false);

  const requestKey = `${statusFilter}|${page}|${reloadKey}`;
  const loading = result?.key !== requestKey;
  const items = result?.key === requestKey ? result.items : [];
  const totalCount = result?.key === requestKey ? result.totalCount : 0;
  const fetchError = result?.key === requestKey ? result.error : "";

  const navigate = (nextStatus: "ALL" | QuestionStatus, nextPage: number) => {
    setActionError("");
    router.replace(buildHref(nextStatus, nextPage), { scroll: false });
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
    const qs = buildAdminQuestionsQuery({ status: statusFilter, page, size: QUESTION_PAGE_SIZE });
    fetch(`/api/admin/questions?${qs}`, { cache: "no-store" })
      .then(async (res) => {
        if (!res.ok) {
          throw new Error(
            res.status === 403 ? "권한이 없습니다." : "상품 Q&A 목록을 불러오지 못했습니다.",
          );
        }
        const totalHeader = res.headers.get("X-Total-Count");
        const parsedTotal = totalHeader !== null ? Number(totalHeader) : null;
        const list = (await res.json()) as AdminQuestion[];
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

  const startAnswer = (q: AdminQuestion) => {
    setActionError("");
    setEditingId(q.id);
    setDraftAnswer(q.answerContent ?? "");
  };

  const saveAnswer = async (q: AdminQuestion) => {
    const trimmed = draftAnswer.trim();
    if (!trimmed) {
      setActionError("답변 내용을 입력해 주세요.");
      return;
    }
    setSavingId(q.id);
    setActionError("");
    try {
      const res = await fetch(`/api/admin/questions/${encodeURIComponent(q.id)}/answer`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ answerContent: trimmed }),
      });
      if (!res.ok) {
        setActionError(`답변을 저장하지 못했습니다 (${res.status}).`);
        return;
      }
      setEditingId(null);
      setDraftAnswer("");
      setToastMessage("답변을 저장했습니다.");
      reload();
    } catch {
      setActionError("답변을 저장하지 못했습니다.");
    } finally {
      setSavingId(null);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    setActionError("");
    try {
      const res = await fetch(`/api/admin/questions/${encodeURIComponent(deleteTarget.id)}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        setActionError(`문의를 삭제하지 못했습니다 (${res.status}).`);
        return;
      }
      setDeleteTarget(null);
      setToastMessage("문의를 삭제했습니다.");
      reload();
    } catch {
      setActionError("문의를 삭제하지 못했습니다.");
    } finally {
      setDeleting(false);
    }
  };

  const totalPages = Math.max(1, Math.ceil(totalCount / QUESTION_PAGE_SIZE));
  const tabs = QUESTION_STATUS_FILTERS.map((f) => ({
    label: f.label,
    href: buildHref(f.value, 0),
  }));
  const currentTabHref = buildHref(statusFilter, 0);

  return (
    <div>
      <AdminPageHeader
        title="상품 Q&A"
        description="고객이 남긴 상품 문의를 확인하고 답변하거나 부적절한 문의를 삭제합니다."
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

        <div className="admin-toolbar">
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

        {!loading && !fetchError && items.length === 0 && (
          <div className="admin-panel-body">
            <EmptyState
              icon={<EmptyQuestionIcon />}
              title="조건에 맞는 상품 Q&A가 없습니다"
              description="상태 탭을 바꿔 다시 확인해 보세요."
            />
          </div>
        )}

        {!loading && !fetchError && items.length > 0 && (
          <>
            <Table className="admin-table">
              <thead>
                <tr>
                  <th>상태</th>
                  <th>상품</th>
                  <th>문의 내용</th>
                  <th>작성자</th>
                  <th>작성일</th>
                  <th>관리</th>
                </tr>
              </thead>
              <tbody>
                {items.map((q) => {
                  const statusMeta = QUESTION_STATUS_LABEL[q.status] ?? {
                    label: q.status,
                    variant: "neutral" as const,
                  };
                  const isEditing = editingId === q.id;
                  return (
                    <tr key={q.id}>
                      <td>
                        <div className="flex flex-col gap-1 items-start">
                          <Tag variant={statusMeta.variant}>{statusMeta.label}</Tag>
                          {q.secret && <Tag variant="outline">비밀글</Tag>}
                        </div>
                      </td>
                      <td>
                        <div style={{ fontVariantNumeric: "tabular-nums" }}>#{q.productId}</div>
                        {q.productName && <span className="admin-sub">{q.productName}</span>}
                      </td>
                      <td style={{ maxWidth: 420, whiteSpace: "pre-wrap", wordBreak: "break-word" }}>
                        <div style={{ fontWeight: 600 }}>{q.title}</div>
                        <div className="text-sm mt-1">{q.content}</div>
                        {q.answerContent && !isEditing && (
                          <div
                            className="mt-2 p-2 text-sm"
                            style={{
                              background: "var(--color-surface-2)",
                              borderRadius: "var(--radius-sm)",
                            }}
                          >
                            <div className="text-muted mb-1">
                              답변 ({q.answeredByRole === "SELLER" ? "판매자" : "관리자"})
                              {q.answeredAt ? ` · ${new Date(q.answeredAt).toLocaleString("ko-KR")}` : ""}
                            </div>
                            <div>{q.answerContent}</div>
                          </div>
                        )}
                        {isEditing && (
                          <div className="mt-2 flex flex-col gap-2">
                            <Textarea
                              aria-label="답변 내용"
                              rows={3}
                              maxLength={ANSWER_CONTENT_MAX}
                              value={draftAnswer}
                              onChange={(e) => setDraftAnswer(e.target.value)}
                              placeholder="답변 내용을 입력해 주세요."
                              disabled={savingId === q.id}
                            />
                            <div className="flex gap-2">
                              <Button
                                type="button"
                                variant="primary"
                                disabled={savingId === q.id}
                                onClick={() => saveAnswer(q)}
                              >
                                {savingId === q.id ? "저장 중…" : "답변 저장"}
                              </Button>
                              <Button
                                type="button"
                                variant="secondary"
                                disabled={savingId === q.id}
                                onClick={() => {
                                  setEditingId(null);
                                  setDraftAnswer("");
                                }}
                              >
                                취소
                              </Button>
                            </div>
                          </div>
                        )}
                      </td>
                      <td>{q.authorDisplayName || "고객"}</td>
                      <td>{new Date(q.createdAt).toLocaleString("ko-KR")}</td>
                      <td style={{ whiteSpace: "nowrap", textAlign: "right" }}>
                        <Button
                          type="button"
                          variant="ghost"
                          onClick={() => startAnswer(q)}
                        >
                          {q.answerContent ? "답변 수정" : "답변"}
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          style={{ color: "var(--color-danger)" }}
                          onClick={() => {
                            setActionError("");
                            setDeleteTarget(q);
                          }}
                        >
                          삭제
                        </Button>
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
                onPageChange={(nextOneBased) => navigate(statusFilter, nextOneBased - 1)}
              />
            </div>
          </>
        )}
      </AdminPanel>

      {deleteTarget && (
        <Dialog
          title="상품 Q&A 삭제"
          onClose={() => !deleting && setDeleteTarget(null)}
          actions={
            <>
              <Button
                type="button"
                variant="secondary"
                disabled={deleting}
                onClick={() => setDeleteTarget(null)}
              >
                취소
              </Button>
              <Button
                type="button"
                variant="secondary"
                disabled={deleting}
                onClick={confirmDelete}
                style={{ color: "var(--color-danger)", borderColor: "var(--color-danger)" }}
              >
                {deleting ? "삭제 중…" : "삭제"}
              </Button>
            </>
          }
        >
          <p className="m-0">
            <strong>「{deleteTarget.title}」</strong> 문의를 삭제할까요?
          </p>
          <p className="mt-2 mb-0 text-muted text-sm">삭제한 문의는 되돌릴 수 없습니다.</p>
        </Dialog>
      )}

      {toastMessage && <Toast variant="success">{toastMessage}</Toast>}
    </div>
  );
}
