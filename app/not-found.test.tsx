import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import NotFound from "./not-found";

describe("app/not-found.tsx", () => {
  afterEach(() => {
    cleanup();
  });

  it("404 안내 문구와 관리자 홈으로 가는 링크를 보여준다", () => {
    render(<NotFound />);

    expect(screen.getByText("페이지를 찾을 수 없습니다")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "관리자 홈으로" })).toHaveAttribute(
      "href",
      "/admin/products",
    );
  });
});
