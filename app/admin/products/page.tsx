"use client";

import { Suspense, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  AdminPageHeader,
  AdminPanel,
  AdminViewTabs,
  Button,
  Dialog,
  EmptyState,
  Input,
  Pagination,
  Select,
  SkeletonBlock,
  Table,
  Tag,
  Toast,
} from "@posselect/ui";
import CsvImportModal from "./CsvImportModal";
import {
  PRODUCT_PAGE_SIZE,
  PRODUCT_STATUS_LABEL,
  buildProductStatusUpdatePayload,
  type ProductDetailForUpdate,
  type ProductStatus,
} from "@/lib/products";

type ProductSummary = {
  id: number;
  name: string;
  price: number;
  stockQuantity: number;
  thumbnailUrl: string | null;
  status: ProductStatus;
  sellerId: number;
  sellerName: string;
  totalStock?: number;
  lowStockVariantCount?: number;
  outOfStockVariantCount?: number;
};

type FetchState = {
  key: string;
  items: ProductSummary[];
  totalCount: number;
  error: string;
};

// 파트너가 임시저장한 상품(미공개)과 판매 중 상품을 구별해 보기 위한 필터(admin.front#50).
const FILTERS: { value: string; label: string }[] = [
  { value: "ALL", label: "전체" },
  { value: "LIVE", label: "판매 중" },
  { value: "DRAFT", label: "미공개" },
  { value: "PAUSED", label: "판매 중지" },
  { value: "ARCHIVED", label: "보관" },
];

const FILTER_VALUES = new Set(FILTERS.map((f) => f.value));

const STOCK_FILTERS: { value: string; label: string }[] = [
  { value: "ALL", label: "전체 재고" },
  { value: "LOW_OR_OUT", label: "부족·품절" },
  { value: "OUT_OF_STOCK", label: "품절" },
  { value: "LOW_STOCK", label: "재고 임박" },
  { value: "IN_STOCK", label: "충분" },
];

const STOCK_FILTER_VALUES = new Set(STOCK_FILTERS.map((f) => f.value));

function parseStatus(raw: string | null): string {
  return raw && FILTER_VALUES.has(raw) ? raw : "ALL";
}

function parseStockFilter(raw: string | null): string {
  const normalized = raw?.trim().toUpperCase();
  return normalized && STOCK_FILTER_VALUES.has(normalized) ? normalized : "ALL";
}

function parsePage(raw: string | null): number {
  if (!raw || !/^\d+$/.test(raw)) return 0;
  const n = Number(raw);
  return Number.isSafeInteger(n) && n >= 0 ? n : 0;
}

function buildHref(status: string, stockFilter: string, q: string, page: number): string {
  const sp = new URLSearchParams();
  if (status !== "ALL") sp.set("status", status);
  if (stockFilter !== "ALL") sp.set("stockFilter", stockFilter);
  if (q) sp.set("q", q);
  if (page > 0) sp.set("page", String(page));
  const qs = sp.toString();
  return qs ? `/admin/products?${qs}` : "/admin/products";
}

function EmptyBoxIcon() {
  return (
    <svg width={36} height={36} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} aria-hidden="true">
      <path d="M12 3l9 5v8l-9 5-9-5V8zM3 8l9 5 9-5M12 13v8" />
    </svg>
  );
}

function ProductsFallback() {
  return (
    <div>
      <AdminPageHeader title="상품 관리" description="판매 중인 상품과 미공개 상품을 조회하고 관리합니다." />
      <AdminPanel>
        <div className="admin-stack" role="status" aria-label="불러오는 중">
          <SkeletonBlock className="skeleton-line" style={{ width: "40%" }} />
          <SkeletonBlock className="skeleton-line" />
          <SkeletonBlock className="skeleton-line" />
          <SkeletonBlock className="skeleton-line" />
        </div>
      </AdminPanel>
    </div>
  );
}

type StatusActionTarget = {
  product: ProductSummary;
  nextStatus: "PAUSED" | "LIVE";
};

const STATUS_ACTION_COPY = {
  PAUSED: {
    buttonLabel: "판매 중지",
    dialogTitle: "판매 중지 확인",
    confirmLabel: "판매 중지",
    busyLabel: "처리 중…",
    question: (name: string) => `「${name}」 상품을 판매 중지할까요?`,
    description: "판매 중지하면 쇼핑몰 목록과 상세에서 보이지 않습니다. 언제든 「판매 재개」로 다시 노출할 수 있습니다.",
    success: (name: string) => `「${name}」 상품을 판매 중지했습니다.`,
  },
  LIVE: {
    buttonLabel: "판매 재개",
    dialogTitle: "판매 재개 확인",
    confirmLabel: "판매 재개",
    busyLabel: "처리 중…",
    question: (name: string) => `「${name}」 상품의 판매를 재개할까요?`,
    description: "판매 재개하면 쇼핑몰 목록과 상세에 다시 노출됩니다.",
    success: (name: string) => `「${name}」 상품의 판매를 재개했습니다.`,
  },
} as const;

export default function AdminProductsPage() {
  return (
    <Suspense fallback={<ProductsFallback />}>
      <AdminProductsContent />
    </Suspense>
  );
}

function AdminProductsContent() {
  const router = useRouter();
  const routerRef = useRef(router);
  useEffect(() => {
    routerRef.current = router;
  });
  const searchParams = useSearchParams();
  const filter = parseStatus(searchParams.get("status"));
  const stockFilter = parseStockFilter(searchParams.get("stockFilter"));
  const q = (searchParams.get("q") ?? "").trim();
  const page = parsePage(searchParams.get("page"));

  // 입력 중인 검색어를 주소창의 q 와 분리해, 「검색」을 눌러야 조회한다.
  const [draft, setDraft] = useState({ base: q, value: q });
  const keyword = draft.base === q ? draft.value : q;
  const [reloadKey, setReloadKey] = useState(0);
  const [result, setResult] = useState<FetchState | null>(null);
  const [isCsvModalOpen, setIsCsvModalOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<ProductSummary | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [statusTarget, setStatusTarget] = useState<StatusActionTarget | null>(null);
  const [changingStatus, setChangingStatus] = useState(false);
  const [statusError, setStatusError] = useState("");
  const [actionError, setActionError] = useState("");
  const [toastMessage, setToastMessage] = useState("");

  const requestKey = `${filter}|${stockFilter}|${q}|${page}|${reloadKey}`;
  const loading = result?.key !== requestKey;
  const products = result?.key === requestKey ? result.items : [];
  const totalCount = result?.key === requestKey ? result.totalCount : 0;
  const fetchError = result?.key === requestKey ? result.error : "";

  const navigate = (nextStatus: string, nextStockFilter: string, nextQ: string, nextPage: number) => {
    setActionError("");
    router.replace(buildHref(nextStatus, nextStockFilter, nextQ, nextPage), { scroll: false });
  };

  const reload = () => {
    setActionError("");
    setReloadKey((k) => k + 1);
  };

  useEffect(() => {
    if (!toastMessage) return;
    const timer = window.setTimeout(() => setToastMessage(""), 4000);
    return () => window.clearTimeout(timer);
  }, [toastMessage]);

  useEffect(() => {
    let stale = false;
    const query = new URLSearchParams({ status: filter, page: String(page) });
    if (stockFilter !== "ALL") query.set("stockFilter", stockFilter);
    if (q) query.set("q", q);
    fetch(`/api/admin/products?${query}`, { cache: "no-store" })
      .then(async (res) => {
        if (!res.ok) throw new Error(String(res.status));
        const list = (await res.json()) as ProductSummary[];
        if (stale) return;
        const total = Number(res.headers.get("X-Total-Count") ?? list.length);
        // 마지막 쪽의 마지막 상품을 지우면 빈 쪽이 된다 — 남아 있는 마지막 쪽으로 옮긴다.
        if (list.length === 0 && page > 0 && total > 0) {
          const lastPage = Math.max(0, Math.min(page - 1, Math.ceil(total / PRODUCT_PAGE_SIZE) - 1));
          routerRef.current.replace(buildHref(filter, stockFilter, q, lastPage), { scroll: false });
          return;
        }
        setResult({ key: requestKey, items: list, totalCount: total, error: "" });
      })
      .catch(() => {
        if (stale) return;
        setResult({ key: requestKey, items: [], totalCount: 0, error: "상품 목록을 불러오지 못했습니다." });
      });
    return () => {
      stale = true;
    };
  }, [filter, stockFilter, q, page, reloadKey, requestKey]);

  const confirmDelete = async () => {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    setActionError("");
    try {
      const res = await fetch(`/api/admin/products/${deleteTarget.id}`, { method: "DELETE" });
      if (!res.ok) {
        setActionError("상품을 삭제하지 못했습니다. 잠시 뒤 다시 시도해 주세요.");
        return;
      }
      const deletedName = deleteTarget.name;
      setDeleteTarget(null);
      setToastMessage(`「${deletedName}」 상품을 삭제했습니다.`);
      reload();
    } catch {
      setActionError("상품을 삭제하지 못했습니다. 잠시 뒤 다시 시도해 주세요.");
    } finally {
      setDeleting(false);
    }
  };

  const confirmStatusChange = async () => {
    if (!statusTarget || changingStatus) return;
    setChangingStatus(true);
    setStatusError("");
    const { product, nextStatus } = statusTarget;
    try {
      const detailRes = await fetch(`/api/admin/products/${product.id}`, { cache: "no-store" });
      if (!detailRes.ok) {
        setStatusError("상품 상세 정보를 불러오지 못했습니다. 잠시 뒤 다시 시도해 주세요.");
        return;
      }
      const detail = (await detailRes.json()) as ProductDetailForUpdate;
      const putRes = await fetch(`/api/admin/products/${product.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(buildProductStatusUpdatePayload(detail, nextStatus)),
      });
      if (!putRes.ok) {
        setStatusError("상품 상태를 변경하지 못했습니다. 잠시 뒤 다시 시도해 주세요.");
        return;
      }
      setStatusTarget(null);
      setToastMessage(STATUS_ACTION_COPY[nextStatus].success(product.name));
      reload();
    } catch {
      setStatusError("상품 상태를 변경하지 못했습니다. 잠시 뒤 다시 시도해 주세요.");
    } finally {
      setChangingStatus(false);
    }
  };

  const totalPages = Math.max(1, Math.ceil(totalCount / PRODUCT_PAGE_SIZE));
  const tabs = FILTERS.map((f) => ({ label: f.label, href: buildHref(f.value, stockFilter, q, 0) }));
  const currentTabHref = buildHref(filter, stockFilter, q, 0);

  return (
    <div>
      <AdminPageHeader
        title="상품 관리"
        description="판매 중인 상품과 미공개 상품을 조회하고 관리합니다."
        actions={
          <>
            <Button type="button" variant="secondary" onClick={() => setIsCsvModalOpen(true)}>
              CSV 대량 등록
            </Button>
            <Link href="/admin/products/new" className="btn btn-primary">
              상품 추가
            </Link>
          </>
        }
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
          label="상품 상태별 보기"
          linkComponent={Link}
        />

        <form
          role="search"
          className="admin-toolbar"
          onSubmit={(e) => {
            e.preventDefault();
            const nextQ = keyword.trim();
            if (nextQ === q && page === 0) {
              reload();
              return;
            }
            navigate(filter, stockFilter, nextQ, 0);
          }}
        >
          <Select
            aria-label="재고 상태 필터"
            value={stockFilter}
            onChange={(e) => navigate(filter, e.target.value, q, 0)}
            style={{ width: 140 }}
          >
            {STOCK_FILTERS.map((f) => (
              <option key={f.value} value={f.value}>
                {f.label}
              </option>
            ))}
          </Select>
          <Input
            aria-label="상품 이름 검색"
            placeholder="상품 이름"
            value={keyword}
            onChange={(e) => setDraft({ base: q, value: e.target.value })}
            className="admin-grow"
            style={{ maxWidth: 320 }}
          />
          <Button type="submit" variant="secondary">
            검색
          </Button>
          {(q || stockFilter !== "ALL") && (
            <Button
              type="button"
              variant="ghost"
              onClick={() => {
                setDraft({ base: "", value: "" });
                navigate(filter, "ALL", "", 0);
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
              <SkeletonBlock className="skeleton-line" style={{ width: "75%" }} />
            </div>
          </div>
        )}

        {!loading && fetchError && (
          <div className="admin-panel-body" role="alert">
            <div className="admin-stack" style={{ alignItems: "flex-start" }}>
              <p className="m-0" style={{ color: "var(--color-danger)" }}>
                {fetchError}
              </p>
              <Button type="button" variant="secondary" onClick={reload}>
                다시 시도
              </Button>
            </div>
          </div>
        )}

        {!loading && !fetchError && products.length === 0 && (
          <div className="admin-panel-body">
            <EmptyState
              icon={<EmptyBoxIcon />}
              title="조건에 맞는 상품이 없습니다"
              description={q ? "검색어를 지우거나 다른 상태 탭을 선택해 보세요." : "등록된 상품이 없습니다."}
              action={
                q || stockFilter !== "ALL" ? (
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={() => {
                      setDraft({ base: "", value: "" });
                      navigate(filter, "ALL", "", 0);
                    }}
                  >
                    필터 초기화
                  </Button>
                ) : (
                  <Link href="/admin/products/new" className="btn btn-primary">
                    상품 추가
                  </Link>
                )
              }
            />
          </div>
        )}

        {!loading && !fetchError && products.length > 0 && (
          <>
            <Table className="admin-table table-cards product-cards" role="table">
              <thead role="rowgroup">
                <tr role="row">
                  <th role="columnheader">상태</th>
                  <th role="columnheader">이름</th>
                  <th role="columnheader">판매자</th>
                  <th role="columnheader" className="num">가격</th>
                  <th role="columnheader" className="num">재고</th>
                  <th role="columnheader"></th>
                </tr>
              </thead>
              <tbody role="rowgroup">
                {products.map((p) => (
                  <tr role="row" key={p.id}>
                    <td role="cell" className="cell-status">
                      <Tag variant={PRODUCT_STATUS_LABEL[p.status]?.variant ?? "neutral"}>
                        {PRODUCT_STATUS_LABEL[p.status]?.label ?? p.status}
                      </Tag>
                    </td>
                    <td role="cell" className="admin-truncate cell-name">{p.name}</td>
                    <td role="cell" className="cell-seller">{p.sellerName}</td>
                    <td role="cell" className="num cell-price">{p.price.toLocaleString("ko-KR")}원</td>
                    <td role="cell" className="num cell-stock" data-label="재고">
                      <div className="inline-flex items-center gap-1.5 justify-end flex-wrap">
                        <span>{(p.totalStock ?? p.stockQuantity).toLocaleString("ko-KR")}</span>
                        {(p.outOfStockVariantCount ?? 0) > 0 && (
                          <Tag variant="danger">품절 {p.outOfStockVariantCount}</Tag>
                        )}
                        {(p.lowStockVariantCount ?? 0) > 0 && (
                          <Tag variant="warning">임박 {p.lowStockVariantCount}</Tag>
                        )}
                      </div>
                    </td>
                    <td role="cell" className="cell-action" style={{ textAlign: "right", whiteSpace: "nowrap" }}>
                      {p.status === "LIVE" && (
                        <button
                          type="button"
                          onClick={() => {
                            setStatusError("");
                            setStatusTarget({ product: p, nextStatus: "PAUSED" });
                          }}
                          className="btn btn-ghost"
                        >
                          판매 중지
                        </button>
                      )}
                      {p.status === "PAUSED" && (
                        <button
                          type="button"
                          onClick={() => {
                            setStatusError("");
                            setStatusTarget({ product: p, nextStatus: "LIVE" });
                          }}
                          className="btn btn-ghost"
                        >
                          판매 재개
                        </button>
                      )}
                      <Link href={`/admin/inventory?productId=${p.id}`} className="btn btn-ghost">
                        재고 이력
                      </Link>
                      <Link href={`/admin/products/${p.id}/edit`} className="btn btn-ghost">
                        수정
                      </Link>
                      <button
                        type="button"
                        onClick={() => {
                          setActionError("");
                          setDeleteTarget(p);
                        }}
                        className="btn btn-ghost"
                        style={{ color: "var(--color-danger)" }}
                      >
                        삭제
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </Table>

            {totalPages > 1 && (
              <div className="admin-list-foot">
                <span className="text-sm" style={{ fontVariantNumeric: "tabular-nums" }}>
                  {page + 1} / {totalPages}
                </span>
                <Pagination
                  page={page + 1}
                  totalPages={totalPages}
                  onPageChange={(nextOneBased) => navigate(filter, stockFilter, q, nextOneBased - 1)}
                />
              </div>
            )}
          </>
        )}
      </AdminPanel>

      {statusTarget && (
        <Dialog
          title={STATUS_ACTION_COPY[statusTarget.nextStatus].dialogTitle}
          onClose={() => {
            if (!changingStatus) {
              setStatusError("");
              setStatusTarget(null);
            }
          }}
          actions={
            <>
              <Button
                type="button"
                variant="secondary"
                disabled={changingStatus}
                onClick={() => {
                  setStatusError("");
                  setStatusTarget(null);
                }}
              >
                취소
              </Button>
              <Button
                type="button"
                variant="primary"
                disabled={changingStatus}
                onClick={confirmStatusChange}
              >
                {changingStatus
                  ? STATUS_ACTION_COPY[statusTarget.nextStatus].busyLabel
                  : STATUS_ACTION_COPY[statusTarget.nextStatus].confirmLabel}
              </Button>
            </>
          }
        >
          <p className="m-0">
            <strong>{STATUS_ACTION_COPY[statusTarget.nextStatus].question(statusTarget.product.name)}</strong>
          </p>
          <p className="mt-2 mb-0 text-muted text-sm">
            {STATUS_ACTION_COPY[statusTarget.nextStatus].description}
          </p>
          {statusError && (
            <p role="alert" className="mt-3 mb-0 text-sm" style={{ color: "var(--color-danger)" }}>
              {statusError}
            </p>
          )}
        </Dialog>
      )}

      {deleteTarget && (
        <Dialog
          title="상품 삭제 확인"
          onClose={() => !deleting && setDeleteTarget(null)}
          actions={
            <>
              <Button type="button" variant="secondary" disabled={deleting} onClick={() => setDeleteTarget(null)}>
                취소
              </Button>
              <Button
                type="button"
                variant="secondary"
                disabled={deleting}
                onClick={confirmDelete}
                style={{ color: "var(--color-danger)", borderColor: "var(--color-danger)" }}
              >
                {deleting ? "삭제 중…" : "삭제"}
              </Button>
            </>
          }
        >
          <p className="m-0">
            <strong>「{deleteTarget.name}」</strong> 상품을 삭제할까요?
          </p>
          <p className="mt-2 mb-0 text-muted text-sm">
            삭제하면 되돌릴 수 없습니다. 잠시 내리려면 상태를 「판매 중지」나 「보관」으로 바꾸세요.
          </p>
        </Dialog>
      )}

      {toastMessage && <Toast variant="success">{toastMessage}</Toast>}

      <CsvImportModal
        isOpen={isCsvModalOpen}
        onClose={() => setIsCsvModalOpen(false)}
        onSuccess={() => reload()}
      />
    </div>
  );
}
