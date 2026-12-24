"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AdminPanel, Button, Field, Input, Toast } from "@posselect/ui";
import {
  EMPTY_POLICY,
  KC_CERT_TYPES,
  SHIPPING_FEE_TYPES,
  TAX_TYPES,
  fromResponse,
  toRequest,
  validatePolicy,
  type PolicyForm,
  type PolicyResponse,
} from "@/lib/policy";

/**
 * 판매 정책 편집(admin.front#53) — 과세·배송/반품·KC 인증·판매 기간·1회 최대 구매 수량.
 * 관리자 등록(1P) 상품은 여기서만 정책을 넣을 수 있다(파트너 상품은 파트너 포털에서도).
 * 상품 기본 정보와 별도 리소스라 저장 버튼도 따로 둔다(VariantManager 와 같은 방식).
 * 배송비 정책을 "무료배송"으로 두면 상품의 무료배송 표시도 서버가 맞춘다.
 */
export default function PolicyEditor({ productId }: Readonly<{ productId: number }>) {
  const [policy, setPolicy] = useState<PolicyForm>(EMPTY_POLICY);
  const [loaded, setLoaded] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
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
    fetch(`/api/admin/products/${productId}/policy`, { cache: "no-store" })
      .then(async (res) => {
        if (!res.ok) throw new Error(String(res.status));
        const loadedPolicy = fromResponse((await res.json()) as PolicyResponse);
        if (!stale) setPolicy(loadedPolicy);
      })
      .catch(() => {
        if (!stale) setError("판매 정책을 불러오지 못했습니다.");
      })
      .finally(() => {
        if (!stale) setLoaded(true);
      });
    return () => {
      stale = true;
    };
  }, [productId]);

  const set = (key: keyof PolicyForm, value: string) => setPolicy((p) => ({ ...p, [key]: value }));

  const save = async () => {
    setError("");
    const problem = validatePolicy(policy);
    if (problem) {
      setError(problem);
      return;
    }
    setSaving(true);
    try {
      const res = await fetch(`/api/admin/products/${productId}/policy`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(toRequest(policy)),
      });
      if (!res.ok) {
        const text = (await res.text()).trim();
        setError(res.status === 400 && text ? text : "판매 정책 저장에 실패했습니다.");
        return;
      }
      setPolicy(fromResponse((await res.json()) as PolicyResponse));
      showToast("판매 정책을 저장했습니다.");
    } finally {
      setSaving(false);
    }
  };

  const text = (key: keyof PolicyForm, label: string, numeric = false, className = "") => (
    <Field label={label} className={className}>
      <Input
        inputMode={numeric ? "numeric" : undefined}
        value={policy[key]}
        onChange={(e) => set(key, e.target.value)}
      />
    </Field>
  );
  const select = (key: keyof PolicyForm, label: string, options: { value: string; label: string }[]) => (
    <Field label={label}>
      <select className="input" value={policy[key]} onChange={(e) => set(key, e.target.value)}>
        <option value="">선택 안 함</option>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </Field>
  );
  const type = policy.shippingFeeType;

  return (
    <AdminPanel title="판매 정책">
      <div className="admin-stack">
        <p className="text-sm text-muted">
          배송비·출고 소요일·반품/교환 배송비·반품지는 상품 상세의 &quot;배송·교환·반품 안내&quot;로 공개됩니다. 판매 기간·1회 최대
          구매 수량은 장바구니와 주문에서 실제로 적용됩니다. <strong>상품 기본 정보의 「저장」과 따로 저장합니다.</strong>
        </p>
        {!loaded ? (
          <p className="text-sm text-muted">불러오는 중...</p>
        ) : (
          <div className="admin-stack">
            <div className="admin-form">
              {select("taxType", "과세 구분", TAX_TYPES)}
              {select("shippingFeeType", "배송비", SHIPPING_FEE_TYPES)}
              {(type === "PAID" || type === "CONDITIONAL") && text("shippingFee", "배송비(원)", true)}
              {type === "CONDITIONAL" && text("freeShippingThreshold", "무료배송 기준 금액(원)", true)}
              {text("shippingLeadDays", "출고 소요일(영업일)", true)}
              {text("jejuExtraFee", "제주 추가 배송비(원)", true)}
              {text("islandExtraFee", "도서산간 추가 배송비(원)", true)}
              {text("returnShippingFee", "반품 배송비(편도, 원)", true)}
              {text("exchangeShippingFee", "교환 배송비(왕복, 원)", true)}
              {text("returnAddress", "반품·교환 주소", false, "wide")}
              {select("kcCertType", "KC 인증", KC_CERT_TYPES)}
              {policy.kcCertType && policy.kcCertType !== "NONE" && text("kcCertNumber", "KC 인증번호")}
              <Field label="판매 시작 (비우면 제한 없음)">
                <Input
                  type="datetime-local"
                  value={policy.saleStartAt}
                  onChange={(e) => set("saleStartAt", e.target.value)}
                />
              </Field>
              <Field label="판매 종료 (비우면 제한 없음)">
                <Input
                  type="datetime-local"
                  value={policy.saleEndAt}
                  onChange={(e) => set("saleEndAt", e.target.value)}
                />
              </Field>
              {text("maxPurchaseQuantity", "1회 최대 구매 수량", true)}
            </div>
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
            <div>
              <Button type="button" variant="secondary" disabled={saving} onClick={save}>
                {saving ? "저장 중..." : "판매 정책 저장"}
              </Button>
            </div>
          </div>
        )}
      </div>

      {toast && <Toast variant="success">{toast}</Toast>}
    </AdminPanel>
  );
}
