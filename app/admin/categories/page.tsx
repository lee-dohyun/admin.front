"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  AdminColumns,
  AdminPageHeader,
  AdminPanel,
  Button,
  Dialog,
  Field,
  Input,
  SkeletonBlock,
  Toast,
} from "@posselect/ui";

type Category = { id: number; name: string; parentId: number | null; sortOrder: number };

/** 불러오는 동안 자리를 잡아 둘 줄 수. 목록 아래 「새 카테고리 추가」가 첫 화면 밖에서 시작하게 한다. */
const LOADING_ROWS = 20;

const moveButtonId = (id: number, direction: -1 | 1) => `category-${id}-${direction === -1 ? "up" : "down"}`;

/**
 * 카테고리 관리 화면 (product.api#61 / admin.front#40).
 *
 * 목록 순서는 백엔드가 (sortOrder, id) 로 정렬해 준 배열 순서를 그대로 쓴다 — 화면에서 다시
 * 정렬하지 않는다. 프론트가 자체 기준으로 재정렬하면 관리자가 여기서 맞춰 놓은 순서와
 * 실제 노출(헤더 카테고리 메뉴, 메인 페이지 섹션) 순서가 갈라진다.
 */
export default function CategoriesPage() {
  const [categories, setCategories] = useState<Category[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [name, setName] = useState("");
  const [parentId, setParentId] = useState<number | "">("");
  const [createNameError, setCreateNameError] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  // 인라인 수정 중인 항목. null 이면 아무것도 수정 중이 아니다.
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editName, setEditName] = useState("");
  const [editNameError, setEditNameError] = useState("");
  const [editParentId, setEditParentId] = useState<number | "">("");

  const [deleteTarget, setDeleteTarget] = useState<Category | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showToast = useCallback((text: string) => {
    setToast(text);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(null), 3000);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  // 순서를 바꾸면 줄이 옮겨지면서 버튼이 초점을 잃을 수 있다. 다시 그린 뒤 돌려줄 버튼의 id 를 담아 둔다.
  const focusAfterMoveRef = useRef<string | null>(null);

  const load = useCallback(async (): Promise<Category[]> => {
    let next: Category[] = [];
    try {
      const res = await fetch("/api/admin/categories", { cache: "no-store" });
      if (res.ok) next = await res.json();
    } catch {
      // 아래에서 빈 목록으로 처리한다.
    }
    setCategories(next);
    return next;
  }, []);

  useEffect(() => {
    const id = focusAfterMoveRef.current;
    if (!id) return;
    focusAfterMoveRef.current = null;
    document.getElementById(id)?.focus();
  }, [categories]);

  useEffect(() => {
    let stale = false;
    fetch("/api/admin/categories", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : []))
      .then((data) => {
        if (!stale) setCategories(Array.isArray(data) ? data : []);
      })
      .catch(() => {
        if (!stale) setCategories([]);
      })
      .finally(() => {
        if (!stale) setLoaded(true);
      });
    return () => {
      stale = true;
    };
  }, []);

  const topLevel = categories.filter((c) => c.parentId == null);
  const childrenOf = (id: number) => categories.filter((c) => c.parentId === id);

  /**
   * 백엔드가 거부 사유를 평문 본문에 담아 준다(409/400). 그대로 보여준다 —
   * "실패했습니다" 로 뭉뚱그리면 관리자가 다음에 뭘 해야 할지 알 수 없다.
   */
  const readError = async (res: Response, fallback: string) => {
    const text = await res.text();
    return text.trim() || fallback;
  };

  const createCategory = async () => {
    if (!name.trim()) {
      setCreateNameError("카테고리 이름을 입력하세요.");
      return;
    }
    setCreateNameError("");
    setSaving(true);
    setError("");
    try {
      const res = await fetch("/api/admin/categories", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, parentId: parentId === "" ? null : parentId }),
      });
      if (res.ok) {
        const createdName = name.trim();
        setName("");
        setParentId("");
        showToast(`「${createdName}」 카테고리를 추가했습니다.`);
        load();
      } else {
        setError(await readError(res, "카테고리 생성에 실패했습니다."));
      }
    } finally {
      setSaving(false);
    }
  };

  /** PUT 은 전체 교체다 — 바꾸지 않는 필드도 현재값을 그대로 실어 보낸다. */
  const putCategory = async (
    target: Category,
    changes: Partial<Pick<Category, "name" | "parentId" | "sortOrder">>,
  ): Promise<boolean> => {
    const res = await fetch(`/api/admin/categories/${target.id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: changes.name ?? target.name,
        parentId: changes.parentId !== undefined ? changes.parentId : target.parentId,
        sortOrder: changes.sortOrder ?? target.sortOrder,
      }),
    });
    if (!res.ok) {
      setError(await readError(res, "수정에 실패했습니다."));
      return false;
    }
    return true;
  };

  const startEdit = (category: Category) => {
    setError("");
    setEditNameError("");
    setEditingId(category.id);
    setEditName(category.name);
    setEditParentId(category.parentId ?? "");
  };

  const saveEdit = async (category: Category) => {
    if (!editName.trim()) {
      setEditNameError("카테고리 이름을 입력하세요.");
      return;
    }
    setEditNameError("");
    setSaving(true);
    setError("");
    try {
      const ok = await putCategory(category, {
        name: editName,
        parentId: editParentId === "" ? null : editParentId,
      });
      if (ok) {
        setEditingId(null);
        showToast("카테고리를 수정했습니다.");
        load();
      }
    } finally {
      setSaving(false);
    }
  };

  /**
   * 위/아래 이동 = 같은 부모를 가진 이웃과 sortOrder 를 맞바꾼다.
   *
   * 드래그앤드롭 대신 버튼인 이유: 2뎁스에 형제가 몇 개뿐이라 버튼으로 충분하고,
   * 드래그는 터치/키보드 접근성을 따로 만들어야 한다.
   *
   * sortOrder 에는 유니크 제약이 없으므로 임시값을 거칠 필요 없이 바로 교환해도 된다.
   * 두 번의 PUT 중 뒤엣것이 실패하면 순서가 어긋난 채로 남는데, 그 경우 사유를 띄우고
   * 목록을 다시 읽어 실제 상태를 보여준다.
   */
  const move = async (category: Category, direction: -1 | 1) => {
    const siblings = category.parentId == null ? topLevel : childrenOf(category.parentId);
    const index = siblings.findIndex((c) => c.id === category.id);
    const neighbor = siblings[index + direction];
    if (saving || !neighbor) return;

    setSaving(true);
    setError("");
    try {
      const ok = await putCategory(category, { sortOrder: neighbor.sortOrder });
      if (ok) {
        const okNeighbor = await putCategory(neighbor, { sortOrder: category.sortOrder });
        // 다시 읽은 목록을 기준으로 위치를 알린다. 다음 이동도 이 목록의 sortOrder 를 쓰므로 끝날 때까지 기다린다.
        focusAfterMoveRef.current = moveButtonId(category.id, direction);
        const next = await load();
        const nextSiblings = next.filter((c) => c.parentId === category.parentId);
        const position = nextSiblings.findIndex((c) => c.id === category.id) + 1;
        if (okNeighbor && position > 0) {
          showToast(`「${category.name}」 순서를 ${nextSiblings.length}개 중 ${position}번째로 바꿨습니다.`);
        }
      } else {
        await load();
      }
    } finally {
      setSaving(false);
    }
  };

  const confirmRemove = async () => {
    if (!deleteTarget) return;
    const target = deleteTarget;
    setSaving(true);
    setError("");
    try {
      const res = await fetch(`/api/admin/categories/${target.id}`, { method: "DELETE" });
      if (!res.ok) {
        // 하위 카테고리나 상품이 달려 있으면 백엔드가 409 와 함께 개수를 알려준다.
        setError(await readError(res, "삭제에 실패했습니다."));
      } else {
        showToast(`「${target.name}」 카테고리를 삭제했습니다.`);
      }
      setDeleteTarget(null);
      load();
    } finally {
      setSaving(false);
    }
  };

  /**
   * `disabled` 대신 `aria-disabled` 를 쓴다. `disabled` 로 바뀌는 순간 키보드 초점이 사라져,
   * 순서를 한 칸 옮길 때마다 목록 처음부터 다시 찾아와야 하기 때문이다. 실제 차단은 `move` 가 한다.
   */
  const renderMoveButton = (category: Category, direction: -1 | 1, atEdge: boolean) => (
    <Button
      type="button"
      variant="ghost"
      id={moveButtonId(category.id, direction)}
      className="min-w-9 min-h-9"
      style={atEdge ? { opacity: 0.45, cursor: "not-allowed" } : undefined}
      onClick={() => move(category, direction)}
      aria-disabled={saving || atEdge}
      aria-label={`${category.name} ${direction === -1 ? "위로" : "아래로"}`}
    >
      {direction === -1 ? "↑" : "↓"}
    </Button>
  );

  const renderRow = (category: Category, siblings: Category[], depth: number) => {
    const index = siblings.findIndex((c) => c.id === category.id);
    const isEditing = editingId === category.id;

    if (isEditing) {
      return (
        <div
          className="flex flex-col gap-2 py-3 px-5"
          style={{ paddingLeft: 20 + depth * 24 }}
        >
          <Field label="카테고리 이름" error={editNameError}>
            <Input
              value={editName}
              onChange={(e) => {
                setEditName(e.target.value);
                if (editNameError) setEditNameError("");
              }}
            />
          </Field>
          <Field label="상위 카테고리">
            <select
              className="input"
              value={editParentId}
              onChange={(e) => setEditParentId(e.target.value === "" ? "" : Number(e.target.value))}
            >
              <option value="">없음 (최상위)</option>
              {topLevel
                // 자기 자신을 상위로 고르는 선택지는 아예 없앤다. 백엔드도 400 으로 막지만,
                // 고를 수 없게 하는 편이 낫다.
                .filter((top) => top.id !== category.id)
                .map((top) => (
                  <option key={top.id} value={top.id}>
                    {top.name}
                  </option>
                ))}
            </select>
          </Field>
          <div className="flex gap-2">
            <Button type="button" variant="primary" onClick={() => saveEdit(category)} disabled={saving}>
              저장
            </Button>
            <Button type="button" variant="ghost" onClick={() => setEditingId(null)} disabled={saving}>
              취소
            </Button>
          </div>
        </div>
      );
    }

    return (
      <div
        className="flex items-center justify-between gap-2 py-2.5 px-5"
        style={{ paddingLeft: 20 + depth * 24 }}
      >
        <span className={`min-w-0 break-words ${depth > 0 ? "text-muted" : "font-medium"}`}>
          {depth > 0 && "└ "}
          {category.name}
        </span>
        <div className="flex flex-none items-center">
          {renderMoveButton(category, -1, index === 0)}
          <span className="text-sm text-muted text-center min-w-9" style={{ fontVariantNumeric: "tabular-nums" }}>
            <span aria-hidden="true">
              {index + 1}/{siblings.length}
            </span>
            <span className="admin-sr">
              {siblings.length}개 중 {index + 1}번째
            </span>
          </span>
          {renderMoveButton(category, 1, index === siblings.length - 1)}
          <Button
            type="button"
            variant="ghost"
            className="min-w-9 min-h-9 ml-1"
            onClick={() => startEdit(category)}
            disabled={saving}
          >
            수정
          </Button>
          <Button
            type="button"
            variant="ghost"
            className="min-w-9 min-h-9 ml-4"
            style={{ color: "var(--color-danger)" }}
            onClick={() => setDeleteTarget(category)}
            disabled={saving}
          >
            삭제
          </Button>
        </div>
      </div>
    );
  };

  return (
    <div className="admin-stack">
      <AdminPageHeader
        title="카테고리 관리"
        description="순서를 바꾸면 헤더 카테고리 메뉴와 메인 섹션 순서에 그대로 반영됩니다."
      />

      {error && (
        <div
          role="alert"
          className="text-sm p-3"
          style={{
            background: "var(--color-danger-bg)",
            color: "var(--color-danger)",
            border: "1px solid var(--color-danger)",
          }}
        >
          {error}
        </div>
      )}

      <AdminColumns
        side={
          <AdminPanel title="새 카테고리 추가">
            <div className="admin-stack">
              <Field label="이름" required error={createNameError}>
                <Input
                  placeholder="예: 아우터, 상의"
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value);
                    if (createNameError) setCreateNameError("");
                  }}
                />
              </Field>
              <Field label="상위 카테고리 (선택)">
                <select
                  className="input"
                  value={parentId}
                  onChange={(e) => setParentId(e.target.value === "" ? "" : Number(e.target.value))}
                >
                  <option value="">없음 (최상위)</option>
                  {topLevel.map((top) => (
                    <option key={top.id} value={top.id}>
                      {top.name}
                    </option>
                  ))}
                </select>
              </Field>
              <div>
                <Button type="button" variant="primary" onClick={createCategory} disabled={saving}>
                  {saving ? "처리 중..." : "추가"}
                </Button>
              </div>
            </div>
          </AdminPanel>
        }
      >
        <AdminPanel title="카테고리 목록" flush>
          {!loaded && (
            <div role="status" aria-label="카테고리를 불러오는 중">
              {Array.from({ length: LOADING_ROWS }, (_, i) => (
                <div key={i} className="flex items-center px-5" style={{ height: 48 }}>
                  <SkeletonBlock className="skeleton-line" style={{ width: i % 4 === 0 ? "40%" : "55%" }} />
                </div>
              ))}
            </div>
          )}
          <ul className="flex flex-col m-0 p-0 list-none">
            {topLevel.map((top) => (
              <li key={top.id} style={{ borderBottom: "1px solid var(--color-divider)" }}>
                {renderRow(top, topLevel, 0)}
                {childrenOf(top.id).map((child) => (
                  <div key={child.id}>{renderRow(child, childrenOf(top.id), 1)}</div>
                ))}
              </li>
            ))}
            {loaded && categories.length === 0 && (
              <li className="text-muted text-sm py-6 px-5">등록된 카테고리가 없습니다.</li>
            )}
          </ul>
        </AdminPanel>
      </AdminColumns>

      {deleteTarget && (
        <Dialog
          title="카테고리 삭제"
          onClose={() => !saving && setDeleteTarget(null)}
          actions={
            <>
              <Button type="button" onClick={() => setDeleteTarget(null)} disabled={saving}>
                취소
              </Button>
              <Button
                type="button"
                variant="primary"
                disabled={saving}
                style={{
                  background: "var(--color-danger)",
                  borderColor: "var(--color-danger)",
                  color: "var(--color-panel)",
                }}
                onClick={confirmRemove}
              >
                {saving ? "삭제 중..." : "삭제"}
              </Button>
            </>
          }
        >
          <p>
            「{deleteTarget.name}」 카테고리를 삭제할까요? 되돌릴 수 없습니다. 하위 카테고리나
            연결된 상품이 있으면 삭제할 수 없습니다.
          </p>
        </Dialog>
      )}

      {/* 화면 낭독기는 처음부터 있던 상태 영역의 바뀐 글자만 확실히 읽는다. 나중에 생기는 Toast 는 눈으로만 보게 한다. */}
      <p role="status" className="admin-sr">
        {toast}
      </p>
      {toast && (
        <div aria-hidden="true">
          <Toast variant="success">{toast}</Toast>
        </div>
      )}
    </div>
  );
}
