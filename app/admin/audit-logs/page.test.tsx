// @vitest-environment jsdom
import { useSyncExternalStore } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

let currentUrl = "/admin/audit-logs";
const listeners = new Set<() => void>();
const setUrl = (url: string) => {
  currentUrl = url;
  listeners.forEach((fn) => fn());
};

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: (url: string) => setUrl(url), push: (url: string) => setUrl(url) }),
  useSearchParams: () => {
    const [, search = ""] = useSyncExternalStore(
      (cb) => {
        listeners.add(cb);
        return () => listeners.delete(cb);
      },
      () => currentUrl,
      () => currentUrl,
    ).split("?");
    return new URLSearchParams(search);
  },
}));

vi.mock("next/link", () => ({
  default: ({
    href,
    children,
    onClick,
    ...rest
  }: React.AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) => (
    <a
      href={href}
      onClick={(e) => {
        e.preventDefault();
        onClick?.(e);
        setUrl(href);
      }}
      {...rest}
    >
      {children}
    </a>
  ),
}));

import AdminAuditLogsPage from "./page";
import type { AuditLog } from "@/lib/audit-logs";

const log: AuditLog = {
  id: 1,
  createdAt: "2026-12-21T15:30:00Z",
  actorSub: "staff-1",
  actorRoles: "ORDER_MANAGER",
  action: "ORDER_REFUND",
  targetType: "ORDER",
  targetId: "42",
  summary: "amount=21900.00",
};

const page = (items: AuditLog[], totalCount = items.length) => Response.json({ items, totalCount, page: 0, size: 20 });

function mockFetch(respond: () => Response) {
  const fn = vi.fn<(url: string) => Promise<Response>>(async () => respond());
  vi.stubGlobal("fetch", fn);
  return fn;
}

const lastUrl = (fn: ReturnType<typeof mockFetch>) => fn.mock.calls.at(-1)![0];

beforeEach(() => {
  currentUrl = "/admin/audit-logs";
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("AdminAuditLogsPage", () => {
  it("기록을 보여 주고 조건·행위자·업무로 다시 찾으며 주소에 유지한다", async () => {
    const fn = mockFetch(() => page([log]));
    render(<AdminAuditLogsPage />);
    expect(await screen.findByRole("cell", { name: "전체 환불" })).toBeInTheDocument();
    expect(screen.getByText("ORDER 42")).toBeInTheDocument();
    expect(lastUrl(fn)).toBe("/api/admin/audit-logs?service=order&page=0&size=20");

    fireEvent.change(screen.getByLabelText("시작일"), { target: { value: "2026-12-01" } });
    fireEvent.change(screen.getByLabelText("한 일"), { target: { value: "ORDER_REFUND" } });
    fireEvent.click(screen.getByRole("button", { name: "조회" }));
    await waitFor(() => expect(lastUrl(fn)).toContain("from=2026-12-01"));
    expect(lastUrl(fn)).toContain("action=ORDER_REFUND");
    expect(currentUrl).toContain("from=2026-12-01");

    fireEvent.click(await screen.findByRole("button", { name: "staff-1" }));
    await waitFor(() => expect(lastUrl(fn)).toContain("actor=staff-1"));
    expect(currentUrl).toContain("actor=staff-1");

    // 업무 탭을 바꾸면 그 업무에 없는 「한 일」 조건은 빠진다.
    fireEvent.click(screen.getByRole("link", { name: "회원·문의" }));
    await waitFor(() => expect(lastUrl(fn)).toContain("service=auth"));
    expect(lastUrl(fn)).not.toContain("action=");
    expect(currentUrl).toContain("service=auth");
    await screen.findByText("ORDER 42");
  });

  it("다음 페이지로 넘어가고, 거꾸로 된 기간은 요청하지 않는다", async () => {
    const fn = mockFetch(() => page([log], 21));
    render(<AdminAuditLogsPage />);
    fireEvent.click(await screen.findByRole("button", { name: "다음" }));
    await waitFor(() => expect(lastUrl(fn)).toContain("page=1"));
    await screen.findByText("2 / 2");
    expect(currentUrl).toContain("page=1");

    const before = fn.mock.calls.length;
    fireEvent.change(screen.getByLabelText("시작일"), { target: { value: "2026-12-02" } });
    fireEvent.change(screen.getByLabelText("종료일"), { target: { value: "2026-12-01" } });
    fireEvent.click(screen.getByRole("button", { name: "조회" }));
    expect(screen.getByRole("alert")).toHaveTextContent("시작일이 종료일보다 늦습니다.");
    expect(fn.mock.calls).toHaveLength(before);
  });

  it.each([
    [401, "다시 로그인해 주세요."],
    [403, "SYSTEM_ADMIN 역할이 필요합니다."],
    [500, "감사 기록을 불러오지 못했습니다."],
  ])("응답이 %i 이면 이유를 알린다", async (status, message) => {
    mockFetch(() => new Response("", { status }));
    render(<AdminAuditLogsPage />);
    expect(await screen.findByRole("alert")).toHaveTextContent(message);
  });
});
