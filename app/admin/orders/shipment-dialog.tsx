"use client";

import { useState } from "react";
import { Button, Dialog, Field, Input } from "@posselect/ui";
import {
  type BulkShipmentResult,
  type ShipmentDraft,
  type ShipmentTarget,
  submitBulkShipments,
  validateBulkShipments,
} from "@/lib/orders";

export interface ShipmentDialogProps {
  /** 운송장을 등록할 대상 주문 목록. 단건·다건 모두 주문별로 택배사와 운송장번호를 따로 입력받는다. */
  targets: ShipmentTarget[];
  /** 창을 닫을 때 호출한다. */
  onClose: () => void;
  /**
   * 등록 시도 결과를 부모에 알린다.
   * 일부만 성공하면 부모가 성공 건을 토스트로 알리고, 목록·선택 상태에서 성공 건만 정리하도록 전달한다.
   */
  onSubmitted: (result: BulkShipmentResult) => void;
}

/**
 * 주문 운송장 등록 창(단건·일괄 공용).
 *
 * 목록 표 안에 놓여 있던 입력칸을 창으로 옮겨 시선을 단순화하고, 주문 상세에서도 같은 창으로
 * 바로 출고 처리를 끝낼 수 있게 한다. 여러 주문을 선택했을 때도 한 운송장번호를 다른 주문에
 * 복사하지 않고 주문마다 택배사와 운송장번호를 독립적으로 입력받는다.
 *
 * @author leedohyun
 * @since 2026-12-24
 * @see {@link https://github.com/lee-dohyun/admin.front/issues/123}
 */
export function ShipmentDialog({ targets, onClose, onSubmitted }: Readonly<ShipmentDialogProps>) {
  const [activeTargets, setActiveTargets] = useState<ShipmentTarget[]>(targets);
  const [drafts, setDrafts] = useState<Record<number, ShipmentDraft>>({});
  const [fieldErrors, setFieldErrors] = useState<Record<number, string>>({});
  const [summaryMessage, setSummaryMessage] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const isBulk = activeTargets.length > 1;

  const updateDraft = (orderId: number, field: keyof ShipmentDraft, value: string) => {
    setDrafts((prev) => {
      const current = prev[orderId] ?? { carrier: "", trackingNumber: "" };
      return { ...prev, [orderId]: { ...current, [field]: value } };
    });
    setFieldErrors((prev) => {
      if (!prev[orderId]) return prev;
      const next = { ...prev };
      delete next[orderId];
      return next;
    });
  };

  const handleSubmit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (submitting || activeTargets.length === 0) return;

    const validationErrors = validateBulkShipments(activeTargets, drafts);
    if (Object.keys(validationErrors).length > 0) {
      setFieldErrors(validationErrors);
      setSummaryMessage("입력 내용을 확인해 주세요.");
      return;
    }

    setSubmitting(true);
    setSummaryMessage("");
    setFieldErrors({});
    try {
      const result = await submitBulkShipments(activeTargets, drafts);
      onSubmitted(result);

      if (result.failed.length === 0) {
        onClose();
        return;
      }

      // 실패한 주문만 창에 남겨 입력했던 값을 보존한 채 사유를 보여 주고 바로 재시도할 수 있게 한다.
      const failedMap = new Map(result.failed.map((item) => [item.orderId, item.error]));
      setActiveTargets((prev) => prev.filter((target) => failedMap.has(target.orderId)));
      setFieldErrors(Object.fromEntries(failedMap));
      setSummaryMessage(
        result.succeededIds.length > 0
          ? `${result.succeededIds.length}건 등록됐고, ${result.failed.length}건 실패했습니다. 실패한 주문의 사유를 확인해 주세요.`
          : `${result.failed.length}건 모두 등록에 실패했습니다. 사유를 확인해 주세요.`,
      );
    } finally {
      setSubmitting(false);
    }
  };

  const idleSubmitLabel = isBulk ? `${activeTargets.length}건 등록` : "등록";
  const submitLabel = submitting ? "등록 중…" : idleSubmitLabel;

  return (
    <Dialog
      title={isBulk ? `운송장 등록 (${activeTargets.length}건)` : "운송장 등록"}
      maxWidth={isBulk ? 600 : undefined}
      onClose={submitting ? undefined : onClose}
      actions={
        <>
          <Button type="button" onClick={onClose} disabled={submitting}>
            닫기
          </Button>
          <Button type="button" variant="primary" onClick={() => void handleSubmit()} disabled={submitting}>
            {submitLabel}
          </Button>
        </>
      }
    >
      <form className="admin-stack" onSubmit={(e) => void handleSubmit(e)}>
        {summaryMessage && (
          <p role="alert" style={{ color: "var(--color-danger)", margin: 0 }}>
            {summaryMessage}
          </p>
        )}
        {activeTargets.map((target) => {
          const draft = drafts[target.orderId] ?? { carrier: "", trackingNumber: "" };
          const error = fieldErrors[target.orderId];
          const heading = `주문 #${target.orderId} · ${target.ordererName}`;
          return (
            <fieldset
              key={target.orderId}
              className="admin-stack"
              style={{
                border: "1px solid var(--color-divider)",
                padding: "12px 14px",
                margin: 0,
              }}
            >
              <legend style={{ fontWeight: 700, paddingInline: 4 }}>{heading}</legend>
              <Field label={`${heading} 택배사`} required>
                <Input
                  placeholder="예: CJ대한통운"
                  maxLength={50}
                  value={draft.carrier}
                  disabled={submitting}
                  onChange={(e) => updateDraft(target.orderId, "carrier", e.target.value)}
                />
              </Field>
              <Field label={`${heading} 운송장번호`} required error={error}>
                <Input
                  inputMode="numeric"
                  placeholder="예: 123456789012"
                  maxLength={50}
                  value={draft.trackingNumber}
                  disabled={submitting}
                  onChange={(e) => updateDraft(target.orderId, "trackingNumber", e.target.value)}
                />
              </Field>
            </fieldset>
          );
        })}
        <span className="admin-sub">
          주문마다 택배사와 운송장번호를 따로 입력하세요. 등록하면 주문이 배송중으로 바뀝니다.
        </span>
      </form>
    </Dialog>
  );
}
