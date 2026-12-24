"use client";

import { Suspense, useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  AdminPageHeader,
  AdminPanel,
  AdminViewTabs,
  Button,
  EmptyState,
  Pagination,
  SkeletonBlock,
  Table,
} from "@posselect/ui";
import {
  AUDIT_ACTION_LABEL,
  AUDIT_SERVICES,
  AUDIT_SERVICE_LABEL,
  EMPTY_AUDIT_FILTER,
  auditActionLabel,
  auditFilterError,
  auditQuery,
  auditRoles,
  auditTime,
  isAuditService,
  type AuditFilter,
  type AuditLogPage,
  type AuditService,
} from "@/lib/audit-logs";
import { DEFAULT_PAGE_SIZE } from "@/lib/inquiries";

const LOAD_FAILED = "감사 기록을 불러오지 못했습니다. 잠시 뒤 다시 시도해 주세요.";
const LOAD_ERROR: Record<number, string> = {
  401: "로그인이 만료되었습니다. 다시 로그인해 주세요.",
  403: "권한이 없습니다. SYSTEM_ADMIN 역할이 필요합니다.",
};

const LABEL_STYLE = { display: "flex", flexDirection: "column", gap: 4, fontSize: 12 } as const;

type FetchState = {
  key: string;
  data: AuditLogPage | null;
  error: string;
};

function parseService(raw: string | null): AuditService {
  return raw && isAuditService(raw) ? raw : "order";
}

function parsePage(raw: string | null): number {
  if (!raw || !/^\d+$/.test(raw)) return 0;
  const n = Number(raw);
  return Number.isSafeInteger(n) && n >= 0 ? n : 0;
}

function parseFilter(sp: Pick<URLSearchParams, "get">): AuditFilter {
  return {
    from: sp.get("from") ?? "",
    to: sp.get("to") ?? "",
    actor: sp.get("actor") ?? "",
    action: sp.get("action") ?? "",
    targetId: sp.get("targetId") ?? "",
  };
}

function buildHref(service: AuditService, f: AuditFilter, page: number): string {
  const qs = new URLSearchParams();
  if (service !== "order") qs.set("service", service);
  for (const key of ["from", "to", "actor", "action", "targetId"] as const) {
    const value = f[key].trim();
    if (value) qs.set(key, value);
  }
  if (page > 0) qs.set("page", String(page));
  const str = qs.toString();
  return str ? `/admin/audit-logs?${str}` : "/admin/audit-logs";
}

function EmptyHistoryIcon() {
  return (
    <svg width={36} height={36} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} aria-hidden="true">
      <path d="M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18M12 7v5l3 2" />
    </svg>
  );
}

function AuditLogsFallback() {
  return (
    <div>
      <AdminPageHeader
        title="감사 기록"
        description="직원·파트너가 한 일과 개인정보 조회 기록을 찾아봅니다. 보기만 할 수 있고 고치거나 지울 수 없습니다."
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

/** 직원·파트너가 한 일과 개인정보 조회 기록을 찾아보는 화면(gateway#416). 보기만 하고 고치거나 지울 수 없다. */
export default function AdminAuditLogsPage() {
  return (
    <Suspense fallback={<AuditLogsFallback />}>
      <AdminAuditLogsContent />
    </Suspense>
  );
}

function AdminAuditLogsContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const service = parseService(searchParams.get("service"));
  const filter = parseFilter(searchParams);
  const page = parsePage(searchParams.get("page"));
  const filterKey = buildHref(service, filter, page);

  const [draftState, setDraftState] = useState<{ base: string; value: AuditFilter }>({
    base: filterKey,
    value: filter,
  });
  const draft = draftState.base === filterKey ? draftState.value : filter;
  const setDraft = (next: AuditFilter) => setDraftState({ base: filterKey, value: next });

  const [reloadKey, setReloadKey] = useState(0);
  const [result, setResult] = useState<FetchState | null>(null);
  const [validationError, setValidationError] = useState("");

  const requestKey = `${filterKey}|${reloadKey}`;
  const loading = result?.key !== requestKey;
  const data = result?.key === requestKey ? result.data : null;
  const fetchError = result?.key === requestKey ? result.error : "";

  useEffect(() => {
    let stale = false;
    const [, queryPart = ""] = filterKey.split("?");
    const sp = new URLSearchParams(queryPart);
    const activeService = parseService(sp.get("service"));
    const activeFilter = parseFilter(sp);
    const activePage = parsePage(sp.get("page"));
    const qs = auditQuery(activeService, activeFilter, activePage, DEFAULT_PAGE_SIZE);
    fetch(`/api/admin/audit-logs?${qs}`, { cache: "no-store" })
      .then(async (res) => {
        const next = res.ok ? ((await res.json()) as AuditLogPage) : null;
        if (stale) return;
        setResult({
          key: requestKey,
          data: next,
          error: next ? "" : (LOAD_ERROR[res.status] ?? LOAD_FAILED),
        });
      })
      .catch(() => {
        if (stale) return;
        setResult({ key: requestKey, data: null, error: LOAD_FAILED });
      });
    return () => {
      stale = true;
    };
  }, [filterKey, requestKey]);

  /** 조건을 바꿔 주소에 반영한다. 같은 조건으로 다시 눌러도 최신 기록을 가져온다. */
  const show = (nextFilter: AuditFilter, nextPage = 0, nextService = service) => {
    setValidationError("");
    const nextHref = buildHref(nextService, nextFilter, nextPage);
    if (nextHref === filterKey) {
      setReloadKey((n) => n + 1);
    } else {
      router.replace(nextHref, { scroll: false });
    }
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const invalid = auditFilterError(draft);
    if (invalid) {
      setValidationError(invalid);
      return;
    }
    show(draft);
  };

  const totalPages = Math.max(1, Math.ceil((data?.totalCount ?? 0) / DEFAULT_PAGE_SIZE));
  // 행위 이름은 업무마다 달라서 업무를 바꾸면 비운다.
  const tabs = AUDIT_SERVICES.map((s) => ({
    label: AUDIT_SERVICE_LABEL[s],
    href: buildHref(s, { ...filter, action: "" }, 0),
  }));
  const currentTabHref = buildHref(service, { ...filter, action: "" }, 0);
  const error = validationError || fetchError;

  return (
    <div>
      <AdminPageHeader
        title="감사 기록"
        description="직원·파트너가 한 일과 개인정보 조회 기록을 찾아봅니다. 보기만 할 수 있고 고치거나 지울 수 없습니다."
      />

      <AdminPanel flush>
        <AdminViewTabs
          tabs={tabs}
          currentHref={currentTabHref}
          label="업무"
          linkComponent={Link}
        />

        <form onSubmit={submit} className="admin-toolbar" style={{ alignItems: "flex-end" }}>
          <label style={LABEL_STYLE}>
            <span>시작일</span>
            <input
              type="date"
              className="input"
              value={draft.from}
              onChange={(e) => setDraft({ ...draft, from: e.target.value })}
            />
          </label>
          <label style={LABEL_STYLE}>
            <span>종료일</span>
            <input
              type="date"
              className="input"
              value={draft.to}
              onChange={(e) => setDraft({ ...draft, to: e.target.value })}
            />
          </label>
          <label style={LABEL_STYLE}>
            <span>한 일</span>
            <select
              className="input"
              value={draft.action}
              onChange={(e) => setDraft({ ...draft, action: e.target.value })}
            >
              <option value="">전체</option>
              {Object.entries(AUDIT_ACTION_LABEL[service]).map(([code, label]) => (
                <option key={code} value={code}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label style={LABEL_STYLE}>
            <span>대상 번호</span>
            <input
              className="input"
              value={draft.targetId}
              onChange={(e) => setDraft({ ...draft, targetId: e.target.value })}
            />
          </label>
          <label style={LABEL_STYLE}>
            <span>행위자 ID</span>
            <input
              className="input"
              value={draft.actor}
              onChange={(e) => setDraft({ ...draft, actor: e.target.value })}
            />
          </label>
          <Button type="submit">조회</Button>
          <Button type="button" variant="secondary" onClick={() => show(EMPTY_AUDIT_FILTER)}>
            초기화
          </Button>
          {!loading && !fetchError && data && (
            <span className="text-sm text-muted" style={{ marginLeft: "auto", whiteSpace: "nowrap" }}>
              총 {data.totalCount.toLocaleString("ko-KR")}건
            </span>
          )}
        </form>

        {validationError && (
          <div className="admin-panel-body" role="alert" style={{ paddingTop: 0 }}>
            <p className="m-0 text-sm" style={{ color: "var(--color-danger)" }}>
              {validationError}
            </p>
          </div>
        )}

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
          <div className="admin-panel-body" role={validationError ? undefined : "alert"}>
            <div className="admin-stack" style={{ alignItems: "flex-start" }}>
              <p className="m-0" style={{ color: "var(--color-danger)" }}>
                {fetchError}
              </p>
              <Button type="button" variant="secondary" onClick={() => setReloadKey((k) => k + 1)}>
                다시 시도
              </Button>
            </div>
          </div>
        )}

        {!loading && !error && data && data.items.length === 0 && (
          <div className="admin-panel-body">
            <EmptyState
              icon={<EmptyHistoryIcon />}
              title="조건에 맞는 기록이 없습니다"
              description="기간이나 조건을 줄이거나 다른 업무 탭을 선택해 보세요."
            />
          </div>
        )}

        {!loading && !fetchError && data && data.items.length > 0 && (
          <>
            <Table className="admin-table">
              <thead>
                <tr>
                  <th>시각 (한국)</th>
                  <th>한 일</th>
                  <th>대상</th>
                  <th>내용</th>
                  <th>행위자</th>
                </tr>
              </thead>
              <tbody>
                {data.items.map((log) => (
                  <tr key={log.id}>
                    <td>{auditTime(log.createdAt)}</td>
                    <td>{auditActionLabel(service, log.action)}</td>
                    <td style={{ minWidth: 120, whiteSpace: "normal", wordBreak: "break-all" }}>
                      {log.targetType}
                      {log.targetId && ` ${log.targetId}`}
                    </td>
                    <td style={{ minWidth: 240, whiteSpace: "normal", wordBreak: "break-word" }}>
                      {log.summary}
                    </td>
                    <td style={{ minWidth: 200, whiteSpace: "normal", wordBreak: "break-all" }}>
                      <button
                        type="button"
                        style={{ textDecoration: "underline", textAlign: "left" }}
                        title="이 행위자의 기록만 보기"
                        onClick={() => show({ ...filter, actor: log.actorSub })}
                      >
                        {log.actorSub}
                      </button>
                      <span className="admin-sub">{auditRoles(log.actorRoles)}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </Table>

            {(data.totalCount > DEFAULT_PAGE_SIZE || page > 0) && (
              <div className="admin-list-foot">
                <span className="text-sm" style={{ fontVariantNumeric: "tabular-nums" }}>
                  {page + 1} / {totalPages}
                </span>
                <Pagination
                  page={page + 1}
                  totalPages={totalPages}
                  onPageChange={(nextOneBased) => show(filter, nextOneBased - 1)}
                />
              </div>
            )}
          </>
        )}
      </AdminPanel>
    </div>
  );
}
