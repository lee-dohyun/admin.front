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
  Toast,
} from "@posselect/ui";
import { DEFAULT_PAGE_SIZE } from "@/lib/inquiries";
import {
  STAFF_ROLES,
  STAFF_ROLE_LABEL,
  STAFF_SIGNUP_STATUSES,
  STAFF_SIGNUP_STATUS_LABEL,
  isStaffSignupStatus,
  type StaffRole,
  type StaffSignup,
  type StaffSignupStatus,
} from "@/lib/staff-signups";

type FetchState = { key: string; items: StaffSignup[]; totalCount: number; error: string };
type Decision = { kind: "approve" | "reject"; signup: StaffSignup };

const STATUS_VARIANT = { PENDING: "warning", APPROVED: "success", REJECTED: "neutral" } as const;

function buildHref(status: "" | StaffSignupStatus, page: number): string {
  const sp = new URLSearchParams();
  if (status) sp.set("status", status);
  if (page > 0) sp.set("page", String(page));
  const qs = sp.toString();
  return qs ? `/admin/staff-signups?${qs}` : "/admin/staff-signups";
}

function PeopleIcon() {
  return (
    <svg width={36} height={36} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} aria-hidden="true">
      <path d="M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8M2 21v-1a6 6 0 0 1 12 0v1M19 8v6M16 11h6" />
    </svg>
  );
}

function Header() {
  return (
    <AdminPageHeader
      title="직원 가입 신청"
      description="이메일 확인을 마친 가입 신청을 승인하고 역할을 정합니다. 승인 전에는 로그인할 수 없습니다."
    />
  );
}

/** 직원 가입 신청 심사(gateway#434). SYSTEM_ADMIN 만 연다. */
export default function StaffSignupsPage() {
  return (
    <Suspense fallback={<Header />}>
      <StaffSignupsContent />
    </Suspense>
  );
}

function StaffSignupsContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const rawStatus = searchParams.get("status");
  const status = isStaffSignupStatus(rawStatus) ? rawStatus : "";
  const rawPage = Number(searchParams.get("page") ?? 0);
  const page = Number.isSafeInteger(rawPage) && rawPage > 0 ? rawPage : 0;

  const [reloadKey, setReloadKey] = useState(0);
  const [result, setResult] = useState<FetchState | null>(null);
  const [decision, setDecision] = useState<Decision | null>(null);
  const [toast, setToast] = useState("");

  const requestKey = `${status}|${page}|${reloadKey}`;
  const current = result?.key === requestKey ? result : null;

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(""), 4000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    let stale = false;
    const qs = new URLSearchParams({ page: String(page), size: String(DEFAULT_PAGE_SIZE) });
    if (status) qs.set("status", status);
    fetch(`/api/admin/staff-signups?${qs}`, { cache: "no-store" })
      .then(async (res) => {
        if (!res.ok) throw new Error();
        const items = (await res.json()) as StaffSignup[];
        const totalCount = Number(res.headers.get("X-Total-Count") ?? items.length);
        if (!stale) setResult({ key: requestKey, items, totalCount, error: "" });
      })
      .catch(() => {
        if (!stale) setResult({ key: requestKey, items: [], totalCount: 0, error: "신청 목록을 불러오지 못했습니다." });
      });
    return () => {
      stale = true;
    };
  }, [status, page, requestKey]);

  const totalPages = Math.max(1, Math.ceil((current?.totalCount ?? 0) / DEFAULT_PAGE_SIZE));

  return (
    <div>
      <Header />
      <AdminPanel flush>
        <AdminViewTabs
          tabs={[
            { label: "전체", href: buildHref("", 0) },
            ...STAFF_SIGNUP_STATUSES.map((s) => ({ label: STAFF_SIGNUP_STATUS_LABEL[s], href: buildHref(s, 0) })),
          ]}
          currentHref={buildHref(status, 0)}
          label="신청 상태별 보기"
          linkComponent={Link}
        />

        {!current && (
          <div className="admin-panel-body admin-stack" role="status" aria-label="불러오는 중">
            <SkeletonBlock className="skeleton-line" />
            <SkeletonBlock className="skeleton-line" />
          </div>
        )}

        {current?.error && (
          <div className="admin-panel-body admin-stack" role="alert" style={{ alignItems: "flex-start" }}>
            <p className="m-0" style={{ color: "var(--color-danger)" }}>
              {current.error}
            </p>
            <Button type="button" variant="secondary" onClick={() => setReloadKey((k) => k + 1)}>
              다시 시도
            </Button>
          </div>
        )}

        {current && !current.error && current.items.length === 0 && (
          <div className="admin-panel-body">
            <EmptyState icon={<PeopleIcon />} title="가입 신청이 없습니다" description="다른 상태 탭도 확인해 보세요." />
          </div>
        )}

        {current && current.items.length > 0 && (
          <>
            <Table className="admin-table">
              <thead>
                <tr>
                  <th>신청일</th>
                  <th>이름 / 이메일</th>
                  <th>상태</th>
                  <th>역할</th>
                  <th>처리</th>
                </tr>
              </thead>
              <tbody>
                {current.items.map((s) => (
                  <SignupRow key={s.publicId} signup={s} onDecide={setDecision} />
                ))}
              </tbody>
            </Table>
            <div className="admin-list-foot">
              <span className="text-sm">
                {page + 1} / {totalPages}
              </span>
              <Pagination
                page={page + 1}
                totalPages={totalPages}
                onPageChange={(next) => router.replace(buildHref(status, next - 1), { scroll: false })}
              />
            </div>
          </>
        )}
      </AdminPanel>

      {decision && (
        <DecisionDialog
          decision={decision}
          onClose={() => setDecision(null)}
          onDone={(message) => {
            setDecision(null);
            setToast(message);
            setReloadKey((k) => k + 1);
          }}
        />
      )}
      {toast && <Toast variant="success">{toast}</Toast>}
    </div>
  );
}

function SignupRow({ signup: s, onDecide }: Readonly<{ signup: StaffSignup; onDecide: (d: Decision) => void }>) {
  const unfinished = s.status === "APPROVED" && !s.accountReady;
  return (
    <tr>
      <td>{new Date(s.submittedAt).toLocaleString("ko-KR")}</td>
      <td style={{ whiteSpace: "normal", wordBreak: "break-word" }}>
        <div className="font-semibold">{s.name}</div>
        <span className="admin-sub">{s.email}</span>
      </td>
      <td>
        <Tag variant={STATUS_VARIANT[s.status]}>{STAFF_SIGNUP_STATUS_LABEL[s.status]}</Tag>
        {unfinished && <span className="admin-sub">계정 생성이 끝나지 않았습니다</span>}
      </td>
      <td>{s.roles.map((r) => STAFF_ROLE_LABEL[r]).join(", ") || "-"}</td>
      <td>
        <div className="flex gap-2">
          {(s.status === "PENDING" || unfinished) && (
            <Button
              type="button"
              variant="primary"
              aria-label={`${s.name} 승인`}
              onClick={() => onDecide({ kind: "approve", signup: s })}
            >
              {unfinished ? "계정 다시 만들기" : "승인"}
            </Button>
          )}
          {s.status === "PENDING" && (
            <Button
              type="button"
              variant="secondary"
              aria-label={`${s.name} 반려`}
              onClick={() => onDecide({ kind: "reject", signup: s })}
            >
              반려
            </Button>
          )}
        </div>
      </td>
    </tr>
  );
}

function DecisionDialog({
  decision: { kind, signup },
  onClose,
  onDone,
}: Readonly<{ decision: Decision; onClose: () => void; onDone: (message: string) => void }>) {
  const [roles, setRoles] = useState<StaffRole[]>(signup.roles);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const approving = kind === "approve";
  const label = approving ? "승인" : "반려";
  // 이미 승인한 신청의 계정 생성을 다시 할 때는 처음 정한 역할을 쓴다(서버도 새 값을 무시한다).
  const rolesLocked = signup.status === "APPROVED";

  const submit = async () => {
    if (approving && roles.length === 0) {
      setError("역할을 하나 이상 선택해 주세요.");
      return;
    }
    setError("");
    setBusy(true);
    try {
      const res = await fetch(`/api/admin/staff-signups/${signup.publicId}/${kind}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(approving ? { roles } : {}),
      });
      if (res.ok) {
        onDone(approving ? `${signup.name} 님의 가입을 승인했습니다.` : `${signup.name} 님의 가입을 반려했습니다.`);
        return;
      }
      const body = (await res.json().catch(() => null)) as { error?: string } | null;
      setError(body?.error && res.status !== 403 ? body.error : "처리하지 못했습니다. 잠시 후 다시 시도해 주세요.");
    } catch {
      setError("처리하지 못했습니다. 잠시 후 다시 시도해 주세요.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      title={`직원 가입 ${label}`}
      onClose={() => !busy && onClose()}
      actions={
        <>
          <Button type="button" onClick={onClose} disabled={busy}>
            취소
          </Button>
          <Button type="button" variant="primary" onClick={submit} disabled={busy}>
            {busy ? "처리 중..." : label}
          </Button>
        </>
      }
    >
      <div className="admin-stack">
        <p>
          <strong>{signup.name}</strong> ({signup.email}) 님의 가입을 {label}할까요?
        </p>
        {approving && (
          <fieldset disabled={busy || rolesLocked} className="flex flex-col gap-2">
            <legend className="text-sm mb-2">역할 (하나 이상)</legend>
            {STAFF_ROLES.map((role) => (
              <label key={role} className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={roles.includes(role)}
                  onChange={(e) =>
                    setRoles((prev) => (e.target.checked ? [...prev, role] : prev.filter((r) => r !== role)))
                  }
                />
                {STAFF_ROLE_LABEL[role]}
              </label>
            ))}
          </fieldset>
        )}
        {error && (
          <p role="alert" className="text-sm" style={{ color: "var(--color-danger)" }}>
            {error}
          </p>
        )}
      </div>
    </Dialog>
  );
}
