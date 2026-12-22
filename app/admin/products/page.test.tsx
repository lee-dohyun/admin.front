// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import AdminProductsPage from "./page";

function product(id: number) {
  return {
    id,
    name: `상품 ${id}`,
    price: 1000,
    stockQuantity: 1,
    thumbnailUrl: null,
    status: "LIVE",
    sellerId: 1,
    sellerName: "PosSelect",
  };
}

function respond(list: unknown[], total: number) {
  return Promise.resolve(
    new Response(JSON.stringify(list), {
      headers: { "Content-Type": "application/json", "X-Total-Count": String(total) },
    }),
  );
}

describe("AdminProductsPage", () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("다음 쪽을 조회하고, 검색하면 첫 쪽부터 다시 조회한다", async () => {
    const fetchMock = vi.fn().mockImplementation(() => respond([product(1)], 131));
    vi.stubGlobal("fetch", fetchMock);
    render(<AdminProductsPage />);

    await screen.findByText("1 / 3");
    fireEvent.click(screen.getByRole("button", { name: "다음" }));
    await screen.findByText("2 / 3");
    await waitFor(() => expect(fetchMock.mock.lastCall?.[0]).toContain("page=1"));

    fireEvent.change(screen.getByLabelText("상품 이름 검색"), { target: { value: "컵" } });
    fireEvent.click(screen.getByRole("button", { name: "검색" }));
    await waitFor(() =>
      expect(fetchMock.mock.lastCall?.[0]).toContain(`page=0&q=${encodeURIComponent("컵")}`),
    );
  });

  it("보던 쪽이 비면 남아 있는 마지막 쪽으로 옮긴다", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn()
        .mockImplementationOnce(() => respond([product(51)], 51))
        .mockImplementationOnce(() => respond([], 50))
        .mockImplementation(() => respond([product(50)], 50)),
    );
    render(<AdminProductsPage />);

    await screen.findByText("1 / 2");
    fireEvent.click(screen.getByRole("button", { name: "다음" }));

    await screen.findByText("상품 50");
    expect(screen.queryByText("2 / 1")).toBeNull();
  });
});
