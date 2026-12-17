import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import GlobalError from "./global-error";

describe("app/global-error.tsx", () => {
  beforeEach(() => {
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("오류 안내 문구, 다시 시도 버튼, 관리자 홈 링크를 렌더링한다", () => {
    render(<GlobalError error={new Error("root crash")} reset={vi.fn()} />);

    expect(screen.getByText("일시적인 오류가 발생했습니다")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "다시 시도" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "관리자 홈" })).toHaveAttribute(
      "href",
      "/admin/products",
    );
  });

  it("다시 시도 버튼 클릭 시 reset()을 호출한다", () => {
    const reset = vi.fn();
    render(<GlobalError error={new Error("root crash")} reset={reset} />);

    fireEvent.click(screen.getByRole("button", { name: "다시 시도" }));

    expect(reset).toHaveBeenCalledTimes(1);
  });

  it("digest가 있으면 오류 코드를 노출하고 콘솔에 기록한다", () => {
    const error = Object.assign(new Error("root crash"), { digest: "global-400" });
    render(<GlobalError error={error} reset={vi.fn()} />);

    expect(screen.getByText("오류 코드: global-400")).toBeInTheDocument();
    expect(console.error).toHaveBeenCalledWith(
      expect.stringContaining("[Admin/GlobalError]"),
      "global-400",
      expect.any(String),
      "root crash",
      expect.any(String),
    );
  });

  it("digest가 없으면 오류 코드 줄을 렌더링하지 않는다", () => {
    render(<GlobalError error={new Error("root crash")} reset={vi.fn()} />);

    expect(screen.queryByText(/오류 코드/)).not.toBeInTheDocument();
  });
});
