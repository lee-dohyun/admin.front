"use client";

import { useEffect, useRef, useState } from "react";
import {
  AdminPageHeader,
  AdminPanel,
  Button,
  Dialog,
  EmptyState,
  Field,
  Input,
  SkeletonBlock,
  Table,
  Tag,
  Textarea,
  Toast,
} from "@posselect/ui";
import {
  emptyForm,
  HEADING_MAX,
  POST_CONFIG,
  toBody,
  toForm,
  validateForm,
  type Post,
  type PostForm,
  type PostKind,
} from "@/lib/posts";

type FetchState = {
  key: string;
  items: Post[];
  error: string;
};

function failure(status: number, fallback: string): string {
  if (status === 403) return "권한이 없습니다.";
  if (status === 400) return "입력한 내용을 확인해 주세요.";
  if (status === 404) return "이미 삭제된 글입니다. 화면을 새로 고쳐 주세요.";
  return fallback;
}

// setState 를 부르지 않는 순수 조회 — 결과 반영은 호출부에서 한다(gateway#286).
async function fetchPosts(kind: PostKind): Promise<Post[] | string> {
  try {
    const res = await fetch(`/api/admin/${kind}`, { cache: "no-store" });
    return res.ok ? ((await res.json()) as Post[]) : failure(res.status, "목록을 불러오지 못했습니다.");
  } catch {
    return "목록을 불러오지 못했습니다.";
  }
}

function EmptyPostIcon() {
  return (
    <svg width={36} height={36} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} aria-hidden="true">
      <path d="M5 3h14v18H5zM9 8h6M9 12h6M9 16h4" />
    </svg>
  );
}

/** 공지사항·FAQ 작성·수정·게시·삭제(gateway#417). 저장하면 쇼핑몰의 다음 요청부터 보인다. */
export default function PostManager({ kind }: { kind: PostKind }) {
  const config = POST_CONFIG[kind];
  const [reloadKey, setReloadKey] = useState(0);
  const [result, setResult] = useState<FetchState | null>(null);
  const [actionError, setActionError] = useState("");
  const [toastMessage, setToastMessage] = useState("");
  const [busy, setBusy] = useState(false);
  // 수정 중인 글. "" 이면 새 글, null 이면 폼이 닫혀 있다.
  const [editing, setEditing] = useState<string | null>(null);
  const [form, setForm] = useState<PostForm | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Post | null>(null);
  // 응답을 못 받고 같은 내용을 다시 저장하면 같은 키를 써서 글이 두 개 생기지 않게 한다.
  const lastAttempt = useRef<{ content: string; requestId: string } | null>(null);

  const requestKey = `${kind}|${reloadKey}`;
  const loading = result?.key !== requestKey;
  const posts = result?.key === requestKey ? result.items : [];
  const fetchError = result?.key === requestKey ? result.error : "";

  const apply = (key: string, res: Post[] | string) => {
    if (typeof res === "string") {
      setResult({ key, items: [], error: res });
    } else {
      setResult({ key, items: res, error: "" });
    }
  };

  useEffect(() => {
    if (!toastMessage) return;
    const timer = window.setTimeout(() => setToastMessage(""), 4000);
    return () => window.clearTimeout(timer);
  }, [toastMessage]);

  useEffect(() => {
    let stale = false;
    fetchPosts(kind).then((res) => {
      if (!stale) apply(requestKey, res);
    });
    return () => {
      stale = true;
    };
  }, [kind, requestKey]);

  const reload = () => {
    setActionError("");
    setReloadKey((k) => k + 1);
  };

  const open = (post: Post | null) => {
    setActionError("");
    lastAttempt.current = null;
    setForm(post ? toForm(kind, post) : emptyForm(kind, posts, new Date()));
    setEditing(post?.publicId ?? "");
  };
  const close = () => {
    setEditing(null);
    setForm(null);
  };

  /** 성공하면 목록을 다시 읽는다. 실패하면 폼과 입력을 그대로 둔다. */
  const send = async (url: string, init: RequestInit, done: string, fallback: string): Promise<boolean> => {
    setBusy(true);
    setActionError("");
    try {
      const res = await fetch(url, { headers: { "Content-Type": "application/json" }, ...init });
      if (!res.ok) {
        setActionError(failure(res.status, fallback));
        return false;
      }
      close();
      setToastMessage(done);
      apply(requestKey, await fetchPosts(kind));
      return true;
    } catch {
      setActionError(fallback);
      return false;
    } finally {
      setBusy(false);
    }
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form || busy) return;
    const problem = validateForm(kind, form);
    if (problem) return setActionError(problem);
    const body = toBody(kind, form);
    const done = form.published ? "저장했습니다. 쇼핑몰에 바로 보입니다." : "저장했습니다. 비공개라 쇼핑몰에는 보이지 않습니다.";
    const fallback = "저장하지 못했습니다. 잠시 뒤 다시 시도해 주세요.";
    if (editing) {
      await send(`/api/admin/${kind}/${editing}`, { method: "PUT", body: JSON.stringify(body) }, done, fallback);
      return;
    }
    const content = JSON.stringify(body);
    if (lastAttempt.current?.content !== content) {
      lastAttempt.current = { content, requestId: crypto.randomUUID() };
    }
    const { requestId } = lastAttempt.current;
    await send(`/api/admin/${kind}`, { method: "POST", body: JSON.stringify({ requestId, ...body }) }, done, fallback);
  };

  const confirmRemove = async () => {
    if (!deleteTarget || busy) return;
    const removed = await send(
      `/api/admin/${kind}/${deleteTarget.publicId}`,
      { method: "DELETE" },
      "삭제했습니다.",
      "삭제하지 못했습니다. 잠시 뒤 다시 시도해 주세요.",
    );
    if (removed) setDeleteTarget(null);
  };

  const set = (patch: Partial<PostForm>) => setForm((f) => f && { ...f, ...patch });
  const deleteHeading = deleteTarget ? toForm(kind, deleteTarget).heading : "";

  return (
    <div className="admin-stack">
      <AdminPageHeader
        title={config.pageTitle}
        description="저장하면 쇼핑몰의 다음 요청부터 바로 반영됩니다."
        actions={
          <>
            <a href={config.publicUrl} target="_blank" rel="noopener" className="btn btn-secondary">
              쇼핑몰에서 보기(새 창)
            </a>
            {!loading && !fetchError && !form && (
              <Button type="button" onClick={() => open(null)}>
                {`새 ${config.name}`}
              </Button>
            )}
          </>
        }
      />

      {actionError && (
        <p role="alert" className="m-0 text-sm" style={{ color: "var(--color-danger)" }}>
          {actionError}
        </p>
      )}

      {form && (
        <AdminPanel title={editing ? `${config.name} 수정` : `새 ${config.name}`}>
          <form onSubmit={save} className="admin-stack" style={{ maxWidth: 640 }}>
            <Field label="분류">
              <select
                className="input"
                aria-label="분류"
                value={form.category}
                onChange={(e) => set({ category: e.target.value })}
              >
                {Object.entries(config.categories).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </Field>
            <Field label={config.headingLabel}>
              <Input value={form.heading} maxLength={HEADING_MAX} onChange={(e) => set({ heading: e.target.value })} />
            </Field>
            <Field label={config.textLabel}>
              <Textarea
                value={form.text}
                rows={12}
                maxLength={config.textMax}
                onChange={(e) => set({ text: e.target.value })}
              />
            </Field>
            <Field label={config.orderLabel}>
              <Input
                type={kind === "notices" ? "date" : "text"}
                inputMode={kind === "notices" ? undefined : "numeric"}
                value={form.order}
                onChange={(e) => set({ order: e.target.value })}
              />
            </Field>
            <label className="inline-flex items-center gap-2 text-sm cursor-pointer">
              <input type="checkbox" checked={form.published} onChange={(e) => set({ published: e.target.checked })} />
              <span>쇼핑몰에 게시</span>
            </label>
            <div className="admin-actions">
              <Button type="submit" disabled={busy}>
                {busy ? "저장 중…" : "저장"}
              </Button>
              <Button type="button" variant="secondary" disabled={busy} onClick={close}>
                취소
              </Button>
            </div>
          </form>
        </AdminPanel>
      )}

      <AdminPanel flush>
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

        {!loading && !fetchError && posts.length === 0 && (
          <div className="admin-panel-body">
            <EmptyState
              icon={<EmptyPostIcon />}
              title="등록된 글이 없습니다"
              action={
                <Button type="button" onClick={() => open(null)}>
                  {`새 ${config.name}`}
                </Button>
              }
            />
          </div>
        )}

        {!loading && !fetchError && posts.length > 0 && (
          <>
            <Table className="admin-table">
              <thead>
                <tr>
                  <th>{config.orderLabel}</th>
                  <th>분류</th>
                  <th>{config.headingLabel}</th>
                  <th>상태</th>
                  <th>작업</th>
                </tr>
              </thead>
              <tbody>
                {posts.map((post) => {
                  const row = toForm(kind, post);
                  return (
                    <tr key={post.publicId}>
                      <td style={{ fontVariantNumeric: "tabular-nums" }}>{row.order}</td>
                      <td>{config.categories[post.category] ?? post.category}</td>
                      <td style={{ minWidth: 200, whiteSpace: "normal", wordBreak: "break-word" }}>{row.heading}</td>
                      <td>
                        <Tag variant={post.published ? "success" : "neutral"}>
                          {post.published ? "게시" : "비공개"}
                        </Tag>
                      </td>
                      <td>
                        <div style={{ display: "inline-flex", gap: 8 }}>
                          <Button
                            type="button"
                            variant="secondary"
                            aria-label={`${row.heading} 수정`}
                            disabled={busy}
                            onClick={() => open(post)}
                          >
                            수정
                          </Button>
                          <Button
                            type="button"
                            variant="secondary"
                            aria-label={`${row.heading} 삭제`}
                            disabled={busy}
                            style={{ color: "var(--color-danger)" }}
                            onClick={() => {
                              setActionError("");
                              setDeleteTarget(post);
                            }}
                          >
                            삭제
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </Table>
            <div className="admin-list-foot">
              <span className="text-sm" style={{ fontVariantNumeric: "tabular-nums" }}>
                총 {posts.length.toLocaleString("ko-KR")}건
              </span>
            </div>
          </>
        )}
      </AdminPanel>

      {deleteTarget && (
        <Dialog
          title={`${config.name} 삭제 확인`}
          onClose={() => !busy && setDeleteTarget(null)}
          actions={
            <>
              <Button type="button" variant="secondary" disabled={busy} onClick={() => setDeleteTarget(null)}>
                취소
              </Button>
              <Button
                type="button"
                variant="secondary"
                disabled={busy}
                onClick={confirmRemove}
                style={{ color: "var(--color-danger)", borderColor: "var(--color-danger)" }}
              >
                {busy ? "삭제 중…" : "삭제"}
              </Button>
            </>
          }
        >
          <p className="m-0">
            <strong>&quot;{deleteHeading}&quot;</strong> 글을 삭제할까요?
          </p>
          <p className="mt-2 mb-0 text-sm text-muted">
            되돌릴 수 없습니다. 잠시 내리려면 비공개로 바꾸세요.
          </p>
        </Dialog>
      )}

      {toastMessage && <Toast variant="success">{toastMessage}</Toast>}
    </div>
  );
}
