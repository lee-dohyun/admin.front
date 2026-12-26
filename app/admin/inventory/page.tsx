"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  AdminPageHeader,
  AdminPanel,
  Button,
  EmptyState,
  Input,
  Pagination,
  Select,
  SkeletonBlock,
  Table,
  Tag,
} from "@posselect/ui";

type InventoryTransactionType =
  | "RESTOCK"
  | "ADJUSTMENT"
  | "ORDER_DEDUCT"
  | "ORDER_RESTORE"
  | "EXCHANGE_DEDUCT";

type InventoryTransactionItem = {
  id: number;
  productId: number;
  productName: string | null;
  variantId: number;
  sku: string | null;
  type: InventoryTransactionType;
  quantityChange: number;
  balanceAfter: number;
  orderId: number | null;
  reason: string | null;
  createdAt: string;
};

type FetchState = {
  key: string;
  items: InventoryTransactionItem[];
  totalCount: number;
  error: string;
};

const PAGE_SIZE = 20;

const TYPE_OPTIONS: { value: string; label: string }[] = [
  { value: "ALL", label: "전체 유형" },
  { value: "RESTOCK", label: "입고" },
  { value: "ADJUSTMENT", label: "조정" },
  { value: "ORDER_DEDUCT", label: "주문 차감" },
  { value: "ORDER_RESTORE", label: "주문 복원" },
  { value: "EXCHANGE_DEDUCT", label: "교환 차감" },
];

const TYPE_META: Record<
  string,
  { label: string; variant: "accent" | "success" | "warning" | "danger" | "neutral" | "outline" }
> = {
  RESTOCK: { label: "입고", variant: "success" },
  ADJUSTMENT: { label: "조정", variant: "accent" },
  ORDER_DEDUCT: { label: "주문 차감", variant: "warning" },
  ORDER_RESTORE: { label: "주문 복원", variant: "neutral" },
  EXCHANGE_DEDUCT: { label: "교환 차감", variant: "danger" },
};

const ALLOWED_TYPES = new Set(TYPE_OPTIONS.map((o) => o.value));

function parsePage(raw: string | null): number {
  if (!raw || !/^\d+$/.test(raw)) return 0;
  const n = Number(raw);
  return Number.isSafeInteger(n) && n >= 0 ? n : 0;
}

function parseType(raw: string | null): string {
  return raw && ALLOWED_TYPES.has(raw) ? raw : "ALL";
}

function buildHref(params: {
  productId: string;
  type: string;
  from: string;
  to: string;
  page: number;
}): string {
  const sp = new URLSearchParams();
  if (params.productId) sp.set("productId", params.productId);
  if (params.type !== "ALL") sp.set("type", params.type);
  if (params.from) sp.set("from", params.from);
  if (params.to) sp.set("to", params.to);
  if (params.page > 0) sp.set("page", String(params.page));
  const qs = sp.toString();
  return qs ? `/admin/inventory?${qs}` : "/admin/inventory";
}

function EmptyHistoryIcon() {
  return (
    <svg width={36} height={36} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} aria-hidden="true">
      <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
      <path d="M3 3v5h5" />
      <path d="M12 7v5l3 2" />
    </svg>
  );
}

function InventoryFallback() {
  return (
    <div>
      <AdminPageHeader
        title="재고 이력"
        description="상품별·유형별·기간별 재고 입출고 및 조정 이력을 조회합니다."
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

export default function AdminInventoryPage() {
  return (
    <Suspense fallback={<InventoryFallback />}>
      <AdminInventoryContent />
    </Suspense>
  );
}

function AdminInventoryContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const productId = (searchParams.get("productId") ?? "").trim();
  const type = parseType(searchParams.get("type"));
  const from = (searchParams.get("from") ?? "").trim();
  const to = (searchParams.get("to") ?? "").trim();
  const page = parsePage(searchParams.get("page"));

  const [draftProductId, setDraftProductId] = useState({ base: productId, value: productId });
  const productIdInput = draftProductId.base === productId ? draftProductId.value : productId;
  const [reloadKey, setReloadKey] = useState(0);
  const [result, setResult] = useState<FetchState | null>(null);

  const requestKey = `${productId}|${type}|${from}|${to}|${page}|${reloadKey}`;
  const loading = result?.key !== requestKey;
  const items = result?.key === requestKey ? result.items : [];
  const totalCount = result?.key === requestKey ? result.totalCount : 0;
  const fetchError = result?.key === requestKey ? result.error : "";

  const navigate = (next: {
    productId: string;
    type: string;
    from: string;
    to: string;
    page: number;
  }) => {
    router.replace(buildHref(next), { scroll: false });
  };

  useEffect(() => {
    let stale = false;
    const sp = new URLSearchParams({ page: String(page), size: String(PAGE_SIZE) });
    if (productId) sp.set("productId", productId);
    if (type !== "ALL") sp.set("type", type);
    if (from) sp.set("from", from);
    if (to) sp.set("to", to);

    fetch(`/api/admin/inventory/transactions?${sp.toString()}`, { cache: "no-store" })
      .then(async (res) => {
        if (!res.ok) {
          throw new Error(
            res.status === 403
              ? "권한이 없습니다."
              : res.status === 400
                ? "검색 조건을 확인해 주세요."
                : "재고 이력을 불러오지 못했습니다.",
          );
        }
        const totalHeader = res.headers.get("X-Total-Count");
        const parsedTotal = totalHeader !== null ? Number(totalHeader) : null;
        const list = (await res.json()) as InventoryTransactionItem[];
        if (!stale) {
          setResult({
            key: requestKey,
            items: list,
            totalCount:
              parsedTotal !== null && Number.isFinite(parsedTotal) ? parsedTotal : list.length,
            error: "",
          });
        }
      })
      .catch((e: Error) => {
        if (!stale) {
          setResult({ key: requestKey, items: [], totalCount: 0, error: e.message });
        }
      });

    return () => {
      stale = true;
    };
  }, [productId, type, from, to, page, reloadKey, requestKey]);

  const totalPages = Math.max(1, Math.ceil(totalCount / PAGE_SIZE));
  const hasFilters = Boolean(productId || type !== "ALL" || from || to);

  return (
    <div>
      <AdminPageHeader
        title="재고 이력"
        description="상품별·유형별·기간별 재고 입출고 및 조정 이력을 조회합니다."
        actions={
          <Link href="/admin/products" className="btn btn-secondary">
            상품 관리로
          </Link>
        }
      />

      <AdminPanel flush>
        <form
          role="search"
          className="admin-toolbar"
          style={{ flexWrap: "wrap" }}
          onSubmit={(e) => {
            e.preventDefault();
            const nextProductId = productIdInput.trim();
            if (nextProductId === productId && page === 0) {
              setReloadKey((k) => k + 1);
              return;
            }
            navigate({ productId: nextProductId, type, from, to, page: 0 });
          }}
        >
          <Input
            aria-label="상품 번호"
            placeholder="상품 번호"
            inputMode="numeric"
            value={productIdInput}
            onChange={(e) => setDraftProductId({ base: productId, value: e.target.value })}
            style={{ width: 130 }}
          />
          <Select
            aria-label="이력 유형"
            value={type}
            onChange={(e) => navigate({ productId, type: e.target.value, from, to, page: 0 })}
            style={{ width: 140 }}
          >
            {TYPE_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </Select>
          <Input
            type="date"
            aria-label="시작일"
            value={from}
            onChange={(e) => navigate({ productId, type, from: e.target.value, to, page: 0 })}
            style={{ width: 155 }}
          />
          <span className="text-sm text-muted">~</span>
          <Input
            type="date"
            aria-label="종료일"
            value={to}
            onChange={(e) => navigate({ productId, type, from, to: e.target.value, page: 0 })}
            style={{ width: 155 }}
          />
          <Button type="submit" variant="secondary">
            조회
          </Button>
          {hasFilters && (
            <Button
              type="button"
              variant="ghost"
              onClick={() => {
                setDraftProductId({ base: "", value: "" });
                navigate({ productId: "", type: "ALL", from: "", to: "", page: 0 });
              }}
            >
              초기화
            </Button>
          )}
          {!loading && !fetchError && (
            <span className="text-sm text-muted" style={{ marginLeft: "auto", whiteSpace: "nowrap" }}>
              총 {totalCount.toLocaleString("ko-KR")}건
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
              <Button type="button" variant="secondary" onClick={() => setReloadKey((k) => k + 1)}>
                다시 시도
              </Button>
            </div>
          </div>
        )}

        {!loading && !fetchError && items.length === 0 && (
          <div className="admin-panel-body">
            <EmptyState
              icon={<EmptyHistoryIcon />}
              title="조건에 맞는 재고 이력이 없습니다"
              description="상품 번호, 유형 또는 기간 조건을 조정해 다시 조회해 보세요."
            />
          </div>
        )}

        {!loading && !fetchError && items.length > 0 && (
          <>
            <Table className="admin-table">
              <thead>
                <tr>
                  <th>일시</th>
                  <th>상품</th>
                  <th>SKU</th>
                  <th>유형</th>
                  <th className="num">변동</th>
                  <th className="num">변동 후 잔량</th>
                  <th>주문번호</th>
                  <th>사유</th>
                </tr>
              </thead>
              <tbody>
                {items.map((tx) => {
                  const meta = TYPE_META[tx.type] ?? {
                    label: tx.type,
                    variant: "neutral" as const,
                  };
                  const changeText =
                    tx.quantityChange > 0
                      ? `+${tx.quantityChange.toLocaleString("ko-KR")}`
                      : tx.quantityChange.toLocaleString("ko-KR");
                  return (
                    <tr key={tx.id}>
                      <td style={{ whiteSpace: "nowrap" }}>
                        {new Date(tx.createdAt).toLocaleString("ko-KR")}
                      </td>
                      <td>
                        <div style={{ fontVariantNumeric: "tabular-nums" }}>#{tx.productId}</div>
                        {tx.productName && <span className="admin-sub">{tx.productName}</span>}
                      </td>
                      <td style={{ fontVariantNumeric: "tabular-nums" }}>
                        {tx.sku || `#${tx.variantId}`}
                      </td>
                      <td>
                        <Tag variant={meta.variant}>{meta.label}</Tag>
                      </td>
                      <td
                        className="num"
                        style={{
                          fontWeight: 600,
                          color:
                            tx.quantityChange > 0
                              ? "var(--color-success)"
                              : tx.quantityChange < 0
                                ? "var(--color-danger)"
                                : undefined,
                        }}
                      >
                        {changeText}
                      </td>
                      <td className="num">{tx.balanceAfter.toLocaleString("ko-KR")}</td>
                      <td style={{ fontVariantNumeric: "tabular-nums" }}>
                        {tx.orderId ? `#${tx.orderId}` : "-"}
                      </td>
                      <td style={{ maxWidth: 240, whiteSpace: "normal", wordBreak: "break-word" }}>
                        {tx.reason || "-"}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </Table>

            <div className="admin-list-foot">
              <span className="text-sm" style={{ fontVariantNumeric: "tabular-nums" }}>
                {page + 1} / {totalPages}
              </span>
              <Pagination
                page={page + 1}
                totalPages={totalPages}
                onPageChange={(nextOneBased) =>
                  navigate({ productId, type, from, to, page: nextOneBased - 1 })
                }
              />
            </div>
          </>
        )}
      </AdminPanel>
    </div>
  );
}
