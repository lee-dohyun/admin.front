"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Button, Dialog, Field, Input, Tag, Toast } from "@posselect/ui";
import {
  type GradePolicy,
  type MemberGradeDetail,
  MAX_REASON_LENGTH,
  gradeErrorFromResponse,
  isManualAdjustment,
  lockPeriodText,
  lockText,
  toAdjustBody,
  todayInKst,
  validateAdjust,
} from "@/lib/member-grades";

type Loaded = { detail: MemberGradeDetail; policies: GradePolicy[] };
type AdjustResult = { changed: boolean; member: MemberGradeDetail };

// setState 를 부르지 않는 순수 조회(react-hooks/set-state-in-effect, gateway#286).
async function fetchGrade(keycloakUserId: string): Promise<Loaded | { error: string }> {
  const [detailRes, policiesRes] = await Promise.all([
    fetch(`/api/admin/members/${encodeURIComponent(keycloakUserId)}/grade`, { cache: "no-store" }),
    fetch("/api/admin/member-grades", { cache: "no-store" }),
  ]);
  if (!detailRes.ok) return { error: await gradeErrorFromResponse(detailRes, "회원 등급을 불러오지 못했습니다.") };
  if (!policiesRes.ok) return { error: await gradeErrorFromResponse(policiesRes, "등급 목록을 불러오지 못했습니다.") };
  return { detail: await detailRes.json(), policies: (await policiesRes.json()).items };
}

/**
 * 회원 등급 조회·수동 조정 대화상자(gateway#80).
 *
 * 수동 조정한 등급은 고정된다(auth.api#49) — 매월 1일 정기 재산정이 유지 기한까지(비우면 고정을 해제할
 * 때까지) 이 회원을 건너뛴다. 고정이 생기기 전에는 재산정이 수동 조정을 그대로 덮어써 CS 보상 등급이
 * 최대 한 달만 유지됐다. 지금 고정인지와, 고정을 푸는 버튼을 현재 등급 바로 아래에 둔다.
 *
 * @param onChanged 등급이 실제로 바뀌었을 때 호출 — 목록의 등급 표시를 다시 읽게 한다
 */
export function GradeAdjustDialog({
  member,
  onClose,
  onChanged,
}: Readonly<{
  member: { keycloakUserId: string; email: string | null };
  onClose: () => void;
  onChanged: () => void;
}>) {
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [gradeCode, setGradeCode] = useState("");
  const [reason, setReason] = useState("");
  const [lockedUntil, setLockedUntil] = useState("");
  const [confirmingUnlock, setConfirmingUnlock] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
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

  useEffect(() => {
    let stale = false;
    fetchGrade(member.keycloakUserId).then((result) => {
      if (stale) return;
      if ("error" in result) return setMessage({ kind: "error", text: result.error });
      setLoaded(result);
    });
    return () => {
      stale = true;
    };
  }, [member.keycloakUserId]);

  const gradeUrl = `/api/admin/members/${encodeURIComponent(member.keycloakUserId)}/grade`;

  const submit = async () => {
    if (!loaded) return;
    setMessage(null);
    const input = { gradeCode, reason, lockedUntil };
    const problem = validateAdjust(
      { code: loaded.detail.grade.code, lock: loaded.detail.lock },
      input,
      todayInKst(),
    );
    if (problem) return setMessage({ kind: "error", text: problem });
    setBusy(true);
    try {
      const res = await fetch(gradeUrl, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(toAdjustBody(input)),
      });
      if (!res.ok) {
        return setMessage({ kind: "error", text: await gradeErrorFromResponse(res, "등급을 바꾸지 못했습니다.") });
      }
      const result: AdjustResult = await res.json();
      setLoaded({ ...loaded, detail: result.member });
      setGradeCode("");
      setReason("");
      setLockedUntil("");
      const okText = result.changed
        ? `${result.member.grade.name} 등급으로 고정했습니다. (${lockPeriodText(result.member.lock.until)} 유지)`
        : `이미 ${result.member.grade.name} 등급이고 유지 기한도 같습니다. 바뀐 것이 없습니다.`;
      setMessage({ kind: "ok", text: okText });
      if (result.changed) {
        showToast(okText);
        onChanged();
      }
    } finally {
      setBusy(false);
    }
  };

  const releaseLock = async () => {
    if (!loaded) return;
    setMessage(null);
    setBusy(true);
    try {
      const res = await fetch(`${gradeUrl}/lock`, { method: "DELETE" });
      if (!res.ok) {
        return setMessage({ kind: "error", text: await gradeErrorFromResponse(res, "고정을 해제하지 못했습니다.") });
      }
      const result: AdjustResult = await res.json();
      setLoaded({ ...loaded, detail: result.member });
      setConfirmingUnlock(false);
      const okText = result.changed
        ? "고정을 해제했습니다. 다음 정기 재산정(매월 1일)부터 다시 계산됩니다."
        : "이미 고정이 아닙니다. 바뀐 것이 없습니다.";
      setMessage({ kind: "ok", text: okText });
      if (result.changed) showToast(okText);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Dialog
        title="회원 등급"
        maxWidth={560}
        onClose={busy ? undefined : onClose}
        actions={
          <>
            <Button type="button" variant="secondary" disabled={busy} onClick={onClose}>
              닫기
            </Button>
            {loaded && (
              <Button type="button" variant="primary" disabled={busy} onClick={submit}>
                {busy ? "변경 중…" : "등급 변경"}
              </Button>
            )}
          </>
        }
      >
        <div className="admin-stack">
          <p className="text-sm m-0">
            <strong>{member.email ?? member.keycloakUserId}</strong>
            {loaded && (
              <>
                {" "}
                — 현재 등급 <strong>{loaded.detail.grade.name}</strong> (할인율 {loaded.detail.grade.discountRate}%)
              </>
            )}
          </p>

          {loaded && (
            <div className="flex flex-col gap-2">
              <div className="flex items-center gap-2 flex-wrap text-sm">
                <Tag variant={loaded.detail.lock.locked ? "warning" : "neutral"}>{lockText(loaded.detail.lock)}</Tag>
                {loaded.detail.lock.locked && !confirmingUnlock && (
                  <Button
                    type="button"
                    variant="secondary"
                    disabled={busy}
                    onClick={() => setConfirmingUnlock(true)}
                  >
                    고정 해제
                  </Button>
                )}
              </div>

              {loaded.detail.lock.locked && confirmingUnlock && (
                <div
                  role="region"
                  aria-label="등급 고정 해제 확인"
                  className="p-3 text-sm flex flex-col gap-2"
                  style={{
                    background: "var(--color-warning-bg)",
                    color: "var(--color-warning)",
                    border: "1px solid var(--color-warning)",
                  }}
                >
                  <p className="m-0">
                    등급 고정을 해제할까요? 등급은 그대로 두고, 다음 정기 재산정(매월 1일)부터 다시 계산됩니다.
                  </p>
                  <div className="flex gap-2 justify-end">
                    <Button
                      type="button"
                      variant="ghost"
                      disabled={busy}
                      onClick={() => setConfirmingUnlock(false)}
                    >
                      취소
                    </Button>
                    <Button
                      type="button"
                      variant="primary"
                      disabled={busy}
                      onClick={releaseLock}
                    >
                      {busy ? "해제 중…" : "고정 해제"}
                    </Button>
                  </div>
                </div>
              )}
            </div>
          )}

          {message && (
            <div
              role={message.kind === "error" ? "alert" : "status"}
              className="text-sm p-3"
              style={{
                background: message.kind === "error" ? "var(--color-danger-bg)" : "var(--color-success-bg)",
                color: message.kind === "error" ? "var(--color-danger)" : "var(--color-success)",
                border: `1px solid ${message.kind === "error" ? "var(--color-danger)" : "var(--color-success)"}`,
              }}
            >
              {message.text}
            </div>
          )}

          {!loaded && !message && <p className="text-sm text-muted m-0">불러오는 중…</p>}

          {loaded && (
            <>
              <div className="admin-stack">
                <h3 className="text-sm font-bold m-0">등급 수동 조정</h3>
                <p className="text-muted text-sm m-0">
                  수동으로 바꾼 등급은 고정됩니다.{" "}
                  <strong>유지 기한까지(비우면 고정을 해제할 때까지) 매월 1일 정기 재산정이 이 회원을 건너뜁니다.</strong>
                </p>
                <Field label="바꿀 등급">
                  <select className="input" value={gradeCode} onChange={(e) => setGradeCode(e.target.value)}>
                    <option value="">선택</option>
                    {loaded.policies.map((p) => (
                      <option key={p.code} value={p.code}>
                        {p.name} (할인율 {p.discountRate}%){p.code === loaded.detail.grade.code ? " — 현재 등급 유지" : ""}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="유지 기한 (선택 — 비우면 고정을 해제할 때까지)">
                  <Input
                    type="date"
                    value={lockedUntil}
                    min={todayInKst()}
                    onChange={(e) => setLockedUntil(e.target.value)}
                  />
                </Field>
                <Field label={`조정 사유 (필수, ${MAX_REASON_LENGTH}자 이하)`}>
                  <Input
                    type="text"
                    value={reason}
                    maxLength={MAX_REASON_LENGTH}
                    onChange={(e) => setReason(e.target.value)}
                  />
                </Field>
              </div>

              <div className="admin-stack">
                <h3 className="text-sm font-bold m-0">등급 이력</h3>
                <ul className="text-sm flex flex-col gap-1.5 m-0 p-0 list-none">
                  {loaded.detail.history.map((h, i) => (
                    <li key={`${h.assignedAt}-${i}`}>
                      {new Date(h.assignedAt).toLocaleString()} · <strong>{h.gradeName}</strong>{" "}
                      {isManualAdjustment(h.reason) && <Tag variant="warning">수동</Tag>} {h.reason ?? ""}
                    </li>
                  ))}
                  {loaded.detail.history.length === 0 && <li className="text-muted">이력이 없습니다.</li>}
                </ul>
              </div>
            </>
          )}
        </div>
      </Dialog>

      {toast && <Toast variant="success">{toast}</Toast>}
    </>
  );
}
