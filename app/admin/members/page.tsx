"use client";

import { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  AdminPageHeader,
  AdminPanel,
  Button,
  Dialog,
  EmptyState,
  Input,
  Pagination,
  SkeletonBlock,
  Table,
  Tag,
  Toast,
} from "@posselect/ui";
import { GradeAdjustDialog } from "./GradeAdjustDialog";

type Member = {
  keycloakUserId: string;
  email: string | null;
  name: string | null;
  emailVerified: boolean;
  enabled: boolean;
  /** false 면 로컬 members 에 연동되지 않은 계정 — 회원가입이 중간에 실패한 흔적이다. */
  linkedToLocal: boolean;
  gradeName: string | null;
  joinedAt: string | null;
  keycloakCreatedAt: string | null;
};

type MemberListResponse = {
  items: Member[];
  total: number;
  page: number;
  size: number;
};

type FetchState = {
  key: string;
  data: MemberListResponse | null;
  error: string;
};

const PAGE_SIZE = 20;

function parsePage(raw: string | null): number {
  if (!raw || !/^\d+$/.test(raw)) return 0;
  const n = Number(raw);
  return Number.isSafeInteger(n) && n >= 0 ? n : 0;
}

function buildHref(search: string, page: number): string {
  const sp = new URLSearchParams();
  if (search) sp.set("search", search);
  if (page > 0) sp.set("page", String(page));
  const qs = sp.toString();
  return qs ? `/admin/members?${qs}` : "/admin/members";
}

function deleteErrorMessage(status: number): string {
  if (status === 403) {
    return "권한이 없습니다. MEMBER_MANAGER 또는 SYSTEM_ADMIN 역할이 필요합니다.";
  }
  if (status === 404) {
    return "이미 삭제된 계정입니다.";
  }
  return "삭제에 실패했습니다.";
}

/** 로컬 가입일이 있으면 그것을, 없으면(로컬 미연동 계정) Keycloak 생성 시각을 보여준다. */
function formatJoinedAt(member: Member): string {
  const raw = member.joinedAt ?? member.keycloakCreatedAt;
  return raw ? new Date(raw).toLocaleDateString("ko-KR") : "-";
}

function EmptyUsersIcon() {
  return (
    <svg width={36} height={36} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} aria-hidden="true">
      <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8M22 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8" />
    </svg>
  );
}

function MembersFallback() {
  return (
    <div>
      <AdminPageHeader
        title="회원 관리"
        description={
          <>
            삭제하면 회원의 개인정보(배송지·연락처·인증 이력)와 Keycloak 계정이 파기됩니다.{" "}
            <strong>주문 이력은 법정 보존기간 때문에 남습니다.</strong>
          </>
        }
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

export default function AdminMembersPage() {
  return (
    <Suspense fallback={<MembersFallback />}>
      <AdminMembersContent />
    </Suspense>
  );
}

function AdminMembersContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const search = (searchParams.get("search") ?? "").trim();
  const page = parsePage(searchParams.get("page"));

  const [draft, setDraft] = useState({ base: search, value: search });
  const searchInput = draft.base === search ? draft.value : search;
  const [reloadKey, setReloadKey] = useState(0);
  const [result, setResult] = useState<FetchState | null>(null);
  const [actionError, setActionError] = useState("");
  const [toastMessage, setToastMessage] = useState("");

  // 삭제 확인 상태: 대상 회원 + 관리자가 입력한 확인 문자열
  const [deleteTarget, setDeleteTarget] = useState<Member | null>(null);
  const [confirmInput, setConfirmInput] = useState("");
  const [deleting, setDeleting] = useState(false);

  // 등급 조회·수동 조정 대화상자의 대상 회원(gateway#80)
  const [gradeTarget, setGradeTarget] = useState<Member | null>(null);

  const requestKey = `${search}|${page}|${reloadKey}`;
  const loading = result?.key !== requestKey;
  const data = result?.key === requestKey ? result.data : null;
  const fetchError = result?.key === requestKey ? result.error : "";

  const navigate = (nextSearch: string, nextPage: number) => {
    setActionError("");
    router.replace(buildHref(nextSearch, nextPage), { scroll: false });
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
    const query = new URLSearchParams({ page: String(page), size: String(PAGE_SIZE) });
    if (search) {
      query.set("search", search);
    }
    fetch(`/api/admin/members?${query}`)
      .then(async (res) => {
        if (!res.ok) {
          throw new Error(res.status === 403 ? "권한이 없습니다." : "회원 목록을 불러오지 못했습니다.");
        }
        return (await res.json()) as MemberListResponse;
      })
      .then((list) => {
        if (!stale) setResult({ key: requestKey, data: list, error: "" });
      })
      .catch((e: Error) => {
        if (!stale) setResult({ key: requestKey, data: null, error: e.message });
      });
    return () => {
      stale = true;
    };
  }, [page, search, reloadKey, requestKey]);

  const submitSearch = () => {
    const next = searchInput.trim();
    if (page === 0 && next === search) {
      reload();
      return;
    }
    navigate(next, 0);
  };

  const openDeleteDialog = (member: Member) => {
    setDeleteTarget(member);
    setConfirmInput("");
    setToastMessage("");
    setActionError("");
  };

  // 이메일 재입력을 요구한다. 파기는 되돌릴 수 없고 목록에서 행 하나를 잘못 누르기 쉽다.
  const confirmPhrase = deleteTarget?.email ?? deleteTarget?.keycloakUserId ?? "";
  const canDelete = confirmInput.trim() === confirmPhrase && !deleting;

  const executeDelete = async () => {
    if (!deleteTarget || !canDelete) {
      return;
    }
    setDeleting(true);
    setActionError("");
    try {
      const res = await fetch(`/api/admin/members/${encodeURIComponent(deleteTarget.keycloakUserId)}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        setActionError(deleteErrorMessage(res.status));
        return;
      }
      const deleted = await res.json();
      setToastMessage(
        `${deleteTarget.email ?? deleteTarget.keycloakUserId} 파기 완료 — ` +
          `배송지 ${deleted.deletedAddresses}건, 등급이력 ${deleted.deletedGradeHistories}건, ` +
          `전화번호 인증 ${deleted.deletedPhoneVerifications}건 삭제` +
          (deleted.keycloakDeleted ? ", Keycloak 계정 삭제" : ", Keycloak 계정은 이미 없었음"),
      );
      setDeleteTarget(null);
      reload();
    } catch {
      setActionError("삭제에 실패했습니다.");
    } finally {
      setDeleting(false);
    }
  };

  const totalPages = data ? Math.max(1, Math.ceil(data.total / data.size)) : 1;

  return (
    <div>
      <AdminPageHeader
        title="회원 관리"
        description={
          <>
            삭제하면 회원의 개인정보(배송지·연락처·인증 이력)와 Keycloak 계정이 파기됩니다.{" "}
            <strong>주문 이력은 법정 보존기간 때문에 남습니다.</strong>
          </>
        }
      />

      {actionError && (
        <p role="alert" className="mb-3 text-sm" style={{ color: "var(--color-danger)" }}>
          {actionError}
        </p>
      )}

      <AdminPanel flush>
        <form
          role="search"
          className="admin-toolbar"
          onSubmit={(e) => {
            e.preventDefault();
            submitSearch();
          }}
        >
          <Input
            type="text"
            aria-label="이메일 또는 이름 검색"
            placeholder="이메일 또는 이름 검색"
            value={searchInput}
            onChange={(e) => setDraft({ base: search, value: e.target.value })}
            className="admin-grow"
            style={{ maxWidth: 320 }}
          />
          <Button type="submit" variant="secondary">
            검색
          </Button>
          {search && (
            <Button
              type="button"
              variant="ghost"
              onClick={() => {
                setDraft({ base: "", value: "" });
                navigate("", 0);
              }}
            >
              초기화
            </Button>
          )}
          {!loading && !fetchError && data && (
            <span className="text-sm text-muted" style={{ marginLeft: "auto", whiteSpace: "nowrap" }}>
              총 {data.total.toLocaleString("ko-KR")}명
            </span>
          )}
        </form>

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

        {!loading && !fetchError && data && data.items.length === 0 && (
          <div className="admin-panel-body">
            <EmptyState
              icon={<EmptyUsersIcon />}
              title="회원이 없습니다"
              description={search ? "검색어를 지우거나 다른 키워드로 검색해 보세요." : undefined}
              action={
                search ? (
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={() => {
                      setDraft({ base: "", value: "" });
                      navigate("", 0);
                    }}
                  >
                    검색 초기화
                  </Button>
                ) : undefined
              }
            />
          </div>
        )}

        {!loading && !fetchError && data && data.items.length > 0 && (
          <>
            <Table className="admin-table">
              <thead>
                <tr>
                  <th>이메일</th>
                  <th>이름</th>
                  <th>상태</th>
                  <th>등급</th>
                  <th>가입일</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {data.items.map((m) => (
                  <tr key={m.keycloakUserId}>
                    <td>{m.email ?? "-"}</td>
                    <td>{m.name ?? "-"}</td>
                    <td>
                      <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
                        {!m.enabled && <Tag variant="danger">비활성</Tag>}
                        {m.emailVerified ? (
                          <Tag variant="success">인증됨</Tag>
                        ) : (
                          <Tag variant="warning">미인증</Tag>
                        )}
                        {!m.linkedToLocal && <Tag variant="neutral">로컬 미연동</Tag>}
                      </div>
                    </td>
                    <td>{m.gradeName ?? "-"}</td>
                    <td>{formatJoinedAt(m)}</td>
                    <td style={{ textAlign: "right" }}>
                      <div style={{ display: "inline-flex", gap: 8 }}>
                        {/* 로컬 미연동 계정은 등급 자체가 없다 — 버튼을 내지 않는다. */}
                        {m.linkedToLocal && (
                          <button type="button" className="btn btn-secondary" onClick={() => setGradeTarget(m)}>
                            등급
                          </button>
                        )}
                        <button
                          type="button"
                          className="btn btn-secondary"
                          style={{ color: "var(--color-danger)" }}
                          onClick={() => openDeleteDialog(m)}
                        >
                          삭제
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </Table>

            <div className="admin-list-foot">
              <span className="text-sm" style={{ fontVariantNumeric: "tabular-nums" }}>
                {page + 1} / {totalPages} (총 {data.total.toLocaleString("ko-KR")}명)
              </span>
              <Pagination
                page={page + 1}
                totalPages={totalPages}
                onPageChange={(nextOneBased) => navigate(search, nextOneBased - 1)}
              />
            </div>
          </>
        )}
      </AdminPanel>

      {gradeTarget && (
        <GradeAdjustDialog
          key={gradeTarget.keycloakUserId}
          member={gradeTarget}
          onClose={() => setGradeTarget(null)}
          onChanged={reload}
        />
      )}

      {deleteTarget && (
        <Dialog
          title="회원 파기 확인"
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
                disabled={!canDelete}
                onClick={executeDelete}
                style={{ color: "var(--color-danger)", borderColor: "var(--color-danger)" }}
              >
                {deleting ? "파기 중…" : "파기"}
              </Button>
            </>
          }
        >
          <p className="m-0 text-sm">
            <strong>{deleteTarget.email ?? deleteTarget.keycloakUserId}</strong> 회원의 개인정보를 파기하고
            Keycloak 계정을 삭제합니다. <strong>되돌릴 수 없습니다.</strong>
          </p>
          <p className="mt-2 mb-3 text-sm text-muted">
            주문 이력은 전자상거래법상 보존 대상이라 삭제되지 않습니다.
          </p>
          <p className="mb-2 text-sm">
            확인을 위해 <code>{confirmPhrase}</code> 를 그대로 입력하세요.
          </p>
          <Input
            type="text"
            aria-label="파기 확인 입력"
            value={confirmInput}
            onChange={(e) => setConfirmInput(e.target.value)}
            placeholder={confirmPhrase}
          />
        </Dialog>
      )}

      {toastMessage && <Toast variant="success">{toastMessage}</Toast>}
    </div>
  );
}
