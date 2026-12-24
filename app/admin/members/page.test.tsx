// @vitest-environment jsdom
import { useSyncExternalStore } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

let currentUrl = "/admin/members";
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

import AdminMembersPage from "./page";

const member = {
  keycloakUserId: "u-1",
  email: "hong@example.com",
  name: "홍길동",
  emailVerified: true,
  enabled: true,
  linkedToLocal: true,
  gradeName: "일반",
  joinedAt: "2026-12-01T00:00:00Z",
  keycloakCreatedAt: null,
};

describe("AdminMembersPage", () => {
  beforeEach(() => {
    currentUrl = "/admin/members";
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("주소의 검색어·쪽 번호를 복원하고, 검색 시 주소를 갱신한다", async () => {
    currentUrl = `/admin/members?search=${encodeURIComponent("홍길동")}&page=1`;
    const fetchMock = vi.fn().mockImplementation(() =>
      Promise.resolve(Response.json({ items: [member], total: 40, page: 1, size: 20 })),
    );
    vi.stubGlobal("fetch", fetchMock);
    render(<AdminMembersPage />);

    expect(await screen.findByText("hong@example.com")).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith(
      `/api/admin/members?page=1&size=20&search=${encodeURIComponent("홍길동")}`,
    );
    expect(screen.getByLabelText("이메일 또는 이름 검색")).toHaveValue("홍길동");

    fireEvent.change(screen.getByLabelText("이메일 또는 이름 검색"), { target: { value: "kim" } });
    fireEvent.click(screen.getByRole("button", { name: "검색" }));
    await waitFor(() => expect(currentUrl).toBe("/admin/members?search=kim"));
  });

  it("조회 실패와 빈 결과를 구분해 표시한다", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response("", { status: 500 }))
      .mockResolvedValueOnce(Response.json({ items: [], total: 0, page: 0, size: 20 }));
    vi.stubGlobal("fetch", fetchMock);
    render(<AdminMembersPage />);

    expect(await screen.findByRole("alert")).toHaveTextContent("회원 목록을 불러오지 못했습니다.");
    fireEvent.click(screen.getByRole("button", { name: "다시 시도" }));
    expect(await screen.findByText("회원이 없습니다")).toBeInTheDocument();
  });
});
