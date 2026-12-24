import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import LoginPage from "./page";

const { pushMock, refreshMock, searchParamsRef } = vi.hoisted(() => ({
  pushMock: vi.fn(),
  refreshMock: vi.fn(),
  searchParamsRef: { current: new URLSearchParams() },
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: pushMock, refresh: refreshMock }),
  useSearchParams: () => searchParamsRef.current,
}));

describe("app/login/page.tsx — 로그인 후 이동 (admin.front#107, #129)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    searchParamsRef.current = new URLSearchParams();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("next 파라미터가 없으면 운영 홈(/admin)으로 이동한다", async () => {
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

  it("안전한 next 파라미터(/admin/products?page=2)가 있으면 해당 경로로 복귀한다", async () => {
    searchParamsRef.current = new URLSearchParams("next=%2Fadmin%2Fproducts%3Fpage%3D2");
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ ok: true }), { status: 200 }),
    );

    render(<LoginPage />);

    fireEvent.change(screen.getByPlaceholderText("아이디"), { target: { value: "staff-product" } });
    fireEvent.change(screen.getByPlaceholderText("비밀번호"), { target: { value: "secret" } });
    fireEvent.click(screen.getByRole("button", { name: "로그인" }));

    await waitFor(() => {
      expect(pushMock).toHaveBeenCalledWith("/admin/products?page=2");
    });
  });

  it("외부 주소 next 파라미터(//evil.com)는 차단하고 /admin으로 이동한다", async () => {
    searchParamsRef.current = new URLSearchParams("next=%2F%2Fevil.com");
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ ok: true }), { status: 200 }),
    );

    render(<LoginPage />);

    fireEvent.change(screen.getByPlaceholderText("아이디"), { target: { value: "staff-order" } });
    fireEvent.change(screen.getByPlaceholderText("비밀번호"), { target: { value: "secret" } });
    fireEvent.click(screen.getByRole("button", { name: "로그인" }));

    await waitFor(() => {
      expect(pushMock).toHaveBeenCalledWith("/admin");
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
