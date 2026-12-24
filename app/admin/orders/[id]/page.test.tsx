// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { OrderDetail } from "@/lib/orders";
import AdminOrderDetailPage from "./page";

let mockId = "1048";
let mockBack = "";

vi.mock("next/navigation", () => ({
  useParams: () => ({ id: mockId }),
  useSearchParams: () => new URLSearchParams(mockBack ? `back=${encodeURIComponent(mockBack)}` : ""),
}));

function makeDetail(overrides: Partial<OrderDetail> = {}): OrderDetail {
  return {
    id: 1048,
    ordererName: "김하나",
    ordererPhone: "010-0000-0101",
    recipientName: "김하나",
    recipientPhone: "010-0000-0101",
    zipCode: "00000",
    address1: "서울시 중구 예시로 1",
    address2: "101호",
    shippingAddress: "서울시 중구 예시로 1 101호",
    status: "PAID",
    totalPrice: 49000,
    subtotalPrice: 50000,
    discountAmount: 1000,
    shippingFee: 0,
    shipment: null,
    gradeCode: null,
    items: [{ orderItemId: 1, productName: "무선 이어폰", price: 50000, quantity: 1, claimedQuantity: 0 }],
    createdAt: "2026-12-24T01:00:00",
    paidAt: "2026-12-24T01:01:00",
    claims: [],
    refund: null,
    ...overrides,
  };
}

describe("AdminOrderDetailPage", () => {
  beforeEach(() => {
    mockId = "1048";
    mockBack = "status=PAID";
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("상세에서 운송장 등록 창을 열어 바로 출고 처리한다", async () => {
    const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url === "/api/admin/orders/1048" && !init?.method) {
        return Promise.resolve(new Response(JSON.stringify(makeDetail()), { status: 200 }));
      }
      if (url === "/api/admin/orders/1048/shipment" && init?.method === "POST") {
        return Promise.resolve(new Response("{}", { status: 200 }));
      }
      return Promise.reject(new Error(`unexpected fetch: ${url}`));
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<AdminOrderDetailPage />);

    await screen.findByText("주문 #1048");
    expect(screen.getByRole("link", { name: /주문 관리/ })).toHaveAttribute("href", "/admin/orders?status=PAID");

    fireEvent.click(screen.getByRole("button", { name: "운송장 등록" }));
    const dialog = screen.getByRole("dialog", { name: "운송장 등록" });
    fireEvent.change(within(dialog).getByLabelText(/택배사/), { target: { value: "CJ대한통운" } });
    fireEvent.change(within(dialog).getByLabelText(/운송장번호/), { target: { value: "987654321012" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "등록" }));

    await waitFor(() => {
      expect(screen.getByText("주문 #1048 운송장을 등록했습니다.")).toBeInTheDocument();
    });
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("배송중 주문은 상세에서 바로 배송완료 처리할 수 있다", async () => {
    const shippedOrder = makeDetail({
      status: "SHIPPED",
      shipment: {
        carrier: "CJ대한통운",
        trackingNumber: "123456789012",
        status: "SHIPPED",
        shippedAt: "2026-12-24T02:00:00",
        deliveredAt: null,
      },
    });
    const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url === "/api/admin/orders/1048" && !init?.method) {
        return Promise.resolve(new Response(JSON.stringify(shippedOrder), { status: 200 }));
      }
      if (url === "/api/admin/orders/1048/shipment/deliver" && init?.method === "PUT") {
        return Promise.resolve(new Response("{}", { status: 200 }));
      }
      return Promise.reject(new Error(`unexpected fetch: ${url}`));
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<AdminOrderDetailPage />);

    await screen.findByText("CJ대한통운");
    fireEvent.click(screen.getByRole("button", { name: "배송완료 처리" }));

    await waitFor(() => {
      expect(screen.getByText("주문 #1048을(를) 배송완료로 처리했습니다.")).toBeInTheDocument();
    });
  });

  it("전체 환불은 확인 창에서 주문번호와 금액을 보여 주고 실행한다", async () => {
    const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url === "/api/admin/orders/1048" && !init?.method) {
        return Promise.resolve(new Response(JSON.stringify(makeDetail()), { status: 200 }));
      }
      if (url === "/api/admin/orders/1048/refund" && init?.method === "POST") {
        return Promise.resolve(new Response("{}", { status: 200 }));
      }
      return Promise.reject(new Error(`unexpected fetch: ${url}`));
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<AdminOrderDetailPage />);
    await screen.findByText("주문 #1048");

    fireEvent.click(screen.getByRole("button", { name: "전체 환불" }));
    const dialog = screen.getByRole("dialog", { name: "전체 환불 확인" });
    expect(dialog).toHaveTextContent("#1048");
    expect(dialog).toHaveTextContent("49,000원");
    expect(dialog).toHaveTextContent("되돌릴 수 없습니다.");

    // 사유 없이 제출하면 창 안에서 안내한다.
    fireEvent.click(within(dialog).getByRole("button", { name: "전체 환불" }));
    expect(within(dialog).getByText("환불 사유를 입력하세요. 고객에게 보내는 환불 안내 메일에 들어갑니다.")).toBeInTheDocument();

    fireEvent.change(within(dialog).getByLabelText(/환불 사유/), { target: { value: "고객 요청 전체 환불" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "전체 환불" }));

    await waitFor(() => {
      expect(screen.getByText("주문 #1048을(를) 전체 환불했습니다.")).toBeInTheDocument();
    });
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
