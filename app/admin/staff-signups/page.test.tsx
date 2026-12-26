// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

import StaffSignupsPage from "./page";
import type { StaffSignup } from "@/lib/staff-signups";

const pending: StaffSignup = {
  publicId: "019b4000-0000-7000-8000-000000000001",
  email: "staff@example.com",
  name: "김직원",
  status: "PENDING",
  roles: [],
  accountReady: false,
  submittedAt: "2026-12-26T00:00:00Z",
  decidedAt: null,
};

function stub(items: StaffSignup[], decide: () => Response = () => Response.json({})) {
  const fn = vi.fn(async (_url: string, init?: RequestInit) =>
    init?.method === "POST" ? decide() : Response.json(items, { headers: { "X-Total-Count": String(items.length) } }),
  );
  vi.stubGlobal("fetch", fn);
  return () => fn.mock.calls.filter(([, init]) => init?.method === "POST");
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("직원 가입 신청 심사 화면", () => {
  it("역할을 고르지 않으면 승인하지 않고, 고른 역할로 승인한다", async () => {
    const posts = stub([pending]);
    render(<StaffSignupsPage />);
    fireEvent.click(await screen.findByRole("button", { name: "김직원 승인" }));
    const dialog = within(screen.getByRole("dialog"));
    fireEvent.click(dialog.getByRole("button", { name: "승인" }));
    expect(dialog.getByRole("alert").textContent).toBe("역할을 하나 이상 선택해 주세요.");
    expect(posts()).toHaveLength(0);

    fireEvent.click(dialog.getByLabelText("주문 담당"));
    fireEvent.click(dialog.getByRole("button", { name: "승인" }));
    await screen.findByText("김직원 님의 가입을 승인했습니다.");
    expect(posts()[0][0]).toBe(`/api/admin/staff-signups/${pending.publicId}/approve`);
    expect(JSON.parse(String(posts()[0][1]!.body))).toEqual({ roles: ["ORDER_MANAGER"] });
  });

  it("반려가 거부되면 서버가 준 이유를 보인다", async () => {
    stub([pending], () => Response.json({ error: "이미 처리된 신청입니다." }, { status: 409 }));
    render(<StaffSignupsPage />);
    fireEvent.click(await screen.findByRole("button", { name: "김직원 반려" }));
    const dialog = within(screen.getByRole("dialog"));
    fireEvent.click(dialog.getByRole("button", { name: "반려" }));
    expect((await dialog.findByRole("alert")).textContent).toBe("이미 처리된 신청입니다.");
  });

  it("계정 생성이 끝나지 않은 승인은 처음 정한 역할로만 다시 할 수 있다", async () => {
    stub([{ ...pending, status: "APPROVED", roles: ["PARTNER"] }]);
    render(<StaffSignupsPage />);
    expect(await screen.findByText("계정 생성이 끝나지 않았습니다")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "김직원 반려" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "김직원 승인" }));
    const box = within(screen.getByRole("dialog")).getByLabelText("입점 담당") as HTMLInputElement;
    expect(box.checked).toBe(true);
    expect(box.closest("fieldset")!.disabled).toBe(true);
  });
});
