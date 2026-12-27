"use client";

import type { ReactNode } from "react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AdminColumns,
  AdminPageHeader,
  AdminPanel,
  AdminSaveBar,
  Button,
  Dialog,
  Field,
  Input,
  Tag,
  Textarea,
  Toast,
} from "@posselect/ui";
import {
  EDITABLE_PRODUCT_STATUSES,
  PRODUCT_STATUS_LABEL,
  isProductStatus,
  type ProductStatus,
} from "@/lib/products";
import { usePageTitle } from "@/lib/use-page-title";

type Category = { id: number; name: string; parentId: number | null };

// 부모 카테고리 다음에 그 자식들이 바로 오도록 정렬 - 셀렉트 박스에서 들여쓰기로 계층을 표현하기 위함
function orderByHierarchy(categories: Category[]): Category[] {
  const topLevel = categories.filter((c) => c.parentId == null);
  return topLevel.flatMap((top) => [
    top,
    ...categories.filter((c) => c.parentId === top.id),
  ]);
}

type ProductFormValues = {
  categoryId: number | "";
  name: string;
  description: string;
  price: string;
  stockQuantity: string;
  imageUrls: string;
  listPrice: string;
  shippingBadge: string;
  freeShipping: boolean;
  brand: string;
  status: ProductStatus | "";
};

type ReviewStats = {
  ratingAvg: number | null;
  reviewCount: number | null;
};

type FieldKey = "categoryId" | "name" | "price" | "stockQuantity" | "listPrice";
type FieldErrors = Partial<Record<FieldKey, string>>;

type ToastState = { variant: "success" | "warning" | "danger"; text: string };

const FORM_ID = "product-basic-form";

const emptyValues: ProductFormValues = {
  categoryId: "",
  name: "",
  description: "",
  price: "",
  stockQuantity: "0",
  imageUrls: "",
  listPrice: "",
  shippingBadge: "",
  freeShipping: false,
  brand: "",
  status: "LIVE",
};

function isNonNegativeNumber(raw: string): boolean {
  if (raw.trim() === "") return false;
  const n = Number(raw);
  return Number.isFinite(n) && n >= 0;
}

function validateProductValues(values: ProductFormValues, multiSku: boolean): FieldErrors {
  const errors: FieldErrors = {};
  if (values.categoryId === "") {
    errors.categoryId = "카테고리를 선택해 주세요.";
  }
  if (!values.name.trim()) {
    errors.name = "상품 이름을 입력해 주세요.";
  }
  if (!multiSku && !isNonNegativeNumber(values.price)) {
    errors.price = "가격은 0 이상 숫자로 입력해 주세요.";
  }
  if (!multiSku && !isNonNegativeNumber(values.stockQuantity)) {
    errors.stockQuantity = "재고는 0 이상 숫자로 입력해 주세요.";
  }
  if (values.listPrice.trim() !== "" && !isNonNegativeNumber(values.listPrice)) {
    errors.listPrice = "정가는 0 이상 숫자로 입력해 주세요.";
  }
  return errors;
}

function parseErrorBody(raw: string, fallback: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return fallback;
  try {
    const parsed = JSON.parse(trimmed) as { error?: string; message?: string };
    return parsed.error || parsed.message || fallback;
  } catch {
    return trimmed.length <= 200 ? trimmed : fallback;
  }
}

/**
 * 관리자 상품 등록·수정 폼.
 *
 * 상품 상태(`LIVE`/`PAUSED`/`DRAFT`/`ARCHIVED`)를 여기서 직접 전환할 수 있게 해
 * 삭제 없이 판매 중지·재개·임시저장·보관을 처리한다. 리뷰 집계(`ratingAvg`/`reviewCount`)는
 * 서버 소유 값이므로 폼 상태와 저장 요청에서 제외하고 읽기 전용 안내로만 표시한다.
 *
 * @author leedohyun
 * @since 2026-12-25
 * @see {@link https://github.com/lee-dohyun/admin.front/issues/142}
 */
export default function ProductForm({
  productId,
  children,
}: Readonly<{
  productId?: number;
  children?: ReactNode;
}>) {
  const router = useRouter();
  const [categories, setCategories] = useState<Category[]>([]);
  const [values, setValues] = useState<ProductFormValues>(emptyValues);
  const [baseline, setBaseline] = useState<ProductFormValues>(emptyValues);
  const [reviewStats, setReviewStats] = useState<ReviewStats | null>(null);
  const [loadError, setLoadError] = useState("");
  const [error, setError] = useState("");
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [uploadErrors, setUploadErrors] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [pendingHref, setPendingHref] = useState<string | null>(null);
  const [toast, setToast] = useState<ToastState | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // SKU가 2개 이상이면 price/stockQuantity는 활성 variant 중 최저가/합계일 뿐 어느 SKU의
  // 값도 아니다. 백엔드(product.api#47)도 이 경우 요청을 무시하므로, 여기서도 입력을 잠가
  // "저장했는데 안 바뀐다"는 혼란을 막는다 - 실제 수정은 아래 SKU 관리에서.
  const [multiSku, setMultiSku] = useState(false);

  const showToast = useCallback((next: ToastState) => {
    setToast(next);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(null), 3500);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    if (params.get("created") === "1") {
      params.delete("created");
      const query = params.toString();
      const search = query ? `?${query}` : "";
      const nextUrl = `${window.location.pathname}${search}${window.location.hash}`;
      window.history.replaceState(null, "", nextUrl);
      const timer = setTimeout(() => showToast({ variant: "success", text: "상품을 등록했습니다." }), 0);
      return () => clearTimeout(timer);
    }
  }, [showToast]);

  useEffect(() => {
    let stale = false;
    fetch("/api/admin/categories")
      .then((res) => (res.ok ? res.json() : []))
      .then((data) => {
        if (!stale) setCategories(Array.isArray(data) ? data : []);
      })
      .catch(() => {
        if (!stale) setCategories([]);
      });
    return () => {
      stale = true;
    };
  }, []);

  useEffect(() => {
    if (!productId) return;
    let stale = false;
    fetch(`/api/admin/products/${productId}`, { cache: "no-store" })
      .then(async (res) => {
        if (!res.ok) throw new Error(await res.text());
        return res.json();
      })
      .then((p) => {
        if (stale) return;
        const loaded: ProductFormValues = {
          categoryId: p.category.id,
          name: p.name,
          description: p.description ?? "",
          price: String(p.price),
          stockQuantity: String(p.stockQuantity),
          imageUrls: (p.images as { imageUrl: string }[]).map((i) => i.imageUrl).join("\n"),
          listPrice: p.listPrice != null ? String(p.listPrice) : "",
          shippingBadge: p.shippingBadge ?? "",
          freeShipping: Boolean(p.freeShipping),
          brand: p.brand ?? "",
          status: isProductStatus(p.status) ? p.status : "",
        };
        setValues(loaded);
        setBaseline(loaded);
        setReviewStats({
          ratingAvg: typeof p.ratingAvg === "number" ? p.ratingAvg : null,
          reviewCount: typeof p.reviewCount === "number" ? p.reviewCount : null,
        });
        const activeVariantCount = (p.variants as { active: boolean }[]).filter((v) => v.active).length;
        setMultiSku(activeVariantCount > 1);
        setLoadError("");
      })
      .catch(() => {
        if (!stale) setLoadError("상품 정보를 불러오지 못했습니다.");
      });
    return () => {
      stale = true;
    };
  }, [productId]);

  const isDirty = useMemo(
    () => JSON.stringify(values) !== JSON.stringify(baseline),
    [values, baseline],
  );

  // 저장하지 않은 변경이 있을 때 탭 닫기·새로고침 경고
  useEffect(() => {
    if (!isDirty) return;
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [isDirty]);

  // 저장하지 않은 변경이 있을 때 앱 내부 링크(뒤로 가기·사이드바 메뉴 등) 이동 가로채기
  useEffect(() => {
    if (!isDirty) return;
    const handleDocumentClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) {
        return;
      }
      const target = e.target as Element | null;
      const anchor = target?.closest("a[href]") as HTMLAnchorElement | null;
      if (!anchor || anchor.target === "_blank" || anchor.hasAttribute("download")) return;
      const rawHref = anchor.getAttribute("href");
      if (!rawHref || rawHref.startsWith("#")) return;
      const url = new URL(anchor.href, window.location.href);
      if (url.origin !== window.location.origin) return;
      const current = `${window.location.pathname}${window.location.search}${window.location.hash}`;
      const next = `${url.pathname}${url.search}${url.hash}`;
      if (current === next) return;
      e.preventDefault();
      e.stopPropagation();
      setPendingHref(next);
    };
    document.addEventListener("click", handleDocumentClick, true);
    return () => document.removeEventListener("click", handleDocumentClick, true);
  }, [isDirty]);

  const updateField = <K extends keyof ProductFormValues>(key: K, value: ProductFormValues[K]) => {
    setValues((prev) => ({ ...prev, [key]: value }));
    if (key in fieldErrors) {
      setFieldErrors((prev) => {
        const next = { ...prev };
        delete next[key as FieldKey];
        return next;
      });
    }
  };

  const handleReset = () => {
    setValues(baseline);
    setFieldErrors({});
    setError("");
    setUploadErrors([]);
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    setUploading(true);
    setUploadErrors([]);
    try {
      const newUrls: string[] = [];
      const failures: string[] = [];
      for (let i = 0; i < files.length; i++) {
        const formData = new FormData();
        formData.append("file", files[i]);

        const res = await fetch("/api/admin/upload", {
          method: "POST",
          body: formData,
        });

        if (res.ok) {
          const data = await res.json();
          newUrls.push(data.imageUrl);
        } else {
          // 서버가 형식·크기 거부 사유를 준다(415/413) — 조용히 건너뛰지 않고 화면 안에 알린다.
          const data = await res.json().catch(() => ({}));
          failures.push(`${files[i].name}: ${data.error ?? "업로드 실패"}`);
        }
      }
      if (failures.length > 0) {
        setUploadErrors(failures);
      }
      if (newUrls.length > 0) {
        setValues((prev) => ({
          ...prev,
          imageUrls: prev.imageUrls ? `${prev.imageUrls}\n${newUrls.join("\n")}` : newUrls.join("\n"),
        }));
        showToast({ variant: "success", text: `이미지 ${newUrls.length}장을 올렸습니다.` });
      }
    } catch (err) {
      console.error(err);
      setUploadErrors(["이미지 업로드에 실패했습니다."]);
    } finally {
      setUploading(false);
      e.target.value = "";
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    const validationErrors = validateProductValues(values, multiSku);
    setFieldErrors(validationErrors);
    if (Object.keys(validationErrors).length > 0) return;

    setSaving(true);
    try {
      const payload: Record<string, unknown> = {
        categoryId: Number(values.categoryId),
        name: values.name,
        description: values.description || null,
        price: Number(values.price),
        stockQuantity: Number(values.stockQuantity),
        imageUrls: values.imageUrls.split("\n").map((s) => s.trim()).filter(Boolean),
        listPrice: values.listPrice ? Number(values.listPrice) : null,
        shippingBadge: values.shippingBadge || null,
        freeShipping: values.freeShipping,
        brand: values.brand || null,
      };
      // 리뷰 집계(ratingAvg/reviewCount)는 서버가 관리하므로 의도적으로 전송하지 않는다(admin.front#142).
      if (values.status !== "") {
        payload.status = values.status;
      }
      const body = JSON.stringify(payload);
      const res = await fetch(
        productId ? `/api/admin/products/${productId}` : "/api/admin/products",
        {
          method: productId ? "PUT" : "POST",
          headers: { "Content-Type": "application/json" },
          body,
        },
      );
      if (!res.ok) {
        const message = parseErrorBody(
          await res.text(),
          "저장에 실패했습니다. 입력값을 확인해주세요.",
        );
        setError(message);
        return;
      }

      if (productId) {
        setBaseline(values);
        showToast({ variant: "success", text: "상품을 저장했습니다." });
        router.refresh();
      } else {
        const created = (await res.json().catch(() => null)) as { id?: number } | null;
        setBaseline(values);
        if (created?.id) {
          router.push(`/admin/products/${created.id}/edit?created=1`);
        } else {
          router.push("/admin/products");
        }
        router.refresh();
      }
    } catch {
      setError("저장에 실패했습니다. 입력값을 확인해주세요.");
    } finally {
      setSaving(false);
    }
  };

  const statusMeta =
    productId && baseline.status
      ? PRODUCT_STATUS_LABEL[baseline.status]
      : undefined;
  const headerTitle = productId ? (baseline.name || `상품 #${productId}`) : "상품 추가";
  usePageTitle(productId ? baseline.name : undefined);
  const formattedRating =
    reviewStats?.ratingAvg != null ? reviewStats.ratingAvg.toFixed(1) : "-";
  const reviewSummaryText =
    reviewStats && reviewStats.reviewCount && reviewStats.reviewCount > 0
      ? `리뷰 집계(읽기 전용): 평점 ${formattedRating} · 리뷰 ${reviewStats.reviewCount.toLocaleString("ko-KR")}건`
      : "리뷰 집계(읽기 전용): 등록된 리뷰 없음";
  let saveBarMessage = "";
  if (loadError) {
    saveBarMessage = loadError;
  } else if (isDirty) {
    saveBarMessage = "저장하지 않은 변경이 있습니다.";
  }

  return (
    <div className="admin-stack">
      <AdminPageHeader
        back={{ label: "상품 관리", href: "/admin/products" }}
        title={headerTitle}
        status={statusMeta ? <Tag variant={statusMeta.variant}>{statusMeta.label}</Tag> : undefined}
        linkComponent={Link}
      />

      {loadError && (
        <div
          role="alert"
          className="text-sm p-3"
          style={{
            background: "var(--color-danger-bg)",
            color: "var(--color-danger)",
            border: "1px solid var(--color-danger)",
          }}
        >
          {loadError}
        </div>
      )}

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

      <AdminColumns
        side={
          <>
            <AdminPanel title="노출 설정">
              <div className="admin-stack">
                <Field
                  label="판매 상태"
                  helpText="「판매 중」인 상품만 쇼핑몰에 노출됩니다."
                >
                  <select
                    form={FORM_ID}
                    aria-label="판매 상태"
                    value={values.status}
                    onChange={(e) => {
                      const next = e.target.value;
                      if (isProductStatus(next)) updateField("status", next);
                    }}
                    className="input"
                  >
                    {values.status === "" && (
                      <option value="" disabled>
                        상태를 선택하세요
                      </option>
                    )}
                    {EDITABLE_PRODUCT_STATUSES.map((status) => (
                      <option key={status} value={status}>
                        {PRODUCT_STATUS_LABEL[status].label}
                      </option>
                    ))}
                  </select>
                </Field>
              </div>
            </AdminPanel>

            <AdminPanel title="분류">
              <div className="admin-stack">
                <Field label="카테고리" required error={fieldErrors.categoryId}>
                  <select
                    form={FORM_ID}
                    aria-label="카테고리"
                    value={values.categoryId}
                    onChange={(e) =>
                      updateField("categoryId", e.target.value ? Number(e.target.value) : "")
                    }
                    className={`input ${fieldErrors.categoryId ? "input-error" : ""}`}
                    aria-invalid={Boolean(fieldErrors.categoryId)}
                  >
                    <option value="" disabled>
                      선택하세요
                    </option>
                    {orderByHierarchy(categories).map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.parentId ? `　└ ${c.name}` : c.name}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="브랜드">
                  <Input
                    form={FORM_ID}
                    value={values.brand}
                    onChange={(e) => updateField("brand", e.target.value)}
                  />
                </Field>
              </div>
            </AdminPanel>

            <AdminPanel title="배송">
              <div className="admin-stack">
                <Field label="배송 배지">
                  <select
                    form={FORM_ID}
                    aria-label="배송 배지"
                    value={values.shippingBadge}
                    onChange={(e) => updateField("shippingBadge", e.target.value)}
                    className="input"
                  >
                    <option value="">없음</option>
                    {/* 자체 배지명(product.api#92, 2026-09-30 결정). 표시용이며 배송 약속과 연결돼 있지 않다. */}
                    <option value="최적 배송">최적 배송</option>
                  </select>
                </Field>
                {/* 무료배송 표시는 판매 정책의 「배송비」에서 정한다(admin.front#56) — 체크박스를 따로 두면 정책과 어긋났다.
                    값은 불러온 그대로 되돌려 보내고(정책이 없는 상품의 기존 값 보존), 정책이 있으면 서버가 정책에서 파생한다. */}
                <p className="text-sm text-muted">
                  무료배송: {values.freeShipping ? "예" : "아니오"} — 아래 「판매 정책」의 「배송비」에서 정합니다.
                </p>
              </div>
            </AdminPanel>
          </>
        }
      >
        <form id={FORM_ID} onSubmit={handleSubmit} noValidate className="admin-stack">
          <AdminPanel title="기본 정보">
            <div className="admin-form">
              <Field className="wide" label="이름" required error={fieldErrors.name}>
                <Input
                  value={values.name}
                  onChange={(e) => updateField("name", e.target.value)}
                />
              </Field>
              <Field className="wide" label="설명">
                <Textarea
                  value={values.description}
                  onChange={(e) => updateField("description", e.target.value)}
                  rows={5}
                />
              </Field>
            </div>
          </AdminPanel>

          <AdminPanel title="가격과 재고">
            <div className="admin-form">
              <Field label="가격" required error={fieldErrors.price}>
                <Input
                  type="number"
                  min={0}
                  value={values.price}
                  onChange={(e) => updateField("price", e.target.value)}
                  disabled={multiSku}
                />
              </Field>
              <Field
                label="정가"
                error={fieldErrors.listPrice}
                helpText="할인 전 가격 — 판매가보다 낮으면 할인율이 음수로 보입니다."
              >
                <Input
                  type="number"
                  min={0}
                  value={values.listPrice}
                  onChange={(e) => updateField("listPrice", e.target.value)}
                />
              </Field>
              <Field label="재고" required error={fieldErrors.stockQuantity}>
                <Input
                  type="number"
                  min={0}
                  value={values.stockQuantity}
                  onChange={(e) => updateField("stockQuantity", e.target.value)}
                  disabled={multiSku}
                />
              </Field>
              {multiSku && (
                <p className="wide text-sm text-muted">
                  SKU가 여러 개인 상품은 가격/재고를 여기서 수정할 수 없습니다. 아래 &quot;옵션 &amp; SKU
                  관리&quot;에서 SKU별로 수정하세요.
                </p>
              )}
            </div>
            {/*
              평점·리뷰 수는 서버 집계 전용이므로 폼 상태와 저장 요청에서 완전히 뺐다(admin.front#142).
              수정 화면에서는 현재 값만 읽기 전용으로 참고 표시한다.
            */}
            {productId && reviewStats && (
              <p className="text-sm text-muted mt-3 mb-0">{reviewSummaryText}</p>
            )}
          </AdminPanel>

          <AdminPanel title="이미지">
            <div className="admin-stack">
              <Field label="사진 파일 업로드" helpText="JPG, PNG, WEBP 형식, 장당 5MB 이하">
                <input
                  type="file"
                  aria-label="사진 파일 업로드"
                  accept="image/jpeg,image/png,image/webp"
                  multiple
                  onChange={handleFileUpload}
                  disabled={uploading}
                  className="text-sm text-muted file:mr-4 file:py-2 file:px-4 file:border-0 file:text-sm file:font-semibold file:bg-[var(--color-accent)] file:text-[var(--color-panel)] hover:file:opacity-90"
                />
              </Field>
              {uploading && (
                <p className="text-sm text-muted" role="status">
                  이미지 업로드 중...
                </p>
              )}
              {uploadErrors.length > 0 && (
                <div
                  role="alert"
                  className="text-sm p-3"
                  style={{
                    background: "var(--color-danger-bg)",
                    color: "var(--color-danger)",
                    border: "1px solid var(--color-danger)",
                  }}
                >
                  <p className="font-medium mb-1">일부 이미지를 올리지 못했습니다.</p>
                  <ul className="list-disc pl-4">
                    {uploadErrors.map((msg, idx) => (
                      <li key={idx}>{msg}</li>
                    ))}
                  </ul>
                </div>
              )}
              <Field label="이미지 URL (한 줄에 하나씩)" helpText="첫 줄이 대표 사진입니다.">
                <Textarea
                  value={values.imageUrls}
                  onChange={(e) => updateField("imageUrls", e.target.value)}
                  rows={4}
                />
              </Field>
            </div>
          </AdminPanel>
        </form>

        {children}
      </AdminColumns>

      <AdminSaveBar
        message={
          <span style={loadError ? { color: "var(--color-danger)" } : undefined}>
            {saveBarMessage}
          </span>
        }
      >
        {isDirty && (
          <Button type="button" onClick={handleReset} disabled={saving}>
            되돌리기
          </Button>
        )}
        <Button
          type="submit"
          form={FORM_ID}
          variant="primary"
          disabled={saving || uploading || Boolean(loadError)}
        >
          {saving ? "저장 중..." : "저장"}
        </Button>
      </AdminSaveBar>

      {pendingHref && (
        <Dialog
          title="저장하지 않은 변경이 있습니다"
          onClose={() => setPendingHref(null)}
          actions={
            <>
              <Button type="button" onClick={() => setPendingHref(null)}>
                계속 편집
              </Button>
              <Button
                type="button"
                variant="primary"
                onClick={() => {
                  const dest = pendingHref;
                  setPendingHref(null);
                  router.push(dest);
                }}
              >
                저장하지 않고 나가기
              </Button>
            </>
          }
        >
          <p>이 화면을 나가면 저장하지 않은 변경 내용이 사라집니다.</p>
        </Dialog>
      )}

      {toast && <Toast variant={toast.variant}>{toast.text}</Toast>}
    </div>
  );
}
