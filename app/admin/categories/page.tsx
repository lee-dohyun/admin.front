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
  Toast,
} from "@posselect/ui";

type Category = { id: number; name: string; parentId: number | null; sortOrder: number };

/**
 * 카테고리 관리 화면 (product.api#61 / admin.front#40).
 *
 * 목록 순서는 백엔드가 (sortOrder, id) 로 정렬해 준 배열 순서를 그대로 쓴다 — 화면에서 다시
 * 정렬하지 않는다. 프론트가 자체 기준으로 재정렬하면 관리자가 여기서 맞춰 놓은 순서와
 * 실제 노출(헤더 카테고리 메뉴, 메인 페이지 섹션) 순서가 갈라진다.
 */
export default function CategoriesPage() {
  const [categories, setCategories] = useState<Category[]>([]);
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

  const load = useCallback(() => {
    fetch("/api/admin/categories", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : []))
      .then(setCategories)
      .catch(() => setCategories([]));
  }, []);

  useEffect(() => {
    let stale = false;
    fetch("/api/admin/categories", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : []))
      .then((data) => {
        if (!stale) setCategories(Array.isArray(data) ? data : []);
      })
      .catch(() => {
        if (!stale) setCategories([]);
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
    if (!neighbor) return;

    setSaving(true);
    setError("");
    try {
      const ok = await putCategory(category, { sortOrder: neighbor.sortOrder });
      if (ok) {
        const okNeighbor = await putCategory(neighbor, { sortOrder: category.sortOrder });
        if (okNeighbor) showToast("순서를 변경했습니다.");
      }
      load();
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
        <span className={depth > 0 ? "text-muted" : "font-medium"}>
          {depth > 0 && "└ "}
          {category.name}
        </span>
        <div className="flex gap-1">
          <Button
            type="button"
            variant="ghost"
            onClick={() => move(category, -1)}
            disabled={saving || index === 0}
            aria-label={`${category.name} 위로`}
          >
            ↑
          </Button>
          <Button
            type="button"
            variant="ghost"
            onClick={() => move(category, 1)}
            disabled={saving || index === siblings.length - 1}
            aria-label={`${category.name} 아래로`}
          >
            ↓
          </Button>
          <Button type="button" variant="ghost" onClick={() => startEdit(category)} disabled={saving}>
            수정
          </Button>
          <Button
            type="button"
            variant="ghost"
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
          <ul className="flex flex-col m-0 p-0 list-none">
            {topLevel.map((top) => (
              <li key={top.id} style={{ borderBottom: "1px solid var(--color-divider)" }}>
                {renderRow(top, topLevel, 0)}
                {childrenOf(top.id).map((child) => (
                  <div key={child.id}>{renderRow(child, childrenOf(top.id), 1)}</div>
                ))}
              </li>
            ))}
            {categories.length === 0 && (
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

      {toast && <Toast variant="success">{toast}</Toast>}
    </div>
  );
}
