// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { GradeAdjustDialog } from "./GradeAdjustDialog";

const lockedMember = {
  keycloakUserId: "user-1",
  grade: { code: "VIP", name: "VIP", discountRate: 10 },
  lock: { locked: true, until: "2027-01-31" },
  history: [],
};

describe("GradeAdjustDialog (#125)", () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("고정 해제 시 window.confirm 대신 인라인 확인 영역을 보여 주고 확정 시 해제한다", async () => {
    const confirmSpy = vi.spyOn(window, "confirm").mockImplementation(() => true);
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (url.endsWith("/lock") && init?.method === "DELETE") {
        return Response.json({
          changed: true,
          member: { ...lockedMember, lock: { locked: false, until: null } },
        });
      }
      if (url.endsWith("/grade")) {
        return Response.json(lockedMember);
      }
      return Response.json({
        items: [{ code: "VIP", name: "VIP", discountRate: 10, minSpendAmount: null, sortOrder: 1, isDefault: false }],
      });
    });
    vi.stubGlobal("fetch", fetchMock);

    render(
      <GradeAdjustDialog
        member={{ keycloakUserId: "user-1", email: "vip@example.com" }}
        onClose={() => {}}
        onChanged={() => {}}
      />,
    );

    await screen.findByText(/고정됨 — 2027-01-31까지 유지/);
    fireEvent.click(screen.getByRole("button", { name: "고정 해제" }));

    const region = await screen.findByRole("region", { name: "등급 고정 해제 확인" });
    expect(region).toHaveTextContent("등급 고정을 해제할까요?");
    expect(confirmSpy).not.toHaveBeenCalled();

    const confirmBtn = Array.from(region.querySelectorAll("button")).find((b) => b.textContent === "고정 해제")!;
    fireEvent.click(confirmBtn);

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith("/api/admin/members/user-1/grade/lock", { method: "DELETE" });
    });
    expect(await screen.findByText(/고정 아님/)).toBeInTheDocument();
  });
});
