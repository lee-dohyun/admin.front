"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { useParams } from "next/navigation";
import {
  AdminColumns,
  AdminPageHeader,
  AdminPanel,
  Button,
  Dialog,
  Field,
  Input,
  Tag,
  Toast,
} from "@posselect/ui";
import { REASON_CODES, SELLER_STATUS_LABEL, allowedActions, type SellerStatus } from "@/lib/sellers";

type Seller = {
  id: number;
  name: string;
  businessRegistrationNo: string;
  mailOrderSalesNo: string | null;
  representativeName: string;
  address: string;
  phone: string;
  email: string;
  status: SellerStatus;
  type: string;
  settlementBank: string | null;
  settlementAccount: string | null;
  shippingOriginAddress: string | null;
  returnAddress: string | null;
  shippingFeePolicy: string | null;
  csContact: string | null;
};
type Doc = { id: number; docType: string; fileKey: string; issuedAt: string | null; verifiedAt: string | null; rejectReason: string | null };
type History = { id: number; fromStatus: string | null; toStatus: string; reasonCode: string | null; reasonNote: string | null; changedBy: string; createdAt: string };
type Detail = { seller: Seller; documents: Doc[]; history: History[] };
type Account = { id: string; username: string; email: string | null; enabled: boolean };

const EDITABLE = [
  ["name", "상호", true],
  ["businessRegistrationNo", "사업자등록번호", true],
  ["mailOrderSalesNo", "통신판매업 신고번호", false],
  ["representativeName", "대표자", true],
  ["address", "사업장 주소", true],
  ["phone", "전화번호", true],
  ["email", "이메일 (파트너 로그인 아이디)", true],
  ["settlementBank", "정산 은행", false],
  ["settlementAccount", "정산 계좌", false],
  ["shippingOriginAddress", "출고지", false],
  ["returnAddress", "반품·교환지", false],
  ["shippingFeePolicy", "배송비 정책(메모)", false],
  ["csContact", "CS 연락처", false],
] as const;
type EditKey = (typeof EDITABLE)[number][0];

type ConfirmAction =
  | { kind: "transition"; to: string; actionLabel: string; needsReason: boolean; danger?: boolean }
  | { kind: "resetPassword" }
  | { kind: "issueAccount" };

function label(status: string | null) {
  if (!status) return "-";
  return SELLER_STATUS_LABEL[status as SellerStatus]?.label ?? status;
}

async function errorText(res: Response, fallback: string): Promise<string> {
  const text = (await res.text()).trim();
  try {
    const json = JSON.parse(text);
    return json.error ?? fallback;
  } catch {
    return res.status === 409 && text && text.length <= 200 ? text : fallback;
  }
}

/**
 * 판매자 상세(admin.front#23) — 심사(상태 전이)·기본 정보/판매 설정·파트너 계정 발급·서류·이력을 한 화면에서.
 * "목록에서 하나 열고 → 판단하고 → 다음"이 끊기지 않게 서류와 이력을 같은 화면에 둔다(#23 설계 메모).
 */
type Loaded = { detail: Detail; form: Record<EditKey, string>; account: Account | null | undefined };

// setState 를 부르지 않는 순수 조회 — effect 에서 부르는 함수 안에 setState 가 있으면
// react-hooks/set-state-in-effect 에 걸린다(gateway#286). 결과 반영은 호출부의 .then 에서 한다.
async function fetchSeller(id: string | number): Promise<Loaded | null> {
  const res = await fetch(`/api/admin/sellers/${id}`, { cache: "no-store" });
  if (!res.ok) return null;
  const detail: Detail = await res.json();
  const form = Object.fromEntries(EDITABLE.map(([k]) => [k, detail.seller[k] ?? ""])) as Record<EditKey, string>;
  const a = await fetch(`/api/admin/sellers/${id}/account`, { cache: "no-store" });
  return { detail, form, account: a.ok ? (await a.json()).account : undefined };
}

export default function SellerDetailPage() {
  const { id } = useParams<{ id: string }>();
  const [detail, setDetail] = useState<Detail | null>(null);
  const [form, setForm] = useState<Record<EditKey, string> | null>(null);
  const [account, setAccount] = useState<Account | null | undefined>(undefined);
  const [issued, setIssued] = useState<{ username: string; initialPassword: string } | null>(null);
  const [reasonCode, setReasonCode] = useState("");
  const [reasonError, setReasonError] = useState("");
  const [reasonNote, setReasonNote] = useState("");
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<EditKey, string>>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [confirmAction, setConfirmAction] = useState<ConfirmAction | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showToast = useCallback((text: string) => {
    setToast(text);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(null), 3500);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  const apply = useCallback((l: Loaded | null) => {
    if (!l) {
      setError("판매자를 불러오지 못했습니다.");
      return;
    }
    setDetail(l.detail);
    setForm(l.form);
    setAccount(l.account);
  }, []);

  // 상태 변경·저장 뒤 다시 읽을 때 쓴다(이벤트 핸들러에서만 호출).
  const load = useCallback(async () => apply(await fetchSeller(id)), [id, apply]);

  useEffect(() => {
    let stale = false;
    fetchSeller(id).then((l) => {
      if (!stale) apply(l);
    });
    return () => {
      stale = true;
    };
  }, [id, apply]);

  if (!detail || !form) {
    return (
      <div className="admin-stack">
        {error ? (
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
        ) : (
          <p className="text-sm text-muted">불러오는 중...</p>
        )}
      </div>
    );
  }

  const { seller, documents, history } = detail;
  const actions = allowedActions(seller.status);
  const reason = REASON_CODES.find((r) => r.code === reasonCode);

  const requestTransition = (to: string, actionLabel: string, needsReason: boolean, danger?: boolean) => {
    setError("");
    if (needsReason && !reasonCode) {
      setReasonError("사유를 먼저 선택해 주세요.");
      return;
    }
    setReasonError("");
    setConfirmAction({ kind: "transition", to, actionLabel, needsReason, danger });
  };

  const executeTransition = async (to: string, needsReason: boolean) => {
    setError("");
    setBusy(true);
    try {
      const res = await fetch(`/api/admin/sellers/${id}/transition`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          toStatus: to,
          reasonCode: needsReason ? reasonCode : null,
          reasonNote: needsReason ? reasonNote : null,
        }),
      });
      if (!res.ok) {
        setError(await errorText(res, "상태를 바꾸지 못했습니다."));
        return;
      }
      setReasonCode("");
      setReasonNote("");
      const opened = to === "ACTIVE" ? (await res.json().catch(() => null))?.signupAccount : null;
      showToast(
        opened?.status === "opened"
          ? "승인했습니다. 신청 때 정한 비밀번호로 로그인할 수 있습니다."
          : `${label(to)}(으)로 바꿨습니다.`,
      );
      await load();
      if (opened?.status === "failed") {
        setError(`승인은 됐지만 로그인 계정을 만들지 못했습니다. 「파트너 계정 발급」을 눌러 주세요. (${opened.error})`);
      }
    } finally {
      setBusy(false);
      setConfirmAction(null);
    }
  };

  const save = async () => {
    setError("");
    const nextErrors: Partial<Record<EditKey, string>> = {};
    for (const [k, l, req] of EDITABLE) {
      if (req && !form[k].trim()) {
        nextErrors[k] = `${l}을(를) 입력해 주세요.`;
      }
    }
    setFieldErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    setBusy(true);
    try {
      const body = Object.fromEntries(EDITABLE.map(([k, , req]) => [k, req ? form[k].trim() : form[k].trim() || null]));
      const res = await fetch(`/api/admin/sellers/${id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        setError("저장하지 못했습니다. 입력값을 확인해 주세요.");
        return;
      }
      showToast("판매자 정보를 저장했습니다.");
      await load();
    } finally {
      setBusy(false);
    }
  };

  const executeResetPassword = async () => {
    setError("");
    setBusy(true);
    try {
      const res = await fetch(`/api/admin/sellers/${id}/account`, { method: "PUT" });
      if (!res.ok) {
        setError(await errorText(res, "비밀번호를 재발급하지 못했습니다."));
        return;
      }
      const r = await res.json();
      setIssued({ username: r.account.username, initialPassword: r.initialPassword });
      showToast("비밀번호를 새로 발급했습니다.");
    } finally {
      setBusy(false);
      setConfirmAction(null);
    }
  };

  const executeIssueAccount = async () => {
    setError("");
    setBusy(true);
    try {
      const res = await fetch(`/api/admin/sellers/${id}/account`, { method: "POST" });
      if (!res.ok) {
        setError(await errorText(res, "계정을 발급하지 못했습니다."));
        return;
      }
      const r = await res.json();
      // 화면으로 가입 신청한 판매자는 신청 때 정한 비밀번호를 쓰므로 초기 비밀번호가 없다(gateway#433).
      if (r.initialPassword) setIssued({ username: r.account.username, initialPassword: r.initialPassword });
      setAccount(r.account);
      showToast(
        r.initialPassword
          ? "파트너 계정을 발급했습니다."
          : "파트너 계정을 만들었습니다. 신청 때 정한 비밀번호로 로그인할 수 있습니다.",
      );
    } finally {
      setBusy(false);
      setConfirmAction(null);
    }
  };

  const handleConfirmAction = () => {
    if (!confirmAction) return;
    if (confirmAction.kind === "transition") {
      return executeTransition(confirmAction.to, confirmAction.needsReason);
    }
    if (confirmAction.kind === "resetPassword") {
      return executeResetPassword();
    }
    return executeIssueAccount();
  };

  const renderConfirmDialog = () => {
    if (!confirmAction) return null;
    if (confirmAction.kind === "transition") {
      const isTerminated = confirmAction.to === "TERMINATED";
      const isSuspended = confirmAction.to === "SUSPENDED";
      return (
        <Dialog
          title="판매자 상태 변경"
          onClose={() => !busy && setConfirmAction(null)}
          actions={
            <>
              <Button type="button" onClick={() => setConfirmAction(null)} disabled={busy}>
                취소
              </Button>
              <Button
                type="button"
                variant="primary"
                disabled={busy}
                style={
                  confirmAction.danger
                    ? {
                        background: "var(--color-danger)",
                        borderColor: "var(--color-danger)",
                        color: "var(--color-panel)",
                      }
                    : undefined
                }
                onClick={handleConfirmAction}
              >
                {busy ? "처리 중..." : confirmAction.actionLabel}
              </Button>
            </>
          }
        >
          <div className="admin-stack">
            <p>
              「{seller.name}」의 상태를 <strong>{label(seller.status)}</strong> →{" "}
              <strong>{label(confirmAction.to)}</strong>(으)로 바꿀까요?
            </p>
            {isTerminated && <p style={{ color: "var(--color-danger)" }}>계약 해지는 되돌릴 수 없습니다.</p>}
            {isSuspended && (
              <p className="text-sm text-muted">
                정지 중에는 파트너가 상품을 등록·수정할 수 없고 쇼핑몰에서는 판매 중단으로 표시됩니다.
              </p>
            )}
            {confirmAction.needsReason && reason && (
              <p className="text-sm p-2" style={{ background: "var(--color-neutral-100)" }}>
                사유: {reason.label}
              </p>
            )}
          </div>
        </Dialog>
      );
    }
    if (confirmAction.kind === "resetPassword") {
      return (
        <Dialog
          title="비밀번호 재발급"
          onClose={() => !busy && setConfirmAction(null)}
          actions={
            <>
              <Button type="button" onClick={() => setConfirmAction(null)} disabled={busy}>
                취소
              </Button>
              <Button type="button" variant="primary" disabled={busy} onClick={handleConfirmAction}>
                {busy ? "발급 중..." : "재발급"}
              </Button>
            </>
          }
        >
          <p>
            「{seller.name}」({account?.username ?? seller.email})의 비밀번호를 새로 발급할까요?
            기존 비밀번호로는 더 이상 로그인할 수 없습니다.
          </p>
        </Dialog>
      );
    }
    return (
      <Dialog
        title="파트너 계정 발급"
        onClose={() => !busy && setConfirmAction(null)}
        actions={
          <>
            <Button type="button" onClick={() => setConfirmAction(null)} disabled={busy}>
              취소
            </Button>
            <Button type="button" variant="primary" disabled={busy} onClick={handleConfirmAction}>
              {busy ? "발급 중..." : "발급"}
            </Button>
          </>
        }
      >
        <p>
          「{seller.name}」에 <strong>{seller.email}</strong> 로 파트너 계정을 발급할까요? 초기
          비밀번호는 이 화면에서 한 번만 보입니다. 직접 가입 신청한 판매자는 신청 때 정한 비밀번호를 씁니다.
        </p>
      </Dialog>
    );
  };

  return (
    <div className="admin-stack">
      <AdminPageHeader
        back={{ label: "판매자 목록", href: "/admin/sellers" }}
        title={seller.name}
        status={<Tag variant={SELLER_STATUS_LABEL[seller.status]?.variant ?? "neutral"}>{label(seller.status)}</Tag>}
        description={`${seller.type === "FIRST_PARTY" ? "자사" : "공급사"} · #${seller.id}`}
        linkComponent={Link}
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
          <>
            {/* 1) 심사 — 상태 전이 */}
            <AdminPanel title="심사">
              <div className="admin-stack">
                {actions.length === 0 ? (
                  <p className="text-sm text-muted">이 상태에서는 할 수 있는 조치가 없습니다.</p>
                ) : (
                  <>
                    {actions.some((a) => a.needsReason) && (
                      <div className="admin-stack">
                        <Field label="사유 (반려·정지·해지 시 필수)" error={reasonError}>
                          <select
                            className={`input ${reasonError ? "input-error" : ""}`}
                            aria-invalid={Boolean(reasonError)}
                            value={reasonCode}
                            onChange={(e) => {
                              setReasonCode(e.target.value);
                              if (reasonError) setReasonError("");
                            }}
                          >
                            <option value="">선택하세요</option>
                            {REASON_CODES.map((r) => (
                              <option key={r.code} value={r.code}>
                                {r.label}
                              </option>
                            ))}
                          </select>
                        </Field>
                        {reason && (
                          <p className="text-sm p-2" style={{ background: "var(--color-neutral-100)" }}>
                            판매자에게 전달될 문구: {reason.message}
                          </p>
                        )}
                        <Field label="보충 설명 (선택)">
                          <Input value={reasonNote} maxLength={500} onChange={(e) => setReasonNote(e.target.value)} />
                        </Field>
                      </div>
                    )}
                    <div className="flex gap-2 flex-wrap">
                      {actions.map((a) => (
                        <Button
                          key={a.to}
                          type="button"
                          variant={a.danger ? "secondary" : "primary"}
                          disabled={busy}
                          style={a.danger ? { color: "var(--color-danger)" } : undefined}
                          onClick={() => requestTransition(a.to, a.label, a.needsReason, a.danger)}
                        >
                          {a.label}
                        </Button>
                      ))}
                    </div>
                  </>
                )}
              </div>
            </AdminPanel>

            {/* 2) 파트너 계정 */}
            <AdminPanel title="파트너 계정">
              <div className="admin-stack">
                {account === undefined && <p className="text-sm text-muted">계정 정보를 확인하지 못했습니다.</p>}
                {account && (
                  <p className="text-sm">
                    발급됨: <b>{account.username}</b> {account.enabled ? "" : "(비활성)"} — partner.posselect.com 로그인 아이디
                  </p>
                )}
                {account && account.username !== seller.email.trim().toLowerCase() && (
                  <p className="text-sm" style={{ color: "var(--color-warning)" }}>
                    판매자 이메일({seller.email})이 로그인 아이디와 다릅니다 — 이메일을 바꿔도 로그인 아이디는 자동으로 바뀌지 않습니다.
                  </p>
                )}
                {account && (
                  <div>
                    <Button
                      type="button"
                      variant="secondary"
                      disabled={busy}
                      onClick={() => setConfirmAction({ kind: "resetPassword" })}
                    >
                      비밀번호 재발급
                    </Button>
                  </div>
                )}
                {issued && (
                  <div
                    className="p-3 text-sm"
                    style={{
                      background: "var(--color-warning-bg)",
                      color: "var(--color-warning)",
                      border: "1px solid var(--color-warning)",
                    }}
                  >
                    <p>
                      아이디 <b>{issued.username}</b> / 초기 비밀번호{" "}
                      <b style={{ fontFamily: "monospace" }}>{issued.initialPassword}</b>
                    </p>
                    <p className="mt-1">이 비밀번호는 다시 볼 수 없습니다. 판매자에게 안전한 경로로 전달하세요.</p>
                  </div>
                )}
                {account === null && seller.status === "ACTIVE" && (
                  <div>
                    <Button
                      type="button"
                      variant="primary"
                      disabled={busy}
                      onClick={() => setConfirmAction({ kind: "issueAccount" })}
                    >
                      파트너 계정 발급
                    </Button>
                  </div>
                )}
                {account === null && seller.status !== "ACTIVE" && (
                  <p className="text-sm text-muted">운영 중(승인)이 되면 계정을 발급할 수 있습니다.</p>
                )}
              </div>
            </AdminPanel>

            {/* 5) 상태 이력 */}
            <AdminPanel title="상태 이력">
              {history.length === 0 ? (
                <p className="text-sm text-muted">아직 상태 변경 이력이 없습니다.</p>
              ) : (
                <ol className="text-sm flex flex-col gap-2 m-0 p-0 list-none">
                  {history.map((h) => (
                    <li key={h.id}>
                      <div>
                        {label(h.fromStatus)} → <b>{label(h.toStatus)}</b>
                      </div>
                      <div className="admin-sub">
                        {new Date(h.createdAt).toLocaleString("ko-KR")} · {h.changedBy}
                        {h.reasonCode && ` · 사유: ${REASON_CODES.find((r) => r.code === h.reasonCode)?.label ?? h.reasonCode}`}
                        {h.reasonNote && ` (${h.reasonNote})`}
                      </div>
                    </li>
                  ))}
                </ol>
              )}
            </AdminPanel>
          </>
        }
      >
        {/* 3) 기본 정보 + 판매 설정 */}
        <AdminPanel title="기본 정보 · 판매 설정">
          <div className="admin-stack">
            <div className="admin-form">
              {EDITABLE.map(([k, l, req]) => (
                <Field
                  key={k}
                  label={l}
                  required={req}
                  error={fieldErrors[k]}
                  className={k === "address" || k === "shippingOriginAddress" || k === "returnAddress" ? "wide" : ""}
                >
                  <Input
                    value={form[k]}
                    onChange={(e) => {
                      setForm({ ...form, [k]: e.target.value });
                      if (fieldErrors[k]) {
                        setFieldErrors((prev) => {
                          const next = { ...prev };
                          delete next[k];
                          return next;
                        });
                      }
                    }}
                  />
                </Field>
              ))}
            </div>
            <div>
              <Button type="button" variant="primary" disabled={busy} onClick={save}>
                {busy ? "저장 중..." : "저장"}
              </Button>
            </div>
          </div>
        </AdminPanel>

        {/* 4) 서류 */}
        <AdminPanel title="제출 서류">
          {documents.length === 0 ? (
            <p className="text-sm text-muted">
              제출된 서류가 없습니다. (파트너 서류 업로드 경로는 아직 없다 — 후속 과제)
            </p>
          ) : (
            <ul className="text-sm flex flex-col gap-1 m-0 p-0 list-none">
              {documents.map((d) => (
                <li key={d.id}>
                  {d.docType} · {d.fileKey} · 발급일 {d.issuedAt ?? "-"} · {d.verifiedAt ? "확인됨" : "미확인"}
                  {d.rejectReason ? ` · 반려: ${d.rejectReason}` : ""}
                </li>
              ))}
            </ul>
          )}
        </AdminPanel>
      </AdminColumns>

      {renderConfirmDialog()}

      {toast && <Toast variant="success">{toast}</Toast>}
    </div>
  );
}
