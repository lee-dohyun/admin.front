"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  AdminBulkBar,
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
import { serverTime } from "@/lib/claims";
import {
  type AdminOrderPage,
  type BulkShipmentResult,
  type OrderFilter,
  type ShipmentTarget,
  canMarkDelivered,
  canRegisterShipment,
  emptyFilter,
  extractApiError,
  filterError,
  orderQuery,
  orderRangeText,
  orderStatusLabel,
  orderStatusTabs,
  orderStatusVariant,
  orderTabHref,
  parseOrderQuery,
  toOrderPage,
  won,
} from "@/lib/orders";
import { ShipmentDialog } from "./shipment-dialog";

type ToastState = { variant: "success" | "warning" | "danger"; message: string };

function SearchIcon() {
  return (
    <svg width={40} height={40} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} aria-hidden="true">
      <circle cx="11" cy="11" r="7" />
      <path d="m21 21-4.3-4.3M8 11h6" />
    </svg>
  );
}

function OrdersLoadingFallback() {
  return (
    <div>
      <AdminPageHeader title="주문 관리" />
      <AdminPanel flush>
        <div className="admin-panel-body admin-stack" role="status" aria-label="주문을 불러오는 중">
          {[0, 1, 2, 3, 4].map((i) => (
            <SkeletonBlock key={i} className="skeleton-line" />
          ))}
        </div>
      </AdminPanel>
    </div>
  );
}

/**
 * 관리자 주문 목록 화면.
 *
 * 상태 탭 → 검색 → 표 → 쪽수 순서를 따르며, 모든 검색 조건을 주소창(`?status=&from=&to=&q=&page=`)에
 * 보관해 `Ctrl+K` 빠른 이동이나 새로고침·뒤로 가기 뒤에도 같은 목록을 즉시 복원한다.
 * 표 안의 운송장 입력칸을 없애고 단건·일괄 공용 운송장 등록 창으로 옮겼다.
 *
 * @author leedohyun
 * @since 2026-12-24
 * @see {@link https://github.com/lee-dohyun/admin.front/issues/123}
 */
export default function AdminOrdersPage() {
  // useSearchParams 는 정적 렌더링에서 Suspense 경계가 있어야 빌드된다.
  return (
    <Suspense fallback={<OrdersLoadingFallback />}>
      <AdminOrders />
    </Suspense>
  );
}

function AdminOrders() {
  const router = useRouter();
  const searchParams = useSearchParams();
  // 검색 조건의 원본은 주소창이다 — 상세에서 뒤로 오거나 Ctrl+K 로 이동하거나 새로고침해도 같은 목록이 보인다.
  const filter = parseOrderQuery(searchParams);
  const query = orderQuery(filter);

  // 주소창이 바뀔 때 입력창 값과 선택 상태를 같은 렌더에서 동기화해 effect 기반 상태 재설정과 깜빡임을 피한다.
  const [draftState, setDraftState] = useState<{ query: string; value: OrderFilter }>({ query, value: filter });
  const draft = draftState.query === query ? draftState.value : filter;
  const setDraft = (next: OrderFilter) => setDraftState({ query, value: next });

  const [selectionState, setSelectionState] = useState<{ query: string; ids: number[] }>({ query, ids: [] });
  const selectedIds = selectionState.query === query ? selectionState.ids : [];
  const setSelectedIds = (next: number[] | ((prev: number[]) => number[])) =>
    setSelectionState((prev) => {
      const current = prev.query === query ? prev.ids : [];
      return { query, ids: typeof next === "function" ? next(current) : next };
    });

  const [result, setResult] = useState<{ query: string; page: AdminOrderPage | null; loadError: string } | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [formError, setFormError] = useState("");
  const [busyOrderId, setBusyOrderId] = useState<number | null>(null);
  const [shipmentTargets, setShipmentTargets] = useState<ShipmentTarget[] | null>(null);
  const [toast, setToast] = useState<ToastState | null>(null);

  const loading = result?.query !== query;
  const page = loading ? null : (result?.page ?? null);
  const loadError = loading ? "" : (result?.loadError ?? "");
  const orders = page?.content ?? [];
  const shippableOrders = orders.filter((o) => canRegisterShipment(o.status));
  const shippableIds = shippableOrders.map((o) => o.id);
  const allShippableSelected = shippableIds.length > 0 && shippableIds.every((id) => selectedIds.includes(id));

  useEffect(() => {
    let active = true;
    const url = query ? `/api/admin/orders?${query}` : "/api/admin/orders";
    fetch(url)
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error(String(res.status)))))
      .then((data) => {
        if (active) setResult({ query, page: toOrderPage(data), loadError: "" });
      })
      .catch((e: Error) => {
        if (active) {
          setResult({ query, page: null, loadError: `주문 목록을 불러오지 못했습니다 (${e.message}).` });
        }
      });
    return () => {
      active = false;
    };
  }, [query, reloadKey]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 4000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const navigate = (f: OrderFilter) => {
    const next = orderQuery(f);
    router.replace(next ? `/admin/orders?${next}` : "/admin/orders");
  };
  const reload = () => setReloadKey((k) => k + 1);

  const search = (e: React.FormEvent) => {
    e.preventDefault();
    const next = { ...draft, status: filter.status, page: 0 };
    const message = filterError(next);
    setFormError(message ?? "");
    if (!message) {
      setSelectedIds([]);
      navigate(next);
    }
  };

  const reset = () => {
    setFormError("");
    setSelectedIds([]);
    setDraft(emptyFilter);
    navigate(emptyFilter);
  };

  const goPage = (zeroBasedPage: number) => {
    setSelectedIds([]);
    navigate({ ...filter, page: zeroBasedPage });
  };

  const toggleSelect = (orderId: number) => {
    setSelectedIds((prev) => (prev.includes(orderId) ? prev.filter((id) => id !== orderId) : [...prev, orderId]));
  };

  const toggleSelectAll = () => {
    setSelectedIds(allShippableSelected ? [] : [...shippableIds]);
  };

  const openSingleShipment = (orderId: number, ordererName: string) => {
    setShipmentTargets([{ orderId, ordererName }]);
  };

  const openBulkShipment = () => {
    const targets = shippableOrders
      .filter((o) => selectedIds.includes(o.id))
      .map((o) => ({ orderId: o.id, ordererName: o.ordererName }));
    if (targets.length > 0) setShipmentTargets(targets);
  };

  const handleShipmentSubmitted = (bulkResult: BulkShipmentResult) => {
    const succeededSet = new Set(bulkResult.succeededIds);
    const failedIds = bulkResult.failed.map((f) => f.orderId);

    if (bulkResult.succeededIds.length > 0) {
      reload();
      setSelectedIds((prev) => prev.filter((id) => !succeededSet.has(id) && (failedIds.length === 0 || failedIds.includes(id))));
      if (bulkResult.failed.length > 0) {
        setToast({
          variant: "warning",
          message: `운송장 ${bulkResult.succeededIds.length}건 등록, ${bulkResult.failed.length}건 실패`,
        });
      } else {
        setToast({
          variant: "success",
          message:
            bulkResult.succeededIds.length === 1
              ? `주문 #${bulkResult.succeededIds[0]} 운송장을 등록했습니다.`
              : `운송장 ${bulkResult.succeededIds.length}건을 등록했습니다.`,
        });
      }
      return;
    }

    if (failedIds.length > 0) {
      setSelectedIds((prev) => (prev.length > 0 ? prev.filter((id) => failedIds.includes(id)) : prev));
    }
  };

  const markDelivered = async (orderId: number) => {
    setFormError("");
    setBusyOrderId(orderId);
    try {
      const res = await fetch(`/api/admin/orders/${orderId}/shipment/deliver`, { method: "PUT" });
      if (res.ok) {
        setToast({ variant: "success", message: `주문 #${orderId}을(를) 배송완료로 처리했습니다.` });
        reload();
      } else {
        const message = await extractApiError(res, `배송완료 처리에 실패했습니다 (주문 #${orderId}).`);
        setFormError(message);
      }
    } catch {
      setFormError(`네트워크 오류로 배송완료 처리에 실패했습니다 (주문 #${orderId}).`);
    } finally {
      setBusyOrderId(null);
    }
  };

  const tabs = orderStatusTabs.map((tab) => ({
    label: tab.label,
    href: orderTabHref(filter, tab.status),
    count: !loading && !loadError && page && tab.status === filter.status ? page.totalElements : undefined,
  }));
  const currentTabHref = orderTabHref(filter, filter.status);
  const detailHref = (id: number) => (query ? `/admin/orders/${id}?back=${encodeURIComponent(query)}` : `/admin/orders/${id}`);

  return (
    <div>
      <AdminPageHeader
        title="주문 관리"
        actions={
          <Link href="/admin/orders/claims" className="btn btn-secondary">
            취소·반품 신청
          </Link>
        }
      />

      <AdminPanel flush>
        <AdminViewTabs tabs={tabs} currentHref={currentTabHref} label="주문 상태별 보기" linkComponent={Link} />

        {selectedIds.length > 0 ? (
          <AdminBulkBar count={selectedIds.length} onClear={() => setSelectedIds([])}>
            <Button type="button" variant="primary" onClick={openBulkShipment}>
              운송장 등록
            </Button>
          </AdminBulkBar>
        ) : (
          <form className="admin-toolbar" onSubmit={search}>
            <input
              type="search"
              className="input admin-grow"
              aria-label="주문 검색"
              placeholder="주문번호·주문자 이름·연락처·이메일"
              value={draft.q}
              onChange={(e) => setDraft({ ...draft, q: e.target.value })}
            />
            <input
              type="date"
              className="input"
              aria-label="주문일 시작"
              value={draft.from}
              onChange={(e) => setDraft({ ...draft, from: e.target.value })}
            />
            <span aria-hidden="true">–</span>
            <input
              type="date"
              className="input"
              aria-label="주문일 끝"
              value={draft.to}
              onChange={(e) => setDraft({ ...draft, to: e.target.value })}
            />
            <Button type="submit" disabled={loading}>
              조회
            </Button>
            <Button type="button" variant="ghost" onClick={reset} disabled={loading}>
              초기화
            </Button>
          </form>
        )}

        {formError && (
          <p role="alert" style={{ color: "var(--color-danger)", margin: 0, padding: "0 20px 12px" }}>
            {formError}
          </p>
        )}

        {loading && (
          <div className="admin-panel-body admin-stack" role="status" aria-label="주문을 불러오는 중">
            {[0, 1, 2, 3, 4].map((i) => (
              <SkeletonBlock key={i} className="skeleton-line" />
            ))}
          </div>
        )}

        {!loading && loadError && (
          <EmptyState
            icon={<SearchIcon />}
            title="주문을 불러오지 못했습니다"
            description={`${loadError} 입력한 조건은 그대로 남아 있습니다.`}
            action={
              <Button type="button" onClick={reload}>
                다시 시도
              </Button>
            }
          />
        )}

        {!loading && !loadError && page && orders.length === 0 && (
          <EmptyState
            icon={<SearchIcon />}
            title="조건에 맞는 주문이 없습니다"
            description="기간이나 검색어를 바꿔 보세요."
            action={
              <Button type="button" onClick={reset}>
                조건 초기화
              </Button>
            }
          />
        )}

        {!loading && !loadError && page && orders.length > 0 && (
          <>
            <Table className="admin-table table-cards order-cards" role="table">
              <thead role="rowgroup">
                <tr role="row">
                  <th role="columnheader" className="card-head">
                    <label className="card-select-all">
                      <input
                        type="checkbox"
                        aria-label="출고 대기 주문 모두 선택"
                        checked={allShippableSelected}
                        disabled={shippableIds.length === 0}
                        onChange={toggleSelectAll}
                      />
                      <span>출고 대기 주문 모두 선택</span>
                    </label>
                  </th>
                  <th role="columnheader">주문번호</th>
                  <th role="columnheader">주문일시</th>
                  <th role="columnheader">주문자</th>
                  <th role="columnheader" className="num">상품수</th>
                  <th role="columnheader" className="num">금액</th>
                  <th role="columnheader">상태</th>
                  <th role="columnheader">다음 작업</th>
                </tr>
              </thead>
              <tbody role="rowgroup">
                {orders.map((o) => {
                  const shippable = canRegisterShipment(o.status);
                  const deliverable = canMarkDelivered(o.status);
                  const selected = selectedIds.includes(o.id);
                  return (
                    <tr role="row" key={o.id} aria-selected={selected}>
                      <td role="cell" className="cell-select">
                        <input
                          type="checkbox"
                          aria-label={`주문 ${o.id} 선택`}
                          disabled={!shippable}
                          checked={selected}
                          onChange={() => toggleSelect(o.id)}
                        />
                      </td>
                      <td role="cell" className="cell-id">
                        <Link href={detailHref(o.id)} style={{ textDecoration: "underline" }}>
                          #{o.id}
                        </Link>
                      </td>
                      <td role="cell" className="cell-date">{serverTime(o.createdAt).toLocaleString("ko-KR")}</td>
                      <td role="cell" className="cell-orderer">
                        {o.ordererName} ({o.ordererPhone})
                        <span className="admin-sub">{o.customerEmail ?? "게스트"}</span>
                      </td>
                      <td role="cell" className="num cell-count" data-label="상품수">{o.itemCount}</td>
                      <td role="cell" className="num cell-price">{won(o.totalPrice)}</td>
                      <td role="cell" className="cell-status">
                        <Tag variant={orderStatusVariant[o.status] ?? "neutral"}>
                          {orderStatusLabel[o.status] ?? o.status}
                        </Tag>
                      </td>
                      <td role="cell" className="cell-action">
                        {shippable && (
                          <Button type="button" onClick={() => openSingleShipment(o.id, o.ordererName)}>
                            운송장 등록
                          </Button>
                        )}
                        {deliverable && (
                          <Button
                            type="button"
                            disabled={busyOrderId === o.id}
                            onClick={() => void markDelivered(o.id)}
                          >
                            {busyOrderId === o.id ? "처리 중…" : "배송완료 처리"}
                          </Button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </Table>

            <div className="admin-list-foot">
              <span>{orderRangeText(page)}</span>
              {page.totalPages > 1 && (
                <Pagination page={page.page + 1} totalPages={page.totalPages} onPageChange={(p) => goPage(p - 1)} />
              )}
            </div>
          </>
        )}
      </AdminPanel>

      {shipmentTargets && (
        <ShipmentDialog
          targets={shipmentTargets}
          onClose={() => setShipmentTargets(null)}
          onSubmitted={handleShipmentSubmitted}
        />
      )}

      {toast && <Toast variant={toast.variant}>{toast.message}</Toast>}
    </div>
  );
}
