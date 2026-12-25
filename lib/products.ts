/**
 * 관리자 상품 목록(admin.front#50) 및 상태 변경(admin.front#142) 순수 로직 —
 * 네트워크·Next 에 의존하지 않는다(단위 테스트 대상).
 * 상태 값은 product.api ProductStatus 와 같아야 한다.
 */
export const PRODUCT_STATUSES = ["DRAFT", "LIVE", "PAUSED", "ARCHIVED"] as const;
/** 관리자 상품 폼 셀렉트에 표시할 상태 순서(운영 빈도순). */
export const EDITABLE_PRODUCT_STATUSES: readonly ProductStatus[] = [
  "LIVE",
  "PAUSED",
  "DRAFT",
  "ARCHIVED",
];
/** 관리자 상품 목록 한 쪽의 상품 수(product.api 상한은 100). */
export const PRODUCT_PAGE_SIZE = 50;

export type ProductStatus = (typeof PRODUCT_STATUSES)[number];

export const PRODUCT_STATUS_LABEL: Record<
  ProductStatus,
  { label: string; variant: "accent" | "success" | "warning" | "danger" | "neutral" | "outline" }
> = {
  DRAFT: { label: "미공개", variant: "outline" },
  LIVE: { label: "판매 중", variant: "success" },
  PAUSED: { label: "판매 중지", variant: "warning" },
  ARCHIVED: { label: "보관", variant: "neutral" },
};

/**
 * 목록 필터 값 검증. product.api 는 모르는 값에 `ProductStatus.valueOf` 가 터져 500 을 낸다 —
 * 그 앞에서 허용 목록으로 거른다. 빈 값·"ALL" 은 전체(null).
 */
export function parseProductStatusFilter(raw: string | null): ProductStatus | null | "invalid" {
  if (raw === null || raw === "" || raw === "ALL") return null;
  return isProductStatus(raw) ? raw : "invalid";
}

/**
 * 문자열이 `product.api`가 허용하는 상품 상태인지 확인한다.
 *
 * 모르는 값이 `PUT /api/products/{id}` 로 넘어가면 서버의 `ProductStatus.valueOf`가
 * 예외를 내므로, 폼과 빠른 상태 변경 직전에 허용 목록으로 좁힌다.
 *
 * @author leedohyun
 * @since 2026-12-25
 * @see {@link https://github.com/lee-dohyun/admin.front/issues/142}
 */
export function isProductStatus(raw: unknown): raw is ProductStatus {
  return typeof raw === "string" && (PRODUCT_STATUSES as readonly string[]).includes(raw);
}

/** `GET /api/admin/products/[id]` 응답에서 상태 변경 PUT 본문 조립에 필요한 필드. */
export interface ProductDetailForUpdate {
  category: { id: number };
  name: string;
  description?: string | null;
  price: number;
  stockQuantity: number;
  images?: { imageUrl: string }[];
  listPrice?: number | null;
  shippingBadge?: string | null;
  freeShipping?: boolean;
  brand?: string | null;
}

/**
 * 목록 빠른 상태 변경(`판매 중지`/`판매 재개`)용 `PUT /api/admin/products/[id]` 본문을 조립한다.
 *
 * 목록 응답에는 설명·이미지·정가·브랜드 등이 없어 바로 PUT 하면 기존 값이 덮어써진다.
 * 따라서 상세 응답의 현재 필드를 유지한 채 `status`만 바꾸고, 서버가 소유하는 리뷰 집계
 * (`ratingAvg`·`reviewCount`)와 판매자(`sellerId`)는 의도적으로 생략한다.
 *
 * @author leedohyun
 * @since 2026-12-25
 * @see {@link https://github.com/lee-dohyun/admin.front/issues/142}
 */
export function buildProductStatusUpdatePayload(
  detail: ProductDetailForUpdate,
  nextStatus: ProductStatus,
) {
  return {
    categoryId: Number(detail.category.id),
    name: detail.name,
    description: detail.description ?? null,
    price: Number(detail.price),
    stockQuantity: Number(detail.stockQuantity),
    imageUrls: Array.isArray(detail.images)
      ? detail.images.map((img) => img.imageUrl)
      : [],
    listPrice: detail.listPrice != null ? Number(detail.listPrice) : null,
    shippingBadge: detail.shippingBadge ?? null,
    freeShipping: Boolean(detail.freeShipping),
    brand: detail.brand ?? null,
    status: nextStatus,
  };
}
