import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { isSafeHref, MarkdownContent } from "./markdown";

describe("isSafeHref", () => {
  it("http, https, 단일 슬래시 상대 경로만 허용한다", () => {
    expect(isSafeHref("https://admin.posselect.com/admin/guides")).toBe(true);
    expect(isSafeHref("/admin/orders")).toBe(true);
    expect(isSafeHref("//evil.example.com")).toBe(false);
    expect(isSafeHref("javascript:alert(1)")).toBe(false);
  });
});

describe("MarkdownContent", () => {
  it("표·목록·링크를 안전하게 렌더링하고 javascript: 링크를 차단한다", () => {
    const md = `## 절차
1. [검수 화면](/admin/submissions) 열기
2. [차단](javascript:alert(1))

| 상태 | 설명 |
|---|---|
| 승인 | 노출됨 |
`;
    const { container } = render(<MarkdownContent markdown={md} />);
    expect(screen.getByRole("heading", { level: 2, name: "절차" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "검수 화면" })).toHaveAttribute(
      "href",
      "/admin/submissions"
    );
    expect(container.querySelectorAll("a")).toHaveLength(1);
    expect(screen.getByRole("table")).toBeInTheDocument();
  });
});
