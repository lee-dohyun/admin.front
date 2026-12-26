// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import StaffSignupPage from "./page";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const type = (label: RegExp, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

function stubFetch(signup: () => Response) {
  const fetchMock = vi.fn(async (url: string, _init: RequestInit) => {
    if (url.endsWith("/send-otp")) return new Response(null, { status: 200 });
    if (url.endsWith("/verify-otp")) return Response.json({ emailVerificationToken: "token-1" });
    return signup();
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

async function fillAndSubmit() {
  type(/^이메일 \(로그인/, "staff@example.com");
  fireEvent.click(screen.getByRole("button", { name: "인증번호 받기" }));
  await screen.findByLabelText(/이메일 인증번호/);
  type(/이메일 인증번호/, "123456");
  fireEvent.click(screen.getByRole("button", { name: "인증번호 확인" }));
  await screen.findByText("이메일 인증이 완료되었습니다.");
  type(/^이름/, "김직원");
  type(/^비밀번호 \(10자/, "long-password-1");
  type(/^비밀번호 확인/, "long-password-1");
  fireEvent.click(screen.getByRole("checkbox"));
  fireEvent.click(screen.getByRole("button", { name: "가입 신청" }));
}

describe("직원 가입 신청 화면", () => {
  it("이메일 확인부터 접수 안내까지 간다", async () => {
    const fetchMock = stubFetch(() => new Response(null, { status: 202 }));
    render(<StaffSignupPage />);
    await fillAndSubmit();
    await screen.findByText("가입 신청을 접수했습니다");
    const [url, init] = fetchMock.mock.calls.at(-1)!;
    expect(url).toBe("/api/signup");
    expect(JSON.parse(String(init.body))).toEqual({
      email: "staff@example.com",
      emailVerificationToken: "token-1",
      password: "long-password-1",
      name: "김직원",
      privacyConsent: true,
    });
  });

  it("인증이 만료됐으면 이메일 확인부터 다시 하게 한다", async () => {
    stubFetch(() => Response.json({ error: "EMAIL_NOT_VERIFIED" }, { status: 400 }));
    render(<StaffSignupPage />);
    await fillAndSubmit();
    await screen.findByText("이메일 인증이 만료되었습니다. 다시 인증해 주세요.");
    expect(screen.getByRole("button", { name: "인증번호 받기" })).toBeTruthy();
  });
});
