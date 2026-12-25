// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import ProductForm from "./ProductForm";

const pushMock = vi.fn();
const refreshMock = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: pushMock, refresh: refreshMock }),
}));

const sampleProduct = {
  id: 10,
  name: "테스트 상품",
  description: "설명",
  price: 10000,
  stockQuantity: 5,
  listPrice: 12000,
  ratingAvg: null,
  reviewCount: null,
  shippingBadge: "최적 배송",
  freeShipping: false,
  brand: "PosSelect",
  status: "LIVE",
  category: { id: 1, name: "의류" },
  images: [{ imageUrl: "https://example.com/a.jpg" }],
  variants: [{ active: true }],
};

describe("ProductForm (#125)", () => {
  beforeEach(() => {
    pushMock.mockReset();
    refreshMock.mockReset();
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("필수 입력 누락 시 칸 아래에 오류를 표시하고 저장 요청을 보내지 않는다", async () => {
    const fetchMock = vi.fn(async (url: string) => {
      if (url === "/api/admin/categories") {
        return Response.json([{ id: 1, name: "의류", parentId: null }]);
      }
      return Response.json({});
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<ProductForm />);
    await screen.findByRole("option", { name: "의류" });

    fireEvent.click(screen.getByRole("button", { name: "저장" }));

    expect(await screen.findByText("카테고리를 선택해 주세요.")).toBeInTheDocument();
    expect(screen.getByText("상품 이름을 입력해 주세요.")).toBeInTheDocument();
    expect(screen.getByText("가격은 0 이상 숫자로 입력해 주세요.")).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("수정 후 저장하지 않고 나가려 하면 확인 창을 띄우고, 저장하면 토스트를 표시한다", async () => {
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (url === "/api/admin/categories") {
        return Response.json([{ id: 1, name: "의류", parentId: null }]);
      }
      if (url === "/api/admin/products/10" && !init?.method) {
        return Response.json(sampleProduct);
      }
      if (url === "/api/admin/products/10" && init?.method === "PUT") {
        return Response.json({ id: 10 });
      }
      return new Response(null, { status: 404 });
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<ProductForm productId={10} />);
    const nameInput = await screen.findByDisplayValue("테스트 상품");

    fireEvent.change(nameInput, { target: { value: "수정된 상품" } });
    expect(screen.getByText("저장하지 않은 변경이 있습니다.")).toBeInTheDocument();

    // 저장하지 않고 뒤로 가기 링크 클릭 → 확인 창
    fireEvent.click(screen.getByRole("link", { name: /상품 관리/ }));
    expect(await screen.findByRole("dialog", { name: "저장하지 않은 변경이 있습니다" })).toBeInTheDocument();
    expect(pushMock).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "계속 편집" }));
    expect(screen.queryByRole("dialog")).toBeNull();

    // 저장 → 토스트
    fireEvent.click(screen.getByRole("button", { name: "저장" }));
    expect(await screen.findByText("상품을 저장했습니다.")).toBeInTheDocument();
    expect(refreshMock).toHaveBeenCalled();
    expect(screen.queryByText("저장하지 않은 변경이 있습니다.")).toBeNull();
  });

  it("이미지 업로드 실패 시 alert 대신 화면 안 오류 영역을 보여 준다", async () => {
    const alertSpy = vi.spyOn(window, "alert").mockImplementation(() => {});
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (url === "/api/admin/categories") {
          return Response.json([{ id: 1, name: "의류", parentId: null }]);
        }
        if (url === "/api/admin/upload") {
          return Response.json({ error: "JPG, PNG, WEBP 이미지만 올릴 수 있습니다." }, { status: 415 });
        }
        return Response.json({});
      }),
    );

    render(<ProductForm />);
    await screen.findByRole("option", { name: "의류" });

    const fileInput = screen.getByLabelText("사진 파일 업로드");
    const file = new File(["bad"], "bad.gif", { type: "image/gif" });
    fireEvent.change(fileInput, { target: { files: [file] } });

    expect(await screen.findByText("일부 이미지를 올리지 못했습니다.")).toBeInTheDocument();
    expect(screen.getByText(/bad\.gif: JPG, PNG, WEBP 이미지만 올릴 수 있습니다\./)).toBeInTheDocument();
    expect(alertSpy).not.toHaveBeenCalled();
  });

  it("판매 상태를 변경해 저장하면 PUT 본문에 status가 포함되고 ratingAvg/reviewCount는 생략된다 (#142)", async () => {
    let sentBody: Record<string, unknown> | null = null;
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (url === "/api/admin/categories") {
        return Response.json([{ id: 1, name: "의류", parentId: null }]);
      }
      if (url === "/api/admin/products/10" && !init?.method) {
        return Response.json({
          ...sampleProduct,
          ratingAvg: 4.6,
          reviewCount: 12,
        });
      }
      if (url === "/api/admin/products/10" && init?.method === "PUT") {
        sentBody = JSON.parse(String(init.body)) as Record<string, unknown>;
        return Response.json({ id: 10 });
      }
      return new Response(null, { status: 404 });
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<ProductForm productId={10} />);
    await screen.findByDisplayValue("테스트 상품");

    // 리뷰 집계는 읽기 전용 안내로만 보인다
    expect(screen.getByText("리뷰 집계(읽기 전용): 평점 4.6 · 리뷰 12건")).toBeInTheDocument();

    const statusSelect = screen.getByRole("combobox", { name: "판매 상태" });
    expect(statusSelect).toHaveValue("LIVE");

    fireEvent.change(statusSelect, { target: { value: "PAUSED" } });
    expect(screen.getByText("저장하지 않은 변경이 있습니다.")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "저장" }));
    expect(await screen.findByText("상품을 저장했습니다.")).toBeInTheDocument();

    expect(sentBody).not.toBeNull();
    expect(sentBody!.status).toBe("PAUSED");
    expect("ratingAvg" in sentBody!).toBe(false);
    expect("reviewCount" in sentBody!).toBe(false);
  });
});
