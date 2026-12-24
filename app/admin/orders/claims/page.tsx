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
import {
  type AdminClaim,
  type ClaimFilter,
  approvableReasons,
  approveBody,
  claimItemText,
  claimQuery,
  claimReasonLabel,
  claimStatusTabs,
  claimTabHref,
  claimTypeLabel,
  emptyClaimFilter,
  exchangeShipmentError,
  filterClaims,
  paginateClaims,
  parseClaimQuery,
  rejectReasonError,
  serverTime,
} from "@/lib/claims";
import { extractApiError, orderRangeText } from "@/lib/orders";

const won = (n: number | null) => (n === null ? "-" : `${n.toLocaleString("ko-KR")}원`);

type ShipForm = { carrier: string; trackingNumber: string };
type ToastState = { variant: "success" | "warning" | "danger"; message: string };
type ApproveTarget = { claim: AdminClaim; chosenReason: string };

function SearchIcon() {
  return (
    <svg width={40} height={40} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} aria-hidden="true">
      <circle cx="11" cy="11" r="7" />
      <path d="m21 21-4.3-4.3M8 11h6" />
    </svg>
  );
}

function ClaimsLoadingFallback() {
  return (
    <div>
      <AdminPageHeader title="취소·반품 신청" />
      <AdminPanel flush>
        <div className="admin-panel-body admin-stack" role="status" aria-label="신청 목록을 불러오는 중">
          {[0, 1, 2, 3].map((i) => (
            <SkeletonBlock key={i} className="skeleton-line" />
          ))}
        </div>
      </AdminPanel>
    </div>
  );
}

/** 교환 운송장 입력 → 교환 완료(gateway#320). */
function ExchangeShipForm({
  claimId,
  form,
  onChange,
  busy,
  onSubmit,
}: Readonly<{
  claimId: number;
  form: ShipForm;
  onChange: (f: ShipForm) => void;
  busy: boolean;
  onSubmit: () => void;
}>) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 6, minWidth: 180 }}>
      <input
        className="input"
        aria-label={`신청 ${claimId} 교환 택배사`}
        placeholder="택배사"
        maxLength={50}
        value={form.carrier}
        onChange={(e) => onChange({ ...form, carrier: e.target.value })}
      />
      <input
        className="input"
        aria-label={`신청 ${claimId} 교환 운송장`}
        placeholder="운송장 번호"
        maxLength={50}
        value={form.trackingNumber}
        onChange={(e) => onChange({ ...form, trackingNumber: e.target.value })}
      />
      <Button type="button" variant="primary" disabled={busy} onClick={onSubmit}>
        교환 발송 등록
      </Button>
    </div>
  );
}

/** 처리된 신청의 결과 칸 — 완료면 환불 내역 또는 교환 운송장, 반려면 사유. */
function DecidedResult({ claim: c }: Readonly<{ claim: AdminClaim }>) {
  if (c.status === "REJECTED") return <div>반려: {c.rejectReason}</div>;
  if (c.type === "EXCHANGE") {
    return (
      <div>
        교환 발송 · {c.exchangeCarrier} {c.exchangeTrackingNumber}
      </div>
    );
  }
  return (
    <div>
      환불 {won(c.refundAmount)}
      <div className="admin-sub">
        상품 {won(c.itemAmount)} · 할인 몫 -{won(c.discountShare)} · 배송비 {won(c.shippingRefund)} · 반품 배송비 -{won(c.returnShippingFee)}
      </div>
    </div>
  );
}

/** 승인된 교환(발송 대기)이면 운송장 입력을, 그 밖에는 처리 결과를 보여 준다. */
function DecidedOrShip({ claim, children }: Readonly<{ claim: AdminClaim; children: React.ReactNode }>) {
  if (claim.status === "APPROVED") return <>{children}</>;
  return <DecidedResult claim={claim} />;
}

/**
 * 고객 취소·반품 신청 검토 화면.
 *
 * 주문 목록과 같은 틀(상태 탭 → 검색 → 표 → 쪽수)을 쓰며, 검색어와 쪽수를 주소창에 유지한다.
 * 승인 확인은 브라우저 `confirm` 대신 신청 정보와 되돌릴 수 없다는 안내를 담은 `Dialog` 로 처리한다.
 *
 * @author leedohyun
 * @since 2026-12-24
 * @see {@link https://github.com/lee-dohyun/admin.front/issues/123}
 * @see {@link https://github.com/lee-dohyun/gateway/issues/320}
 */
export default function AdminClaimsPage() {
  // useSearchParams 는 정적 렌더링에서 Suspense 경계가 있어야 빌드된다.
  return (
    <Suspense fallback={<ClaimsLoadingFallback />}>
      <AdminClaims />
    </Suspense>
  );
}

function AdminClaims() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const filter = parseClaimQuery(searchParams);
  const query = claimQuery(filter);

  const [draftState, setDraftState] = useState<{ query: string; value: string }>({ query, value: filter.q });
  const draftQ = draftState.query === query ? draftState.value : filter.q;
  const setDraftQ = (value: string) => setDraftState({ query, value });

  const [result, setResult] = useState<{ status: string; claims: AdminClaim[] | null; loadError: string } | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [reasonChoice, setReasonChoice] = useState<Record<number, string>>({});
  const [rejectReason, setRejectReason] = useState<Record<number, string>>({});
  const [shipForm, setShipForm] = useState<Record<number, ShipForm>>({});
  const [busy, setBusy] = useState<number | null>(null);
  const [actionError, setActionError] = useState("");
  const [approveTarget, setApproveTarget] = useState<ApproveTarget | null>(null);
  const [approveError, setApproveError] = useState("");
  const [toast, setToast] = useState<ToastState | null>(null);

  const loading = result?.status !== filter.status;
  const allClaims = loading ? [] : (result?.claims ?? []);
  const loadError = loading ? "" : (result?.loadError ?? "");

  const filtered = filterClaims(allClaims, filter.q);
  const paged = paginateClaims(filtered, filter.page);

  useEffect(() => {
    let active = true;
    fetch(`/api/admin/orders/claims?status=${encodeURIComponent(filter.status)}`)
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error(String(res.status)))))
      .then((data: AdminClaim[]) => {
        if (active) setResult({ status: filter.status, claims: data, loadError: "" });
      })
      .catch((e: Error) => {
        if (active) {
          setResult({
            status: filter.status,
            claims: null,
            loadError: `신청 목록을 불러오지 못했습니다 (${e.message}).`,
          });
        }
      });
    return () => {
      active = false;
    };
  }, [filter.status, reloadKey]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 4000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const navigate = (nextFilter: ClaimFilter) => {
    const next = claimQuery(nextFilter);
    router.replace(next ? `/admin/orders/claims?${next}` : "/admin/orders/claims");
  };
  const reload = () => setReloadKey((k) => k + 1);

  const search = (e: React.FormEvent) => {
    e.preventDefault();
    setActionError("");
    navigate({ ...filter, q: draftQ, page: 0 });
  };

  const reset = () => {
    setActionError("");
    setDraftQ("");
    navigate(emptyClaimFilter);
  };

  const goPage = (zeroBasedPage: number) => {
    navigate({ ...filter, page: zeroBasedPage });
  };

  const openApproveDialog = (claim: AdminClaim) => {
    const chosenReason = reasonChoice[claim.id] ?? claim.reasonType;
    setActionError("");
    setApproveError("");
    setApproveTarget({ claim, chosenReason });
  };

  const closeApproveDialog = () => {
    if (busy !== null) return;
    setApproveTarget(null);
    setApproveError("");
  };

  const confirmApprove = async () => {
    if (!approveTarget || busy !== null) return;
    const { claim, chosenReason } = approveTarget;
    const body = approveBody(claim.reasonType, chosenReason);
    setBusy(claim.id);
    setApproveError("");
    try {
      const res = await fetch(`/api/admin/orders/claims/${claim.id}/approve`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body,
      });
      if (!res.ok) {
        const message = await extractApiError(res, `처리하지 못했습니다 (${res.status}).`);
        setApproveError(message);
        return;
      }
      setApproveTarget(null);
      setToast({
        variant: "success",
        message:
          claim.type === "EXCHANGE"
            ? `신청 #${claim.id} 교환을 승인했습니다.`
            : `신청 #${claim.id}을(를) 승인했습니다.`,
      });
      reload();
    } catch {
      setApproveError("네트워크 오류로 승인하지 못했습니다.");
    } finally {
      setBusy(null);
    }
  };

  const reject = async (claim: AdminClaim) => {
    const reason = rejectReason[claim.id] ?? "";
    const invalid = rejectReasonError(reason);
    if (invalid) {
      setActionError(invalid);
      return;
    }
    setBusy(claim.id);
    setActionError("");
    try {
      const res = await fetch(`/api/admin/orders/claims/${claim.id}/reject`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: reason.trim() }),
      });
      if (!res.ok) {
        const message = await extractApiError(res, `처리하지 못했습니다 (${res.status}).`);
        setActionError(message);
        return;
      }
      setToast({ variant: "success", message: `신청 #${claim.id}을(를) 반려했습니다.` });
      reload();
    } catch {
      setActionError("네트워크 오류로 반려하지 못했습니다.");
    } finally {
      setBusy(null);
    }
  };

  // 교환 승인 뒤 새 상품을 보냈을 때 운송장을 남긴다 → 교환 완료.
  const shipExchange = async (claim: AdminClaim) => {
    const form = shipForm[claim.id] ?? { carrier: "", trackingNumber: "" };
    const invalid = exchangeShipmentError(form.carrier, form.trackingNumber);
    if (invalid) {
      setActionError(invalid);
      return;
    }
    setBusy(claim.id);
    setActionError("");
    try {
      const res = await fetch(`/api/admin/orders/claims/${claim.id}/exchange-shipment`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ carrier: form.carrier.trim(), trackingNumber: form.trackingNumber.trim() }),
      });
      if (!res.ok) {
        const message = await extractApiError(res, `처리하지 못했습니다 (${res.status}).`);
        setActionError(message);
        return;
      }
      setToast({ variant: "success", message: `신청 #${claim.id} 교환 발송을 등록했습니다.` });
      reload();
    } catch {
      setActionError("네트워크 오류로 교환 발송을 등록하지 못했습니다.");
    } finally {
      setBusy(null);
    }
  };

  const tabs = claimStatusTabs.map((t) => ({
    label: t.label,
    href: claimTabHref(filter, t.status),
    count: !loading && !loadError && t.status === filter.status ? filtered.length : undefined,
  }));
  const currentTabHref = claimTabHref(filter, filter.status);
  const approveActionLabel = approveTarget?.claim.type === "EXCHANGE" ? "승인(교환)" : "승인(환불)";
  const approveConfirmLabel = busy !== null ? "처리 중…" : approveActionLabel;
  const approveWhat =
    approveTarget?.claim.type === "EXCHANGE"
      ? "교환 옵션 재고를 빼고 회수 상품 재고를 되돌립니다."
      : "바로 환불되고 재고가 돌아옵니다. 되돌릴 수 없습니다.";

  return (
    <div>
      <AdminPageHeader
        title="취소·반품 신청"
        actions={
          <Link href="/admin/orders" className="btn btn-secondary">
            주문 관리
          </Link>
        }
      />

      <AdminPanel flush>
        <AdminViewTabs tabs={tabs} currentHref={currentTabHref} label="신청 상태별 보기" linkComponent={Link} />

        <form className="admin-toolbar" onSubmit={search}>
          <input
            type="search"
            className="input admin-grow"
            aria-label="신청 검색"
            placeholder="신청번호·주문번호·상품명·사유"
            value={draftQ}
            onChange={(e) => setDraftQ(e.target.value)}
          />
          <Button type="submit" disabled={loading}>
            조회
          </Button>
          <Button type="button" variant="ghost" onClick={reset} disabled={loading}>
            초기화
          </Button>
        </form>

        {actionError && (
          <p role="alert" style={{ color: "var(--color-danger)", margin: 0, padding: "0 20px 12px" }}>
            {actionError}
          </p>
        )}

        {loading && (
          <div className="admin-panel-body admin-stack" role="status" aria-label="신청 목록을 불러오는 중">
            {[0, 1, 2, 3].map((i) => (
              <SkeletonBlock key={i} className="skeleton-line" />
            ))}
          </div>
        )}

        {!loading && loadError && (
          <EmptyState
            icon={<SearchIcon />}
            title="신청 목록을 불러오지 못했습니다"
            description={`${loadError} 잠시 뒤 다시 시도해 주세요.`}
            action={
              <Button type="button" onClick={reload}>
                다시 시도
              </Button>
            }
          />
        )}

        {!loading && !loadError && paged.content.length === 0 && (
          <EmptyState
            icon={<SearchIcon />}
            title={filter.q.trim() ? "조건에 맞는 신청이 없습니다" : "신청이 없습니다"}
            description={filter.q.trim() ? "검색어를 바꿔 보거나 초기화해 보세요." : "현재 상태에 해당하는 신청이 없습니다."}
            action={
              filter.q.trim() ? (
                <Button type="button" onClick={reset}>
                  조건 초기화
                </Button>
              ) : undefined
            }
          />
        )}

        {!loading && !loadError && paged.content.length > 0 && (
          <>
            <Table className="admin-table">
              <thead>
                <tr>
                  <th>신청</th>
                  <th>주문</th>
                  <th>유형·사유</th>
                  <th>상품</th>
                  <th>신청일</th>
                  <th>{filter.status === "REQUESTED" || filter.status === "APPROVED" ? "처리" : "결과"}</th>
                </tr>
              </thead>
              <tbody>
                {paged.content.map((c) => (
                  <tr key={c.id}>
                    <td>#{c.id}</td>
                    <td>
                      <Link href={`/admin/orders/${c.orderId}`} style={{ textDecoration: "underline" }}>
                        #{c.orderId}
                      </Link>
                    </td>
                    <td>
                      <Tag variant="neutral">{claimTypeLabel[c.type] ?? c.type}</Tag>{" "}
                      {c.type !== "CANCEL" && (claimReasonLabel[c.reasonType] ?? c.reasonType)}
                      {c.reasonDetail && <div className="admin-sub">{c.reasonDetail}</div>}
                    </td>
                    <td>{c.items.map(claimItemText).join(", ")}</td>
                    <td>{serverTime(c.createdAt).toLocaleString("ko-KR")}</td>
                    <td>
                      {c.status === "REQUESTED" ? (
                        <div style={{ display: "flex", flexDirection: "column", gap: 6, minWidth: 200 }}>
                          <label style={{ display: "flex", alignItems: "center", gap: 6 }}>
                            <span>승인 사유</span>
                            <select
                              className="input"
                              aria-label={`신청 ${c.id} 승인 사유`}
                              value={reasonChoice[c.id] ?? c.reasonType}
                              onChange={(e) => setReasonChoice({ ...reasonChoice, [c.id]: e.target.value })}
                            >
                              {approvableReasons(c.type).map((k) => (
                                <option key={k} value={k}>
                                  {claimReasonLabel[k]}
                                </option>
                              ))}
                            </select>
                          </label>
                          <Button type="button" variant="primary" disabled={busy === c.id} onClick={() => openApproveDialog(c)}>
                            {c.type === "EXCHANGE" ? "승인(교환)" : "승인(환불)"}
                          </Button>
                          <input
                            className="input"
                            aria-label={`신청 ${c.id} 반려 사유`}
                            placeholder="반려 사유(고객에게 보임)"
                            maxLength={300}
                            value={rejectReason[c.id] ?? ""}
                            onChange={(e) => setRejectReason({ ...rejectReason, [c.id]: e.target.value })}
                          />
                          <Button type="button" disabled={busy === c.id} onClick={() => void reject(c)}>
                            반려
                          </Button>
                        </div>
                      ) : (
                        <DecidedOrShip claim={c}>
                          <ExchangeShipForm
                            claimId={c.id}
                            form={shipForm[c.id] ?? { carrier: "", trackingNumber: "" }}
                            onChange={(form) => setShipForm({ ...shipForm, [c.id]: form })}
                            busy={busy === c.id}
                            onSubmit={() => void shipExchange(c)}
                          />
                        </DecidedOrShip>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </Table>

            <div className="admin-list-foot">
              <span>{orderRangeText(paged)}</span>
              {paged.totalPages > 1 && (
                <Pagination page={paged.page + 1} totalPages={paged.totalPages} onPageChange={(p) => goPage(p - 1)} />
              )}
            </div>
          </>
        )}
      </AdminPanel>

      {approveTarget && (
        <Dialog
          title={approveTarget.claim.type === "EXCHANGE" ? "교환 승인 확인" : "반품 승인 확인"}
          onClose={closeApproveDialog}
          actions={
            <>
              <Button type="button" onClick={closeApproveDialog} disabled={busy !== null}>
                닫기
              </Button>
              <Button type="button" variant="primary" disabled={busy !== null} onClick={() => void confirmApprove()}>
                {approveConfirmLabel}
              </Button>
            </>
          }
        >
          <div className="admin-stack">
            <dl className="admin-fields">
              <dt>신청번호</dt>
              <dd>#{approveTarget.claim.id}</dd>
              <dt>주문번호</dt>
              <dd>#{approveTarget.claim.orderId}</dd>
              <dt>유형</dt>
              <dd>{claimTypeLabel[approveTarget.claim.type] ?? approveTarget.claim.type}</dd>
              <dt>상품</dt>
              <dd>{approveTarget.claim.items.map(claimItemText).join(", ")}</dd>
              <dt>승인 사유</dt>
              <dd>{claimReasonLabel[approveTarget.chosenReason] ?? approveTarget.chosenReason}</dd>
            </dl>
            <p style={{ margin: 0, color: "var(--color-danger)" }}>{approveWhat}</p>
            {approveError && (
              <p role="alert" style={{ margin: 0, color: "var(--color-danger)" }}>
                {approveError}
              </p>
            )}
          </div>
        </Dialog>
      )}

      {toast && <Toast variant={toast.variant}>{toast.message}</Toast>}
    </div>
  );
}
