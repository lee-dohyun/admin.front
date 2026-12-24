"use client";

import { Suspense, useEffect, useState } from "react";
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
  Tag,
  Toast,
} from "@posselect/ui";
import {
  BUSINESS_INQUIRY_STATUSES,
  BUSINESS_INQUIRY_STATUS_LABEL,
  BUSINESS_INQUIRY_TYPES,
  BUSINESS_INQUIRY_TYPE_LABEL,
  isBusinessInquiryStatus,
  isBusinessInquiryType,
  type BusinessInquiry,
  type BusinessInquiryStatus,
  type BusinessInquiryType,
} from "@/lib/business-inquiries";
import { DEFAULT_PAGE_SIZE } from "@/lib/inquiries";

type FetchState = {
  key: string;
  items: BusinessInquiry[];
  totalCount: number;
  error: string;
};

function parseType(raw: string | null): "" | BusinessInquiryType {
  return raw && isBusinessInquiryType(raw) ? raw : "";
}

function parseStatus(raw: string | null): "" | BusinessInquiryStatus {
  return raw && isBusinessInquiryStatus(raw) ? raw : "";
}

function parsePage(raw: string | null): number {
  if (!raw || !/^\d+$/.test(raw)) return 0;
  const n = Number(raw);
  return Number.isSafeInteger(n) && n >= 0 ? n : 0;
}

function buildHref(
  type: "" | BusinessInquiryType,
  status: "" | BusinessInquiryStatus,
  page: number,
): string {
  const sp = new URLSearchParams();
  if (type) sp.set("type", type);
  if (status) sp.set("status", status);
  if (page > 0) sp.set("page", String(page));
  const qs = sp.toString();
  return qs ? `/admin/business-inquiries?${qs}` : "/admin/business-inquiries";
}

function EmptyMailIcon() {
  return (
    <svg width={36} height={36} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} aria-hidden="true">
      <path d="M3 5h18v14H3zM3 6l9 7 9-7" />
    </svg>
  );
}

function BusinessInquiriesFallback() {
  return (
    <div>
      <AdminPageHeader
        title="입점·광고 문의"
        description="쇼핑몰 입점·광고 문의 화면에서 접수된 문의를 조회하고 처리 상태를 바꿉니다."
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

/** 비로그인 방문자가 www.posselect.com/partners·/ads 에 남긴 문의의 조회·처리 상태 관리(gateway#412). */
export default function AdminBusinessInquiriesPage() {
  return (
    <Suspense fallback={<BusinessInquiriesFallback />}>
      <AdminBusinessInquiriesContent />
    </Suspense>
  );
}

function AdminBusinessInquiriesContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const type = parseType(searchParams.get("type"));
  const status = parseStatus(searchParams.get("status"));
  const page = parsePage(searchParams.get("page"));

  const [reloadKey, setReloadKey] = useState(0);
  const [result, setResult] = useState<FetchState | null>(null);
  const [actionError, setActionError] = useState("");
  const [toastMessage, setToastMessage] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);

  const requestKey = `${type}|${status}|${page}|${reloadKey}`;
  const loading = result?.key !== requestKey;
  const inquiries = result?.key === requestKey ? result.items : [];
  const totalCount = result?.key === requestKey ? result.totalCount : 0;
  const fetchError = result?.key === requestKey ? result.error : "";

  const navigate = (
    nextType: "" | BusinessInquiryType,
    nextStatus: "" | BusinessInquiryStatus,
    nextPage: number,
  ) => {
    setActionError("");
    router.replace(buildHref(nextType, nextStatus, nextPage), { scroll: false });
  };

  useEffect(() => {
    if (!toastMessage) return;
    const timer = window.setTimeout(() => setToastMessage(""), 4000);
    return () => window.clearTimeout(timer);
  }, [toastMessage]);

  useEffect(() => {
    let stale = false;
    const qs = new URLSearchParams({ page: String(page), size: String(DEFAULT_PAGE_SIZE) });
    if (type) qs.set("type", type);
    if (status) qs.set("status", status);
    fetch(`/api/admin/business-inquiries?${qs}`, { cache: "no-store" })
      .then(async (res) => {
        if (!res.ok) {
          throw new Error(res.status === 403 ? "권한이 없습니다." : "문의 목록을 불러오지 못했습니다.");
        }
        const list = (await res.json()) as BusinessInquiry[];
        if (stale) return;
        setResult({
          key: requestKey,
          items: list,
          totalCount: Number(res.headers.get("X-Total-Count") ?? list.length),
          error: "",
        });
      })
      .catch((e: Error) => {
        if (stale) return;
        setResult({ key: requestKey, items: [], totalCount: 0, error: e.message });
      });
    return () => {
      stale = true;
    };
  }, [type, status, page, reloadKey, requestKey]);

  const changeStatus = async (inquiry: BusinessInquiry, next: BusinessInquiryStatus) => {
    setBusyId(inquiry.publicId);
    setActionError("");
    try {
      const res = await fetch(`/api/admin/business-inquiries/${inquiry.publicId}/status`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: next }),
      });
      if (!res.ok) throw new Error();
      const updated = (await res.json()) as BusinessInquiry;
      setResult((prev) =>
        prev && prev.key === requestKey
          ? {
              ...prev,
              items: prev.items.map((i) => (i.publicId === updated.publicId ? updated : i)),
            }
          : prev,
      );
      setToastMessage(`${updated.companyName} 처리 상태를 「${BUSINESS_INQUIRY_STATUS_LABEL[updated.status]}」로 바꿨습니다.`);
    } catch {
      setActionError("처리 상태를 바꾸지 못했습니다.");
    } finally {
      setBusyId(null);
    }
  };

  const totalPages = Math.max(1, Math.ceil(totalCount / DEFAULT_PAGE_SIZE));
  const tabs = [
    { label: "전체", href: buildHref(type, "", 0) },
    ...BUSINESS_INQUIRY_STATUSES.map((s) => ({
      label: BUSINESS_INQUIRY_STATUS_LABEL[s],
      href: buildHref(type, s, 0),
    })),
  ];
  const currentTabHref = buildHref(type, status, 0);
  const hasFilter = Boolean(type || status);

  return (
    <div>
      <AdminPageHeader
        title="입점·광고 문의"
        description="쇼핑몰 입점·광고 문의 화면에서 접수된 문의를 조회하고 처리 상태를 바꿉니다."
      />

      {actionError && (
        <p role="alert" className="mb-3 text-sm" style={{ color: "var(--color-danger)" }}>
          {actionError}
        </p>
      )}

      <AdminPanel flush>
        <AdminViewTabs
          tabs={tabs}
          currentHref={currentTabHref}
          label="문의 상태별 보기"
          linkComponent={Link}
        />

        <div className="admin-toolbar">
          <label className="inline-flex items-center gap-2 text-sm">
            <span>종류</span>
            <select
              className="input"
              value={type}
              onChange={(e) => navigate(e.target.value as "" | BusinessInquiryType, status, 0)}
            >
              <option value="">전체</option>
              {BUSINESS_INQUIRY_TYPES.map((t) => (
                <option key={t} value={t}>
                  {BUSINESS_INQUIRY_TYPE_LABEL[t]}
                </option>
              ))}
            </select>
          </label>
          {hasFilter && (
            <Button type="button" variant="ghost" onClick={() => navigate("", "", 0)}>
              초기화
            </Button>
          )}
          {!loading && !fetchError && (
            <span className="text-sm text-muted" style={{ marginLeft: "auto", whiteSpace: "nowrap" }}>
              총 {totalCount.toLocaleString("ko-KR")}건
            </span>
          )}
        </div>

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
              <Button type="button" variant="secondary" onClick={() => setReloadKey((k) => k + 1)}>
                다시 시도
              </Button>
            </div>
          </div>
        )}

        {!loading && !fetchError && inquiries.length === 0 && (
          <div className="admin-panel-body">
            <EmptyState
              icon={<EmptyMailIcon />}
              title="조건에 맞는 문의가 없습니다"
              description="상태 탭이나 종류 필터를 바꿔 다시 확인해 보세요."
            />
          </div>
        )}

        {!loading && !fetchError && inquiries.length > 0 && (
          <>
            <Table className="admin-table">
              <thead>
                <tr>
                  <th>접수일</th>
                  <th>종류</th>
                  <th>회사 / 담당자</th>
                  <th>문의 내용</th>
                  <th>처리 상태</th>
                </tr>
              </thead>
              <tbody>
                {inquiries.map((inq) => (
                  <tr key={inq.publicId}>
                    <td>{new Date(inq.createdAt).toLocaleString("ko-KR")}</td>
                    <td>
                      <Tag variant="neutral">{BUSINESS_INQUIRY_TYPE_LABEL[inq.type]}</Tag>
                    </td>
                    <td style={{ minWidth: 180, whiteSpace: "normal", wordBreak: "break-word" }}>
                      <div className="font-semibold">{inq.companyName}</div>
                      <span className="admin-sub">{inq.contactName}</span>
                      <span className="admin-sub">{inq.phone}</span>
                      <span className="admin-sub">{inq.email}</span>
                    </td>
                    <td style={{ maxWidth: 420, whiteSpace: "pre-wrap", wordBreak: "break-word" }}>
                      {inq.content}
                      <span className="admin-sub mt-2">접수 번호 {inq.publicId}</span>
                    </td>
                    <td>
                      <select
                        className="input"
                        aria-label={`${inq.companyName} 처리 상태`}
                        value={inq.status}
                        disabled={busyId !== null}
                        onChange={(e) => changeStatus(inq, e.target.value as BusinessInquiryStatus)}
                      >
                        {BUSINESS_INQUIRY_STATUSES.map((s) => (
                          <option key={s} value={s}>
                            {BUSINESS_INQUIRY_STATUS_LABEL[s]}
                          </option>
                        ))}
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </Table>

            <div className="admin-list-foot">
              <span className="text-sm" style={{ fontVariantNumeric: "tabular-nums" }}>
                {page + 1} / {totalPages}
              </span>
              <Pagination
                page={page + 1}
                totalPages={totalPages}
                onPageChange={(nextOneBased) => navigate(type, status, nextOneBased - 1)}
              />
            </div>
          </>
        )}
      </AdminPanel>

      {toastMessage && <Toast variant="success">{toastMessage}</Toast>}
    </div>
  );
}
