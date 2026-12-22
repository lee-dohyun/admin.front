"use client";

import { useEffect, useRef, useState } from "react";
import { Button, Field, Input, Table, Tag, Textarea } from "@posselect/ui";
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

const SELECT_CLASS = "w-full rounded border border-gray-300 bg-white p-2 text-sm";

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

/** 공지사항·FAQ 작성·수정·게시·삭제(gateway#417). 저장하면 쇼핑몰의 다음 요청부터 보인다. */
export default function PostManager({ kind }: { kind: PostKind }) {
  const config = POST_CONFIG[kind];
  const [posts, setPosts] = useState<Post[] | null>(null);
  const [message, setMessage] = useState<{ error: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  // 수정 중인 글. "" 이면 새 글, null 이면 폼이 닫혀 있다.
  const [editing, setEditing] = useState<string | null>(null);
  const [form, setForm] = useState<PostForm | null>(null);
  // 응답을 못 받고 같은 내용을 다시 저장하면 같은 키를 써서 글이 두 개 생기지 않게 한다.
  const lastAttempt = useRef<{ content: string; requestId: string } | null>(null);

  const apply = (result: Post[] | string) => {
    if (typeof result === "string") setMessage({ error: true, text: result });
    else setPosts(result);
  };

  useEffect(() => {
    let stale = false;
    fetchPosts(kind).then((result) => {
      if (!stale) apply(result);
    });
    return () => {
      stale = true;
    };
  }, [kind]);

  const open = (post: Post | null) => {
    setMessage(null);
    lastAttempt.current = null;
    setForm(post ? toForm(kind, post) : emptyForm(kind, posts ?? [], new Date()));
    setEditing(post?.publicId ?? "");
  };
  const close = () => {
    setEditing(null);
    setForm(null);
  };

  /** 성공하면 목록을 다시 읽는다. 실패하면 폼과 입력을 그대로 둔다. */
  const send = async (url: string, init: RequestInit, done: string, fallback: string) => {
    setBusy(true);
    setMessage(null);
    try {
      const res = await fetch(url, { headers: { "Content-Type": "application/json" }, ...init });
      if (!res.ok) return setMessage({ error: true, text: failure(res.status, fallback) });
      close();
      setMessage({ error: false, text: done });
      apply(await fetchPosts(kind));
    } catch {
      setMessage({ error: true, text: fallback });
    } finally {
      setBusy(false);
    }
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form || busy) return;
    const problem = validateForm(kind, form);
    if (problem) return setMessage({ error: true, text: problem });
    const body = toBody(kind, form);
    const done = form.published ? "저장했습니다. 쇼핑몰에 바로 보입니다." : "저장했습니다. 비공개라 쇼핑몰에는 보이지 않습니다.";
    const fallback = "저장하지 못했습니다. 잠시 뒤 다시 시도해 주세요.";
    if (editing) {
      return send(`/api/admin/${kind}/${editing}`, { method: "PUT", body: JSON.stringify(body) }, done, fallback);
    }
    const content = JSON.stringify(body);
    if (lastAttempt.current?.content !== content) {
      lastAttempt.current = { content, requestId: crypto.randomUUID() };
    }
    const { requestId } = lastAttempt.current;
    return send(`/api/admin/${kind}`, { method: "POST", body: JSON.stringify({ requestId, ...body }) }, done, fallback);
  };

  const remove = async (post: Post) => {
    const heading = toForm(kind, post).heading;
    if (!confirm(`"${heading}" 글을 삭제할까요? 되돌릴 수 없습니다. 잠시 내리려면 비공개로 바꾸세요.`)) return;
    await send(`/api/admin/${kind}/${post.publicId}`, { method: "DELETE" }, "삭제했습니다.", "삭제하지 못했습니다. 잠시 뒤 다시 시도해 주세요.");
  };

  const set = (patch: Partial<PostForm>) => setForm((f) => f && { ...f, ...patch });

  return (
    <main className="max-w-5xl mx-auto p-8">
      <div className="flex items-baseline justify-between mb-4 flex-wrap gap-2">
        <h1 className="text-2xl font-bold">{config.pageTitle}</h1>
        <a href={config.publicUrl} target="_blank" rel="noopener" className="text-sm underline">
          쇼핑몰에서 보기(새 창)
        </a>
      </div>

      {message && (
        <p
          role={message.error ? "alert" : "status"}
          className="mb-4"
          style={{ color: message.error ? "var(--color-danger)" : "var(--color-success)" }}
        >
          {message.text}
        </p>
      )}
      {!posts && !message && <p>불러오는 중…</p>}

      {form && (
        <form onSubmit={save} className="mb-8 flex flex-col gap-3" style={{ maxWidth: 640 }}>
          <h2 className="text-lg font-bold">{editing ? `${config.name} 수정` : `새 ${config.name}`}</h2>
          <label className="text-sm">
            분류
            <select className={SELECT_CLASS} value={form.category} onChange={(e) => set({ category: e.target.value })}>
              {Object.entries(config.categories).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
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
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={form.published} onChange={(e) => set({ published: e.target.checked })} />
            쇼핑몰에 게시
          </label>
          <div className="flex gap-2">
            <Button type="submit" disabled={busy}>
              {busy ? "저장 중…" : "저장"}
            </Button>
            <Button type="button" variant="secondary" disabled={busy} onClick={close}>
              취소
            </Button>
          </div>
        </form>
      )}

      {posts && !form && (
        <div className="mb-4">
          <Button type="button" onClick={() => open(null)}>
            {`새 ${config.name}`}
          </Button>
        </div>
      )}
      {posts?.length === 0 && <p>등록된 글이 없습니다.</p>}
      {posts && posts.length > 0 && (
        <div style={{ overflowX: "auto" }}>
          <Table>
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
                    <td style={{ whiteSpace: "nowrap" }}>{row.order}</td>
                    <td style={{ whiteSpace: "nowrap" }}>{config.categories[post.category] ?? post.category}</td>
                    <td style={{ minWidth: 200, wordBreak: "break-word" }}>{row.heading}</td>
                    <td style={{ whiteSpace: "nowrap" }}>
                      <Tag variant={post.published ? "success" : "neutral"}>{post.published ? "게시" : "비공개"}</Tag>
                    </td>
                    <td>
                      <div className="flex gap-2" style={{ whiteSpace: "nowrap" }}>
                        <Button type="button" variant="secondary" aria-label={`${row.heading} 수정`} disabled={busy} onClick={() => open(post)}>
                          수정
                        </Button>
                        <Button type="button" variant="secondary" aria-label={`${row.heading} 삭제`} disabled={busy} onClick={() => remove(post)}>
                          삭제
                        </Button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </Table>
        </div>
      )}
    </main>
  );
}
