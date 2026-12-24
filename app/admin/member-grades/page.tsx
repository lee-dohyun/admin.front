"use client";

import { useEffect, useState } from "react";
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
  Toast,
} from "@posselect/ui";
import {
  type GradePolicy,
  type GradePolicyForm,
  formatAmount,
  gradeErrorFromResponse,
  toPolicyBody,
  toPolicyForm,
  validatePolicyForm,
} from "@/lib/member-grades";

const EMPTY_FORM: GradePolicyForm = { code: "", name: "", discountRate: "", minSpendAmount: "", sortOrder: "" };

type FetchState = {
  items: GradePolicy[];
  error: string;
};

// setState 를 부르지 않는 순수 조회 — effect 에서 부르는 함수 안에 setState 가 있으면
// react-hooks/set-state-in-effect 에 걸린다(gateway#286). 결과 반영은 호출부에서 한다.
async function fetchPolicies(): Promise<{ items: GradePolicy[] } | { error: string }> {
  try {
    const res = await fetch("/api/admin/member-grades", { cache: "no-store" });
    if (!res.ok) return { error: await gradeErrorFromResponse(res, "등급 목록을 불러오지 못했습니다.") };
    return res.json();
  } catch {
    return { error: "등급 목록을 불러오지 못했습니다." };
  }
}

function EmptyBadgeIcon() {
  return (
    <svg width={36} height={36} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} aria-hidden="true">
      <path d="M12 15a6 6 0 1 0 0-12 6 6 0 0 0 0 12M8.5 14 7 22l5-3 5 3-1.5-8" />
    </svg>
  );
}

/**
 * 등급 정책 관리(gateway#80) — 등급별 기준액·할인율 조회/추가/수정/삭제.
 *
 * 적용 시점이 항목마다 다르다는 점을 화면에 적어 둔다: 할인율은 저장 즉시 다음 주문부터,
 * 기준액은 다음 정기 재산정(매월 1일) 때 회원 등급에 반영된다(auth.api AdminMemberGradeService).
 */
export default function AdminMemberGradesPage() {
  const [reloadKey, setReloadKey] = useState(0);
  const [result, setResult] = useState<(FetchState & { key: number }) | null>(null);
  const [actionError, setActionError] = useState("");
  const [toastMessage, setToastMessage] = useState("");
  const [busy, setBusy] = useState(false);
  // 수정 중인 등급 코드. "" 이면 새 등급 추가 폼, null 이면 폼이 닫혀 있다.
  const [editing, setEditing] = useState<string | null>(null);
  const [form, setForm] = useState<GradePolicyForm>(EMPTY_FORM);
  const [deleteTarget, setDeleteTarget] = useState<GradePolicy | null>(null);

  const loading = result?.key !== reloadKey;
  const policies = result?.key === reloadKey ? result.items : [];
  const fetchError = result?.key === reloadKey ? result.error : "";

  const apply = (key: number, res: Awaited<ReturnType<typeof fetchPolicies>>) => {
    if ("error" in res) {
      setResult({ key, items: [], error: res.error });
    } else {
      setResult({ key, items: res.items, error: "" });
    }
  };

  useEffect(() => {
    if (!toastMessage) return;
    const timer = window.setTimeout(() => setToastMessage(""), 4000);
    return () => window.clearTimeout(timer);
  }, [toastMessage]);

  useEffect(() => {
    let stale = false;
    fetchPolicies().then((res) => {
      if (!stale) apply(reloadKey, res);
    });
    return () => {
      stale = true;
    };
  }, [reloadKey]);

  const reload = () => {
    setActionError("");
    setReloadKey((k) => k + 1);
  };

  const creating = editing === "";
  const editingPolicy = policies.find((p) => p.code === editing);

  const openCreate = () => {
    setActionError("");
    setForm(EMPTY_FORM);
    setEditing("");
  };
  const openEdit = (policy: GradePolicy) => {
    setActionError("");
    setForm(toPolicyForm(policy));
    setEditing(policy.code);
  };

  const save = async () => {
    setActionError("");
    const problem = validatePolicyForm(form, { creating, isDefault: editingPolicy?.isDefault ?? false });
    if (problem) return setActionError(problem);
    setBusy(true);
    try {
      const code = form.code.trim();
      const res = creating
        ? await fetch("/api/admin/member-grades", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ code, ...toPolicyBody(form) }),
          })
        : await fetch(`/api/admin/member-grades/${encodeURIComponent(code)}`, {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(toPolicyBody(form)),
          });
      if (!res.ok) {
        return setActionError(await gradeErrorFromResponse(res, "저장하지 못했습니다. 입력값을 확인해 주세요."));
      }
      setEditing(null);
      setToastMessage(creating ? `${code} 등급을 추가했습니다.` : `${code} 등급을 저장했습니다.`);
      apply(reloadKey, await fetchPolicies());
    } finally {
      setBusy(false);
    }
  };

  const confirmRemove = async () => {
    if (!deleteTarget || busy) return;
    setActionError("");
    setBusy(true);
    try {
      const res = await fetch(`/api/admin/member-grades/${encodeURIComponent(deleteTarget.code)}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        setActionError(await gradeErrorFromResponse(res, "삭제하지 못했습니다."));
        return;
      }
      const removedCode = deleteTarget.code;
      if (editing === removedCode) setEditing(null);
      setDeleteTarget(null);
      setToastMessage(`${removedCode} 등급을 삭제했습니다.`);
      apply(reloadKey, await fetchPolicies());
    } finally {
      setBusy(false);
    }
  };

  const set = (key: keyof GradePolicyForm) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm((f) => ({ ...f, [key]: e.target.value }));

  return (
    <div className="admin-stack">
      <AdminPageHeader
        title="등급 관리"
        description={
          <>
            회원 등급은 매월 1일 정기 재산정에서 최근 6개월 구매확정액과 아래 기준액을 비교해 정해집니다.{" "}
            <strong>
              할인율은 저장하면 그 등급 회원의 다음 주문부터 바로 적용되고, 기준액은 다음 정기 재산정 때 회원 등급에 반영됩니다.
            </strong>
          </>
        }
        actions={
          !loading && !fetchError && editing === null ? (
            <Button type="button" onClick={openCreate}>
              등급 추가
            </Button>
          ) : undefined
        }
      />

      {actionError && (
        <p role="alert" className="m-0 text-sm" style={{ color: "var(--color-danger)" }}>
          {actionError}
        </p>
      )}

      {editing !== null && (
        <AdminPanel title={creating ? "등급 추가" : `${editing} 등급 수정`}>
          <div className="admin-stack" style={{ maxWidth: 480 }}>
            {creating && (
              <Field label="등급 코드 (만든 뒤에는 바꿀 수 없습니다)">
                <Input type="text" value={form.code} onChange={set("code")} placeholder="예: VVIP" />
              </Field>
            )}
            <Field label="이름">
              <Input type="text" value={form.name} onChange={set("name")} />
            </Field>
            <Field label="할인율(%)">
              <Input type="text" inputMode="decimal" value={form.discountRate} onChange={set("discountRate")} />
            </Field>
            <Field label="기준액(원) — 비우면 정기 재산정에서 제외되고 수동 조정으로만 부여됩니다">
              <Input
                type="text"
                inputMode="numeric"
                value={form.minSpendAmount}
                onChange={set("minSpendAmount")}
                disabled={editingPolicy?.isDefault}
              />
            </Field>
            <Field label="정렬 순서">
              <Input type="text" inputMode="numeric" value={form.sortOrder} onChange={set("sortOrder")} />
            </Field>
            <div className="admin-actions">
              <Button type="button" onClick={save} disabled={busy}>
                {busy ? "저장 중…" : "저장"}
              </Button>
              <Button type="button" variant="secondary" disabled={busy} onClick={() => setEditing(null)}>
                취소
              </Button>
            </div>
          </div>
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

        {!loading && !fetchError && policies.length === 0 && (
          <div className="admin-panel-body">
            <EmptyState
              icon={<EmptyBadgeIcon />}
              title="등록된 등급이 없습니다"
              action={
                <Button type="button" onClick={openCreate}>
                  등급 추가
                </Button>
              }
            />
          </div>
        )}

        {!loading && !fetchError && policies.length > 0 && (
          <>
            <Table className="admin-table">
              <thead>
                <tr>
                  <th className="num">순서</th>
                  <th>코드</th>
                  <th>이름</th>
                  <th className="num">할인율</th>
                  <th>기준액(최근 6개월 구매확정액)</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {policies.map((p) => (
                  <tr key={p.code}>
                    <td className="num">{p.sortOrder}</td>
                    <td>
                      {p.code} {p.isDefault && <Tag variant="neutral">기본 등급</Tag>}
                    </td>
                    <td>{p.name}</td>
                    <td className="num">{p.discountRate}%</td>
                    <td>{p.minSpendAmount === null ? "정기 재산정 제외" : `${formatAmount(p.minSpendAmount)} 이상`}</td>
                    <td style={{ textAlign: "right" }}>
                      <div style={{ display: "inline-flex", gap: 8 }}>
                        <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => openEdit(p)}>
                          수정
                        </button>
                        {!p.isDefault && (
                          <button
                            type="button"
                            className="btn btn-secondary"
                            disabled={busy}
                            style={{ color: "var(--color-danger)" }}
                            onClick={() => {
                              setActionError("");
                              setDeleteTarget(p);
                            }}
                          >
                            삭제
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </Table>
            <div className="admin-list-foot">
              <span className="text-sm" style={{ fontVariantNumeric: "tabular-nums" }}>
                총 {policies.length.toLocaleString("ko-KR")}건
              </span>
            </div>
          </>
        )}
      </AdminPanel>

      {deleteTarget && (
        <Dialog
          title="등급 삭제 확인"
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
            <strong>{deleteTarget.name}({deleteTarget.code})</strong> 등급을 삭제할까요?
          </p>
          <p className="mt-2 mb-0 text-sm text-muted">되돌릴 수 없습니다.</p>
        </Dialog>
      )}

      {toastMessage && <Toast variant="success">{toastMessage}</Toast>}
    </div>
  );
}
