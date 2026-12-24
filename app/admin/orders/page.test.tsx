// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { AdminOrder } from "@/lib/orders";
import AdminOrdersPage from "./page";

const mockReplace = vi.fn();
let mockSearch = "";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: mockReplace }),
  useSearchParams: () => new URLSearchParams(mockSearch),
}));

function makeOrder(id: number, overrides: Partial<AdminOrder> = {}): AdminOrder {
  return {
    id,
    customerEmail: `user${id}@example.com`,
    ordererName: `주문자${id}`,
    ordererPhone: `010-0000-0${id}`,
    status: "PAID",
    totalPrice: 30000,
    itemCount: 1,
    createdAt: "2026-12-24T01:00:00",
    ...overrides,
  };
}

function pageResponse(content: AdminOrder[], totalElements = content.length, page = 0, totalPages = 1) {
  return new Response(JSON.stringify({ content, page, size: 20, totalElements, totalPages }), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
}

describe("AdminOrdersPage", () => {
  beforeEach(() => {
    mockSearch = "";
    mockReplace.mockReset();
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("주소창 쿼리(?q=&status=)를 즉시 조회에 반영하고 입력칸에 채운다", async () => {
    mockSearch = "status=PAID&q=%EA%B9%80%ED%95%98%EB%82%98";
    const fetchMock = vi.fn().mockResolvedValueOnce(pageResponse([makeOrder(1048, { ordererName: "김하나" })]));
    vi.stubGlobal("fetch", fetchMock);

    render(<AdminOrdersPage />);

    await screen.findByText("#1048");
    expect(fetchMock).toHaveBeenCalledWith("/api/admin/orders?status=PAID&q=%EA%B9%80%ED%95%98%EB%82%98");
    expect(screen.getByLabelText("주문 검색")).toHaveValue("김하나");
    expect(screen.getByRole("link", { name: /결제 완료/ })).toHaveAttribute("aria-current", "page");
    // 표 행 안에는 인라인 택배사·운송장 입력칸이 없어야 한다.
    expect(screen.queryByPlaceholderText("택배사")).toBeNull();
    expect(screen.queryByPlaceholderText("운송장번호")).toBeNull();
  });

  it("여러 주문을 선택해 주문별 운송장을 등록하고, 일부 실패하면 실패한 주문만 남긴다", async () => {
    const orders = [
      makeOrder(101, { ordererName: "김하나", status: "PAID" }),
      makeOrder(102, { ordererName: "이두리", status: "PAID" }),
      makeOrder(103, { ordererName: "박세찬", status: "SHIPPED" }),
    ];
    const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url === "/api/admin/orders" && !init?.method) {
        return Promise.resolve(pageResponse(orders));
      }
      if (url === "/api/admin/orders/101/shipment") {
        return Promise.resolve(new Response("{}", { status: 200 }));
      }
      if (url === "/api/admin/orders/102/shipment") {
        return Promise.resolve(new Response('{"message":"이미 배송이 등록된 주문입니다."}', { status: 409 }));
      }
      return Promise.reject(new Error(`unexpected fetch: ${url}`));
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<AdminOrdersPage />);
    await screen.findByText("#101");

    // 배송중 주문은 선택할 수 없다.
    expect(screen.getByLabelText("주문 103 선택")).toBeDisabled();

    fireEvent.click(screen.getByLabelText("주문 101 선택"));
    fireEvent.click(screen.getByLabelText("주문 102 선택"));

    const bulkBar = screen.getByRole("region", { name: "선택한 항목 작업" });
    expect(bulkBar).toHaveTextContent("2건 선택");
    fireEvent.click(within(bulkBar).getByRole("button", { name: "운송장 등록" }));

    const dialog = screen.getByRole("dialog", { name: "운송장 등록 (2건)" });
    // 주문마다 택배사와 운송장번호 입력칸을 따로 제공한다.
    fireEvent.change(within(dialog).getByLabelText(/주문 #101 · 김하나 택배사/), { target: { value: "CJ대한통운" } });
    fireEvent.change(within(dialog).getByLabelText(/주문 #101 · 김하나 운송장번호/), { target: { value: "111111111111" } });
    fireEvent.change(within(dialog).getByLabelText(/주문 #102 · 이두리 택배사/), { target: { value: "한진택배" } });
    fireEvent.change(within(dialog).getByLabelText(/주문 #102 · 이두리 운송장번호/), { target: { value: "222222222222" } });

    fireEvent.click(within(dialog).getByRole("button", { name: "2건 등록" }));

    await waitFor(() => {
      expect(screen.getByRole("dialog", { name: "운송장 등록" })).toBeInTheDocument();
    });
    expect(screen.queryByLabelText(/주문 #101 · 김하나 운송장번호/)).toBeNull();
    expect(screen.getByLabelText(/주문 #102 · 이두리 운송장번호/)).toHaveValue("222222222222");
    expect(screen.getByText("이미 배송이 등록된 주문입니다.")).toBeInTheDocument();
    expect(screen.getByText("운송장 1건 등록, 1건 실패")).toBeInTheDocument();

    // 선택 상태에도 실패한 주문(#102)만 남는다.
    expect(screen.getByRole("region", { name: "선택한 항목 작업" })).toHaveTextContent("1건 선택");

    // 각 주문 API에 서로 다른 운송장번호가 전달됐다.
    const call101 = fetchMock.mock.calls.find(([url]) => String(url) === "/api/admin/orders/101/shipment");
    const call102 = fetchMock.mock.calls.find(([url]) => String(url) === "/api/admin/orders/102/shipment");
    expect(JSON.parse(String(call101?.[1]?.body))).toEqual({ carrier: "CJ대한통운", trackingNumber: "111111111111" });
    expect(JSON.parse(String(call102?.[1]?.body))).toEqual({ carrier: "한진택배", trackingNumber: "222222222222" });
  });

  it("결과 없음과 조회 실패 상태를 구분해 표시한다", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response("error", { status: 500 }))
      .mockResolvedValueOnce(pageResponse([]));
    vi.stubGlobal("fetch", fetchMock);

    render(<AdminOrdersPage />);

    await screen.findByText("주문을 불러오지 못했습니다");
    fireEvent.click(screen.getByRole("button", { name: "다시 시도" }));

    await screen.findByText("조건에 맞는 주문이 없습니다");
    expect(screen.getByRole("button", { name: "조건 초기화" })).toBeInTheDocument();
  });
});
