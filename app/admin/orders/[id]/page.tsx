"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import {
  AdminColumns,
  AdminPageHeader,
  AdminPanel,
  Button,
  Dialog,
  EmptyState,
  Field,
  SkeletonBlock,
  Table,
  Tag,
  Textarea,
  Timeline,
  Toast,
  type TimelineStep,
} from "@posselect/ui";
import { claimItemText, claimReasonLabel, claimTypeLabel, serverTime } from "@/lib/claims";
import {
  type BulkShipmentResult,
  type OrderDetail,
  canMarkDelivered,
  canRefund,
  canRegisterShipment,
  extractApiError,
  orderStatusLabel,
  orderStatusVariant,
  orderTimeline,
  refundReasonError,
  remainingRefund,
  won,
} from "@/lib/orders";
import { ShipmentDialog } from "../shipment-dialog";

const claimStatusLabel: Record<string, string> = {
  REQUESTED: "처리 대기",
  APPROVED: "교환 발송 대기",
  COMPLETED: "완료",
  REJECTED: "반려",
};

type ToastState = { variant: "success" | "warning" | "danger"; message: string };

function AlertIcon() {
  return (
    <svg width={40} height={40} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} aria-hidden="true">
      <circle cx="12" cy="12" r="9" />
      <path d="M12 8v5M12 16h.01" />
    </svg>
  );
}

function formatOrderAddress(order: OrderDetail): string {
  if (!order.address1) return order.shippingAddress;
  const zip = order.zipCode ? `(${order.zipCode}) ` : "";
  const detail = order.address2 ? ` ${order.address2}` : "";
  return `${zip}${order.address1}${detail}`.trim();
}

function getRefundDisabledReason(status: string): string {
  return status === "CREATED" ? "결제 전 주문은 환불할 수 없습니다." : "환불할 수 없는 상태입니다.";
}

function DetailLoadingFallback() {
  return (
    <div className="admin-stack" role="status" aria-label="주문을 불러오는 중">
      <SkeletonBlock className="skeleton-line" style={{ width: "35%" }} />
      <AdminPanel>
        <div className="admin-stack">
          {[0, 1, 2, 3].map((i) => (
            <SkeletonBlock key={i} className="skeleton-line" />
          ))}
        </div>
      </AdminPanel>
    </div>
  );
}

/**
 * 관리자 주문 상세 화면.
 *
 * 본문(상품·결제·취소/반품/교환·배송)과 참고 정보(주문자·배송지·진행 기록)를 2단으로 나누고,
 * 목록으로 돌아가지 않고도 운송장 등록·배송완료 처리·전체 환불을 바로 수행할 수 있게 한다.
 * 되돌릴 수 없는 「전체 환불」은 브라우저 `confirm` 대신 주문번호와 환불 금액을 표시하는 `Dialog` 로 확인한다.
 *
 * @author leedohyun
 * @since 2026-12-24
 * @see {@link https://github.com/lee-dohyun/admin.front/issues/123}
 * @see {@link https://github.com/lee-dohyun/gateway/issues/329}
 */
export default function AdminOrderDetailPage() {
  // useSearchParams 는 정적 렌더링에서 Suspense 경계가 있어야 빌드된다.
  return (
    <Suspense fallback={<DetailLoadingFallback />}>
      <AdminOrderDetail />
    </Suspense>
  );
}

function AdminOrderDetail() {
  const { id } = useParams<{ id: string }>();
  // 목록의 검색 조건을 들고 왔으면 「주문 관리」 돌아가기가 그 조건으로 돌아간다.
  const back = useSearchParams().get("back");
  const backHref = back ? `/admin/orders?${back}` : "/admin/orders";

  const [state, setState] = useState<{ id: string; order: OrderDetail | null; error: string } | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [shipmentOpen, setShipmentOpen] = useState(false);
  const [delivering, setDelivering] = useState(false);
  const [actionError, setActionError] = useState("");
  const [refundOpen, setRefundOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [refundError, setRefundError] = useState("");
  const [refunding, setRefunding] = useState(false);
  const [toast, setToast] = useState<ToastState | null>(null);

  const loading = state?.id !== id;
  const order = loading ? null : (state?.order ?? null);
  const loadError = loading ? "" : (state?.error ?? "");

  useEffect(() => {
    let active = true;
    fetch(`/api/admin/orders/${encodeURIComponent(id)}`)
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error(String(res.status)))))
      .then((data: OrderDetail) => {
        if (active) setState({ id, order: data, error: "" });
      })
      .catch((e: Error) => {
        if (!active) return;
        const message = e.message === "404" ? "주문을 찾을 수 없습니다." : `주문을 불러오지 못했습니다 (${e.message}).`;
        setState({ id, order: null, error: message });
      });
    return () => {
      active = false;
    };
  }, [id, reloadKey]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 4000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const reload = () => setReloadKey((k) => k + 1);

  const handleShipmentSubmitted = (bulkResult: BulkShipmentResult) => {
    if (bulkResult.succeededIds.length > 0) {
      setToast({ variant: "success", message: `주문 #${id} 운송장을 등록했습니다.` });
      reload();
    }
  };

  const markDelivered = async () => {
    if (!order || delivering) return;
    setActionError("");
    setDelivering(true);
    try {
      const res = await fetch(`/api/admin/orders/${order.id}/shipment/deliver`, { method: "PUT" });
      if (res.ok) {
        setToast({ variant: "success", message: `주문 #${order.id}을(를) 배송완료로 처리했습니다.` });
        reload();
      } else {
        const message = await extractApiError(res, `배송완료 처리에 실패했습니다 (${res.status}).`);
        setActionError(message);
      }
    } catch {
      setActionError("네트워크 오류로 배송완료 처리에 실패했습니다.");
    } finally {
      setDelivering(false);
    }
  };

  const openRefundDialog = () => {
    setRefundError("");
    setRefundOpen(true);
  };

  const closeRefundDialog = () => {
    if (refunding) return;
    setRefundOpen(false);
    setRefundError("");
  };

  const submitRefund = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!order || refunding) return;
    const message = refundReasonError(reason);
    setRefundError(message ?? "");
    if (message) return;

    setRefunding(true);
    try {
      const res = await fetch(`/api/admin/orders/${order.id}/refund`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: reason.trim() }),
      });
      if (res.status === 409) {
        setRefundError("이미 환불됐거나 환불할 수 없는 상태입니다. 화면을 새로 불러왔습니다.");
        reload();
        return;
      }
      if (!res.ok) {
        setRefundError(`환불에 실패했습니다 (${res.status}).`);
        return;
      }
      setReason("");
      setRefundError("");
      setRefundOpen(false);
      setToast({ variant: "success", message: `주문 #${order.id}을(를) 전체 환불했습니다.` });
      reload();
    } catch {
      setRefundError("네트워크 오류로 환불에 실패했습니다.");
    } finally {
      setRefunding(false);
    }
  };

  if (loading) {
    return <DetailLoadingFallback />;
  }

  if (loadError || !order) {
    return (
      <div>
        <AdminPageHeader back={{ label: "주문 관리", href: backHref }} title={`주문 #${id}`} linkComponent={Link} />
        <AdminPanel>
          <EmptyState
            icon={<AlertIcon />}
            title={loadError || "주문을 찾을 수 없습니다."}
            description="주문번호를 확인하거나 잠시 뒤 다시 시도해 주세요."
            action={
              <div className="admin-actions">
                <Button type="button" onClick={reload}>
                  다시 시도
                </Button>
                <Link href={backHref} className="btn btn-secondary">
                  목록으로
                </Link>
              </div>
            }
          />
        </AdminPanel>
      </div>
    );
  }

  const address = formatOrderAddress(order);
  const shippable = canRegisterShipment(order.status, order.shipment);
  const deliverable = canMarkDelivered(order.status, order.shipment);
  const refundable = canRefund(order.status);
  const refundAmount = remainingRefund(order);

  const timelineEvents = orderTimeline(order);
  const timelineSteps: TimelineStep[] = timelineEvents.map((event, index) => ({
    label: event.label,
    time: event.at.toLocaleString("ko-KR"),
    status: index === timelineEvents.length - 1 ? "active" : "done",
  }));

  return (
    <div>
      <AdminPageHeader
        back={{ label: "주문 관리", href: backHref }}
        title={`주문 #${order.id}`}
        status={
          <Tag variant={orderStatusVariant[order.status] ?? "neutral"}>
            {orderStatusLabel[order.status] ?? order.status}
          </Tag>
        }
        description={`주문일시 ${serverTime(order.createdAt).toLocaleString("ko-KR")}`}
        linkComponent={Link}
        actions={
          <>
            {refundable && (
              <Button type="button" onClick={openRefundDialog}>
                전체 환불
              </Button>
            )}
            {shippable && (
              <Button type="button" variant="primary" onClick={() => setShipmentOpen(true)}>
                운송장 등록
              </Button>
            )}
            {deliverable && (
              <Button type="button" variant="primary" disabled={delivering} onClick={() => void markDelivered()}>
                {delivering ? "처리 중…" : "배송완료 처리"}
              </Button>
            )}
          </>
        }
      />

      {actionError && (
        <p role="alert" style={{ color: "var(--color-danger)", margin: "0 0 16px" }}>
          {actionError}
        </p>
      )}

      <AdminColumns
        side={
          <>
            <AdminPanel title="주문자">
              <dl className="admin-fields">
                <dt>이름</dt>
                <dd>{order.ordererName}</dd>
                <dt>연락처</dt>
                <dd>{order.ordererPhone}</dd>
              </dl>
            </AdminPanel>

            <AdminPanel title="배송지">
              <dl className="admin-fields">
                <dt>받는 분</dt>
                <dd>{order.recipientName ?? order.ordererName}</dd>
                <dt>연락처</dt>
                <dd>{order.recipientPhone ?? order.ordererPhone}</dd>
                <dt>주소</dt>
                <dd>{address}</dd>
              </dl>
            </AdminPanel>

            <AdminPanel title="진행 기록">
              <Timeline steps={timelineSteps} />
              <p className="admin-sub" style={{ margin: "12px 0 0" }}>
                각 기록의 시각만 보입니다. 누가 처리했는지는 아직 남지 않습니다.
              </p>
            </AdminPanel>
          </>
        }
      >
        <AdminPanel title="상품" flush>
          <Table className="admin-table">
            <thead>
              <tr>
                <th>상품</th>
                <th className="num">단가</th>
                <th className="num">수량</th>
                <th className="num">취소·반품 수량</th>
                <th className="num">금액</th>
              </tr>
            </thead>
            <tbody>
              {order.items.map((item, i) => (
                <tr key={item.orderItemId ?? i}>
                  <td className="admin-truncate">{item.productName}</td>
                  <td className="num">{won(item.price)}</td>
                  <td className="num">{item.quantity}</td>
                  <td className="num">{item.claimedQuantity ?? 0}</td>
                  <td className="num">{won(item.price * item.quantity)}</td>
                </tr>
              ))}
            </tbody>
          </Table>
        </AdminPanel>

        <AdminPanel title="결제">
          <dl className="admin-fields">
            <dt>상품 합계</dt>
            <dd className="num">{won(order.subtotalPrice)}</dd>
            {order.discountAmount > 0 && (
              <>
                <dt>등급 할인</dt>
                <dd className="num">-{won(order.discountAmount)}</dd>
              </>
            )}
            <dt>배송비</dt>
            <dd className="num">{won(order.shippingFee)}</dd>
            <dt className="admin-total">결제 금액</dt>
            <dd className="num admin-total">{won(order.totalPrice)}</dd>
          </dl>
          {order.refund && (
            <div style={{ marginTop: 14, paddingTop: 12, borderTop: "1px solid var(--color-divider)" }}>
              <p style={{ margin: 0 }}>
                <strong>전체 환불 {won(order.refund.amount)}</strong>
                {order.refund.refundedAt && <> · {serverTime(order.refund.refundedAt).toLocaleString("ko-KR")}</>}
                {order.refund.reason && <> · 사유: {order.refund.reason}</>}
              </p>
            </div>
          )}
          {!refundable && !order.refund && (
            <p className="admin-sub" style={{ margin: "12px 0 0" }}>
              {getRefundDisabledReason(order.status)}
            </p>
          )}
        </AdminPanel>

        <AdminPanel title="배송">
          {order.shipment ? (
            <dl className="admin-fields">
              <dt>택배사</dt>
              <dd>{order.shipment.carrier}</dd>
              <dt>운송장번호</dt>
              <dd>{order.shipment.trackingNumber}</dd>
              <dt>상태</dt>
              <dd>
                <Tag variant={order.shipment.status === "DELIVERED" ? "success" : "accent"}>
                  {order.shipment.status === "DELIVERED" ? "배송완료" : "배송중"}
                </Tag>
              </dd>
            </dl>
          ) : (
            <div className="admin-stack">
              <p style={{ margin: 0 }}>운송장이 아직 등록되지 않았습니다.</p>
              {!shippable && (
                <p className="admin-sub" style={{ margin: 0 }}>
                  결제 완료 상태의 주문만 운송장을 등록할 수 있습니다.
                </p>
              )}
            </div>
          )}
        </AdminPanel>

        {order.claims.length > 0 && (
          <AdminPanel
            title="취소·반품·교환"
            actions={
              <Link href={`/admin/orders/claims?q=${order.id}`} style={{ textDecoration: "underline" }}>
                취소·반품 신청 보기
              </Link>
            }
            flush
          >
            <Table className="admin-table">
              <thead>
                <tr>
                  <th>신청</th>
                  <th>유형</th>
                  <th>상품</th>
                  <th>사유</th>
                  <th>상태</th>
                  <th className="num">환불</th>
                </tr>
              </thead>
              <tbody>
                {order.claims.map((c) => (
                  <tr key={c.id}>
                    <td>#{c.id}</td>
                    <td>{claimTypeLabel[c.type] ?? c.type}</td>
                    <td>{c.items.map(claimItemText).join(", ")}</td>
                    <td>{claimReasonLabel[c.reasonType] ?? c.reasonType}</td>
                    <td>{claimStatusLabel[c.status] ?? c.status}</td>
                    <td className="num">{c.refundAmount == null ? "-" : won(c.refundAmount)}</td>
                  </tr>
                ))}
              </tbody>
            </Table>
          </AdminPanel>
        )}
      </AdminColumns>

      {shipmentOpen && (
        <ShipmentDialog
          targets={[{ orderId: order.id, ordererName: order.ordererName }]}
          onClose={() => setShipmentOpen(false)}
          onSubmitted={handleShipmentSubmitted}
        />
      )}

      {refundOpen && (
        <Dialog
          title="전체 환불 확인"
          onClose={closeRefundDialog}
          actions={
            <>
              <Button type="button" onClick={closeRefundDialog} disabled={refunding}>
                닫기
              </Button>
              <Button type="button" variant="primary" disabled={refunding} onClick={() => void submitRefund()}>
                {refunding ? "환불 중…" : "전체 환불"}
              </Button>
            </>
          }
        >
          <form className="admin-stack" onSubmit={(e) => void submitRefund(e)}>
            <dl className="admin-fields">
              <dt>주문번호</dt>
              <dd>#{order.id}</dd>
              <dt>환불 금액</dt>
              <dd className="admin-total">{won(refundAmount)}</dd>
            </dl>
            <p style={{ margin: 0, color: "var(--color-danger)" }}>
              남은 결제 금액 {won(refundAmount)}을(를) 전부 환불하고 재고를 되돌립니다. 되돌릴 수 없습니다.
            </p>
            <p className="admin-sub" style={{ margin: 0 }}>
              상품별 부분 환불은 고객의 취소·반품 신청으로만 처리합니다.
            </p>
            <Field label="환불 사유(고객에게 보내는 환불 안내 메일에 들어감)" required error={refundError || undefined}>
              <Textarea
                rows={3}
                maxLength={300}
                value={reason}
                disabled={refunding}
                onChange={(e) => {
                  setReason(e.target.value);
                  if (refundError) setRefundError("");
                }}
              />
            </Field>
          </form>
        </Dialog>
      )}

      {toast && <Toast variant={toast.variant}>{toast.message}</Toast>}
    </div>
  );
}
