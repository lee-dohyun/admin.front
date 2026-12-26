"use client";

import { useEffect, useState } from "react";
import { Button, Field, Input } from "@posselect/ui";
import { readErrorMessage } from "@/lib/staff-signup-form";

const RESEND_COOLDOWN_SECONDS = 60;

const post = (url: string, body: unknown) =>
  fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

/** 이메일 확인(주소 입력 → 인증번호 발송 → 확인). 성공하면 받은 토큰을 신청에 싣는다. 주소를 바꾸면 버린다. */
export function useEmailVerification() {
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [code, setCode] = useState("");
  const [token, setToken] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [cooldown, setCooldown] = useState(0);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setTimeout(() => setCooldown((prev) => prev - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [cooldown]);

  /** 확인 단계만 처음으로 되돌린다. 주소는 남긴다. */
  const reset = () => {
    setSent(false);
    setCode("");
    setToken(null);
    setError("");
    setCooldown(0);
  };

  const changeEmail = (value: string) => {
    setEmail(value);
    reset();
  };

  const send = async () => {
    setError("");
    setBusy(true);
    try {
      const res = await post("/api/signup/send-otp", { email });
      if (res.ok) {
        setSent(true);
        setCode("");
        setCooldown(RESEND_COOLDOWN_SECONDS);
        return;
      }
      if (res.status === 429) {
        const retryAfter = Number(res.headers.get("Retry-After"));
        if (retryAfter > 0) setCooldown(Math.ceil(retryAfter));
      }
      setError(
        (await readErrorMessage(res)) ??
          (res.status === 429
            ? "인증번호를 너무 자주 요청했습니다. 잠시 후 다시 시도해 주세요."
            : "인증 메일을 보내지 못했습니다. 잠시 후 다시 시도해 주세요."),
      );
    } catch {
      setError("인증 메일을 보내지 못했습니다. 잠시 후 다시 시도해 주세요.");
    } finally {
      setBusy(false);
    }
  };

  const verify = async () => {
    setError("");
    setBusy(true);
    try {
      const res = await post("/api/signup/verify-otp", { email, code });
      const failed = "인증번호를 확인하지 못했습니다. 잠시 후 다시 시도해 주세요.";
      if (!res.ok) {
        setError((await readErrorMessage(res)) ?? failed);
        return;
      }
      const body: { emailVerificationToken?: string } = await res.json();
      if (!body.emailVerificationToken) {
        setError(failed);
        return;
      }
      setToken(body.emailVerificationToken);
      setCooldown(0);
    } catch {
      setError("인증번호를 확인하지 못했습니다. 잠시 후 다시 시도해 주세요.");
    } finally {
      setBusy(false);
    }
  };

  return { email, sent, code, token, error, busy, cooldown, setCode, changeEmail, send, verify, reset };
}

export type EmailVerification = ReturnType<typeof useEmailVerification>;

function sendLabel({ token, cooldown, sent }: EmailVerification): string {
  if (token) return "인증 완료";
  if (cooldown > 0) return `재발송 (${cooldown}초)`;
  return sent ? "재발송" : "인증번호 받기";
}

export function EmailVerificationFields({ verification: v }: Readonly<{ verification: EmailVerification }>) {
  return (
    <>
      <Field label="이메일 (로그인 아이디로 씁니다)" required>
        <Input
          type="email"
          autoComplete="email"
          maxLength={200}
          value={v.email}
          onChange={(e) => v.changeEmail(e.target.value)}
        />
      </Field>
      <Button
        type="button"
        variant="secondary"
        onClick={v.send}
        disabled={v.busy || Boolean(v.token) || v.cooldown > 0 || !v.email.trim()}
      >
        {sendLabel(v)}
      </Button>
      {v.sent && !v.token && (
        <>
          <Field label="이메일 인증번호" required>
            <Input
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              value={v.code}
              onChange={(e) => v.setCode(e.target.value)}
            />
          </Field>
          <p className="text-sm" style={{ color: "var(--color-neutral-600)" }}>
            메일로 받은 6자리 숫자를 10분 안에 입력해 주세요. 메일이 보이지 않으면 스팸함도 확인해 주세요.
          </p>
          <Button type="button" variant="secondary" onClick={v.verify} disabled={v.busy || !v.code.trim()}>
            인증번호 확인
          </Button>
        </>
      )}
      {v.token && (
        <p role="status" className="text-sm" style={{ color: "var(--color-success)" }}>
          이메일 인증이 완료되었습니다.
        </p>
      )}
      {v.error && (
        <p role="alert" className="text-sm" style={{ color: "var(--color-danger)" }}>
          {v.error}
        </p>
      )}
    </>
  );
}
