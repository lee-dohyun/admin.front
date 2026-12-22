import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import LoginPage from "./page";

const { pushMock, refreshMock } = vi.hoisted(() => ({
  pushMock: vi.fn(),
  refreshMock: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: pushMock, refresh: refreshMock }),
}));

describe("app/login/page.tsx — 로그인 후 운영 홈(/admin) 이동 (admin.front#107)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("로그인 성공 시 /admin/products가 아니라 운영 홈(/admin)으로 이동한다", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ ok: true }), { status: 200 }),
    );

    render(<LoginPage />);

    fireEvent.change(screen.getByPlaceholderText("아이디"), { target: { value: "staff-order" } });
    fireEvent.change(screen.getByPlaceholderText("비밀번호"), { target: { value: "secret" } });
    fireEvent.click(screen.getByRole("button", { name: "로그인" }));

    await waitFor(() => {
      expect(pushMock).toHaveBeenCalledWith("/admin");
      expect(refreshMock).toHaveBeenCalledTimes(1);
    });
  });

  it("로그인 실패 시 오류 문구를 표시하고 이동하지 않는다", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ error: "invalid credentials" }), { status: 401 }),
    );

    render(<LoginPage />);

    fireEvent.change(screen.getByPlaceholderText("아이디"), { target: { value: "wrong" } });
    fireEvent.change(screen.getByPlaceholderText("비밀번호"), { target: { value: "wrong" } });
    fireEvent.click(screen.getByRole("button", { name: "로그인" }));

    expect(
      await screen.findByText("아이디 또는 비밀번호가 올바르지 않습니다."),
    ).toBeInTheDocument();
    expect(pushMock).not.toHaveBeenCalled();
  });
});
