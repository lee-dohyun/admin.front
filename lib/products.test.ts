import { describe, expect, it } from "vitest";
import {
  PRODUCT_STATUSES,
  PRODUCT_STATUS_LABEL,
  buildProductStatusUpdatePayload,
  isProductStatus,
  parseProductStatusFilter,
} from "./products";

describe("parseProductStatusFilter", () => {
  it("빈 값과 ALL 은 전체(null)", () => {
    expect(parseProductStatusFilter(null)).toBeNull();
    expect(parseProductStatusFilter("")).toBeNull();
    expect(parseProductStatusFilter("ALL")).toBeNull();
  });

  it("알려진 상태는 그대로", () => {
    expect(parseProductStatusFilter("DRAFT")).toBe("DRAFT");
    expect(parseProductStatusFilter("LIVE")).toBe("LIVE");
  });

  it("모르는 값은 invalid — product.api 로 넘기면 500 이 난다", () => {
    expect(parseProductStatusFilter("live")).toBe("invalid");
    expect(parseProductStatusFilter("IN_REVIEW")).toBe("invalid");
  });
});

describe("isProductStatus", () => {
  it("허용된 상태 문자열만 true를 반환한다", () => {
    for (const s of PRODUCT_STATUSES) expect(isProductStatus(s)).toBe(true);
    expect(isProductStatus("live")).toBe(false);
    expect(isProductStatus("IN_REVIEW")).toBe(false);
    expect(isProductStatus(null)).toBe(false);
  });
});

describe("buildProductStatusUpdatePayload", () => {
  it("기존 필드를 보존하고 status만 바꾸며 ratingAvg/reviewCount/sellerId는 생략한다", () => {
    const payload = buildProductStatusUpdatePayload(
      {
        category: { id: 3 },
        name: "텀블러",
        description: "보온 보냉",
        price: 15000,
        stockQuantity: 10,
        images: [{ imageUrl: "https://example.com/1.jpg" }, { imageUrl: "https://example.com/2.jpg" }],
        listPrice: 20000,
        shippingBadge: "최적 배송",
        freeShipping: true,
        brand: "PosSelect",
      },
      "PAUSED",
    );

    expect(payload).toEqual({
      categoryId: 3,
      name: "텀블러",
      description: "보온 보냉",
      price: 15000,
      stockQuantity: 10,
      imageUrls: ["https://example.com/1.jpg", "https://example.com/2.jpg"],
      listPrice: 20000,
      shippingBadge: "최적 배송",
      freeShipping: true,
      brand: "PosSelect",
      status: "PAUSED",
    });
    expect("ratingAvg" in payload).toBe(false);
    expect("reviewCount" in payload).toBe(false);
    expect("sellerId" in payload).toBe(false);
  });
});

describe("PRODUCT_STATUS_LABEL", () => {
  it("모든 상태에 라벨이 있다", () => {
    for (const s of PRODUCT_STATUSES) expect(PRODUCT_STATUS_LABEL[s].label).toBeTruthy();
  });
});
