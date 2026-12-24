"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AdminPanel, Button, Dialog, Field, Input, Table, Tag, Toast } from "@posselect/ui";

type OptionValue = { id: number; value: string };
type Option = { id: number; name: string; values: OptionValue[] };
type VariantOptionValue = { optionId: number; optionName: string; valueId: number; value: string };
type Variant = {
  id: number;
  sku: string | null;
  price: number;
  active: boolean;
  stockQuantity: number;
  optionValues: VariantOptionValue[];
};

function variantDisplayName(variant: Variant): string {
  if (variant.optionValues.length > 0) {
    const combo = variant.optionValues.map((ov) => `${ov.optionName}:${ov.value}`).join(", ");
    return variant.sku ? `${combo} (${variant.sku})` : combo;
  }
  return variant.sku ? `SKU ${variant.sku}` : `SKU #${variant.id}`;
}

export default function VariantManager({ productId }: Readonly<{ productId: number }>) {
  const [options, setOptions] = useState<Option[]>([]);
  const [variants, setVariants] = useState<Variant[]>([]);
  const [newOptionName, setNewOptionName] = useState("");
  const [newValueInputs, setNewValueInputs] = useState<Record<number, string>>({});
  const [selectedValues, setSelectedValues] = useState<Record<number, number>>({});
  const [newVariantSku, setNewVariantSku] = useState("");
  const [newVariantPrice, setNewVariantPrice] = useState("");
  const [newVariantStock, setNewVariantStock] = useState("0");
  const [error, setError] = useState("");
  const [newOptionError, setNewOptionError] = useState("");
  const [newVariantPriceError, setNewVariantPriceError] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<Variant | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showToast = useCallback((text: string) => {
    setToast(text);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(null), 3000);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  const load = useCallback(() => {
    fetch(`/api/admin/products/${productId}`, { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((p) => {
        if (!p) return;
        setOptions(p.options ?? []);
        setVariants(p.variants ?? []);
      })
      .catch(() => setError("옵션 및 SKU 정보를 불러오지 못했습니다."));
  }, [productId]);

  useEffect(() => {
    let stale = false;
    fetch(`/api/admin/products/${productId}`, { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((p) => {
        if (stale || !p) return;
        setOptions(p.options ?? []);
        setVariants(p.variants ?? []);
      })
      .catch(() => {
        if (!stale) setError("옵션 및 SKU 정보를 불러오지 못했습니다.");
      });
    return () => {
      stale = true;
    };
  }, [productId]);

  const addOption = async () => {
    if (!newOptionName.trim()) {
      setNewOptionError("옵션 이름을 입력해 주세요.");
      return;
    }
    setNewOptionError("");
    const res = await fetch(`/api/admin/products/${productId}/options`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: newOptionName }),
    });
    if (res.ok) {
      setNewOptionName("");
      setError("");
      showToast("옵션을 추가했습니다.");
      load();
    } else {
      setError("옵션 추가에 실패했습니다.");
    }
  };

  const addValue = async (optionId: number) => {
    const value = newValueInputs[optionId];
    if (!value?.trim()) return;
    const res = await fetch(`/api/admin/products/${productId}/options/${optionId}/values`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ value }),
    });
    if (res.ok) {
      setNewValueInputs({ ...newValueInputs, [optionId]: "" });
      setError("");
      showToast("옵션값을 추가했습니다.");
      load();
    } else {
      setError("옵션값 추가에 실패했습니다.");
    }
  };

  const createVariant = async () => {
    setError("");
    if (!newVariantPrice) {
      setNewVariantPriceError("가격을 입력하세요.");
      return;
    }
    setNewVariantPriceError("");
    if (options.length > 0 && Object.keys(selectedValues).length !== options.length) {
      setError("모든 옵션의 값을 선택하세요.");
      return;
    }
    const res = await fetch(`/api/admin/products/${productId}/variants`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        sku: newVariantSku || null,
        price: Number(newVariantPrice),
        stockQuantity: Number(newVariantStock),
        optionValueIds: Object.values(selectedValues),
      }),
    });
    if (res.ok) {
      setNewVariantSku("");
      setNewVariantPrice("");
      setNewVariantStock("0");
      setSelectedValues({});
      setError("");
      showToast("SKU를 추가했습니다.");
      load();
    } else {
      setError("SKU 생성에 실패했습니다. 이미 존재하는 옵션 조합이거나 SKU 코드가 중복일 수 있습니다.");
    }
  };

  const updateVariant = async (
    variant: Variant,
    changes: Partial<{ sku: string | null; price: number; stockQuantity: number; active: boolean }>,
  ) => {
    const res = await fetch(`/api/admin/products/${productId}/variants/${variant.id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        sku: changes.sku ?? variant.sku,
        price: changes.price ?? variant.price,
        stockQuantity: changes.stockQuantity ?? variant.stockQuantity,
        active: changes.active ?? variant.active,
      }),
    });
    if (res.ok) {
      setError("");
      showToast("SKU를 수정했습니다.");
      load();
    } else {
      setError("SKU 수정에 실패했습니다.");
    }
  };

  const requestDeleteVariant = (variant: Variant) => {
    if (variants.length <= 1) {
      setError("상품에는 최소 1개의 SKU가 있어야 합니다.");
      return;
    }
    setError("");
    setDeleteTarget(variant);
  };

  const confirmDeleteVariant = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/admin/products/${productId}/variants/${deleteTarget.id}`, {
        method: "DELETE",
      });
      if (res.ok) {
        setError("");
        setDeleteTarget(null);
        showToast("SKU를 삭제했습니다.");
        load();
      } else {
        setDeleteTarget(null);
        setError("SKU 삭제에 실패했습니다.");
      }
    } finally {
      setDeleting(false);
    }
  };

  return (
    <AdminPanel title="옵션 & SKU 관리">
      <div className="admin-stack">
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

        <div className="admin-stack">
          <h3 className="text-sm font-semibold">옵션</h3>
          {options.map((option) => (
            <div key={option.id} className="card blueprint elev-sm" style={{ padding: 12 }}>
              <div className="font-medium mb-2">{option.name}</div>
              <div className="flex flex-wrap gap-2 mb-2">
                {option.values.map((v) => (
                  <Tag key={v.id} variant="neutral">
                    {v.value}
                  </Tag>
                ))}
              </div>
              <div className="flex gap-2">
                <input
                  className="input"
                  placeholder="새 값 (예: 블랙)"
                  aria-label={`${option.name} 새 옵션값`}
                  value={newValueInputs[option.id] ?? ""}
                  onChange={(e) => setNewValueInputs({ ...newValueInputs, [option.id]: e.target.value })}
                />
                <Button type="button" variant="secondary" onClick={() => addValue(option.id)}>
                  값 추가
                </Button>
              </div>
            </div>
          ))}
          <div className="flex gap-2 items-start">
            <div className="flex-1">
              <Field label="새 옵션 이름" error={newOptionError}>
                <Input
                  placeholder="예: 색상, 사이즈"
                  value={newOptionName}
                  onChange={(e) => {
                    setNewOptionName(e.target.value);
                    if (newOptionError) setNewOptionError("");
                  }}
                />
              </Field>
            </div>
            <Button type="button" variant="secondary" className="mt-6" onClick={addOption}>
              옵션 추가
            </Button>
          </div>
        </div>

        <div className="admin-stack">
          <h3 className="text-sm font-semibold">SKU (variant)</h3>
          <Table className="admin-table">
            <thead>
              <tr>
                <th>옵션 조합</th>
                <th>SKU</th>
                <th>가격</th>
                <th>재고</th>
                <th>활성</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {variants.map((v) => (
                <tr key={v.id}>
                  <td>
                    {v.optionValues.length > 0
                      ? v.optionValues.map((ov) => `${ov.optionName}:${ov.value}`).join(", ")
                      : "(옵션 없음)"}
                  </td>
                  <td>
                    <input
                      className="input"
                      aria-label={`${variantDisplayName(v)} SKU 코드`}
                      defaultValue={v.sku ?? ""}
                      onBlur={(e) => updateVariant(v, { sku: e.target.value || null })}
                    />
                  </td>
                  <td>
                    <input
                      className="input"
                      type="number"
                      aria-label={`${variantDisplayName(v)} 가격`}
                      defaultValue={v.price}
                      onBlur={(e) => updateVariant(v, { price: Number(e.target.value) })}
                    />
                  </td>
                  <td>
                    <input
                      className="input"
                      type="number"
                      aria-label={`${variantDisplayName(v)} 재고`}
                      defaultValue={v.stockQuantity}
                      onBlur={(e) => updateVariant(v, { stockQuantity: Number(e.target.value) })}
                    />
                  </td>
                  <td>
                    <input
                      type="checkbox"
                      aria-label={`${variantDisplayName(v)} 활성`}
                      checked={v.active}
                      onChange={(e) => updateVariant(v, { active: e.target.checked })}
                    />
                  </td>
                  <td>
                    <Button
                      type="button"
                      variant="ghost"
                      style={{ color: "var(--color-danger)" }}
                      onClick={() => requestDeleteVariant(v)}
                    >
                      삭제
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </Table>

          <div className="card blueprint elev-sm" style={{ padding: 12 }}>
            <div className="font-medium mb-2">새 SKU 추가</div>
            {options.length > 0 && (
              <div className="flex flex-wrap gap-2 mb-2">
                {options.map((option) => (
                  <select
                    key={option.id}
                    className="input"
                    aria-label={`${option.name} 선택`}
                    value={selectedValues[option.id] ?? ""}
                    onChange={(e) =>
                      setSelectedValues({ ...selectedValues, [option.id]: Number(e.target.value) })
                    }
                  >
                    <option value="" disabled>
                      {option.name} 선택
                    </option>
                    {option.values.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.value}
                      </option>
                    ))}
                  </select>
                ))}
              </div>
            )}
            <div className="admin-form">
              <Field label="SKU (선택)">
                <Input
                  placeholder="SKU 코드"
                  value={newVariantSku}
                  onChange={(e) => setNewVariantSku(e.target.value)}
                />
              </Field>
              <Field label="가격" error={newVariantPriceError}>
                <Input
                  type="number"
                  placeholder="가격"
                  value={newVariantPrice}
                  onChange={(e) => {
                    setNewVariantPrice(e.target.value);
                    if (newVariantPriceError) setNewVariantPriceError("");
                  }}
                />
              </Field>
              <Field label="재고">
                <Input
                  type="number"
                  placeholder="재고"
                  value={newVariantStock}
                  onChange={(e) => setNewVariantStock(e.target.value)}
                />
              </Field>
              <div className="flex items-end">
                <Button type="button" variant="secondary" onClick={createVariant}>
                  추가
                </Button>
              </div>
            </div>
          </div>
        </div>
      </div>

      {deleteTarget && (
        <Dialog
          title="SKU 삭제"
          onClose={() => !deleting && setDeleteTarget(null)}
          actions={
            <>
              <Button type="button" onClick={() => setDeleteTarget(null)} disabled={deleting}>
                취소
              </Button>
              <Button
                type="button"
                variant="primary"
                disabled={deleting}
                style={{
                  background: "var(--color-danger)",
                  borderColor: "var(--color-danger)",
                  color: "var(--color-panel)",
                }}
                onClick={confirmDeleteVariant}
              >
                {deleting ? "삭제 중..." : "삭제"}
              </Button>
            </>
          }
        >
          <p>
            「{variantDisplayName(deleteTarget)}」 SKU를 삭제할까요? 재고 이력도 함께 삭제되며
            되돌릴 수 없습니다.
          </p>
        </Dialog>
      )}

      {toast && <Toast variant="success">{toast}</Toast>}
    </AdminPanel>
  );
}
