// @vitest-environment node
import { NextResponse } from "next/server";
import { describe, expect, it } from "vitest";
import {
  ACCESS_COOKIE,
  MAX_IDLE_SECONDS,
  REFRESH_COOKIE,
  clearSessionCookies,
  resolveSafeNext,
  setSessionCookies,
} from "./session";

describe("lib/session", () => {
  describe("resolveSafeNext", () => {
    it.each([
      ["/admin", "/admin"],
      ["/admin/", "/admin/"],
      ["/admin/products", "/admin/products"],
      ["/admin/products?page=2", "/admin/products?page=2"],
      ["/admin?tab=orders", "/admin?tab=orders"],
    ])("허용된 관리자 경로 %s 는 그대로 반환한다", (raw, expected) => {
      expect(resolveSafeNext(raw)).toBe(expected);
    });

    it.each([
      [null],
      [undefined],
      [""],
      ["//evil.com"],
      ["//admin.posselect.com/admin"],
      ["https://evil.com"],
      ["https://evil.com/admin"],
      ["/\\evil"],
      ["/admin\\..\\login"],
      ["/login"],
      ["/admin2"],
      ["/admin-secret"],
      ["/admin\r\nSet-Cookie: a=b"],
      ["/admin/products\n"],
      ["/admin/\x00foo"],
      ["/admin/\x1ffoo"],
      ["/admin/\x7ffoo"],
      [" /admin"],
    ])("위험하거나 허용되지 않은 경로 %j 는 /admin 으로 되돌린다", (raw) => {
      expect(resolveSafeNext(raw)).toBe("/admin");
    });
  });

  describe("setSessionCookies", () => {
    it("액세스/갱신 쿠키를 HttpOnly·Secure·SameSite=Lax로 설정하고 갱신 수명은 30분으로 제한한다", () => {
      const res = NextResponse.json({ ok: true });
      setSessionCookies(res, {
        access_token: "acc-1",
        expires_in: 300,
        refresh_token: "ref-1",
        refresh_expires_in: 3600,
      });

      const accessCookie = res.cookies.get(ACCESS_COOKIE);
      expect(accessCookie).toMatchObject({
        value: "acc-1",
        maxAge: 300,
        httpOnly: true,
        secure: true,
        sameSite: "lax",
        path: "/",
      });

      const refreshCookie = res.cookies.get(REFRESH_COOKIE);
      expect(refreshCookie).toMatchObject({
        value: "ref-1",
        maxAge: MAX_IDLE_SECONDS,
        httpOnly: true,
        secure: true,
        sameSite: "lax",
        path: "/",
      });
    });

    it("refresh_expires_in 이 30분보다 짧으면 그 값을 유지하고, 없거나 0 이하이면 1800초를 쓴다", () => {
      const shortRes = NextResponse.json({ ok: true });
      setSessionCookies(shortRes, {
        access_token: "acc",
        expires_in: 300,
        refresh_token: "ref",
        refresh_expires_in: 600,
      });
      expect(shortRes.cookies.get(REFRESH_COOKIE)?.maxAge).toBe(600);

      const missingRes = NextResponse.json({ ok: true });
      setSessionCookies(missingRes, {
        access_token: "acc",
        expires_in: 300,
        refresh_token: "ref",
      });
      expect(missingRes.cookies.get(REFRESH_COOKIE)?.maxAge).toBe(MAX_IDLE_SECONDS);

      const zeroRes = NextResponse.json({ ok: true });
      setSessionCookies(zeroRes, {
        access_token: "acc",
        expires_in: 300,
        refresh_token: "ref",
        refresh_expires_in: 0,
      });
      expect(zeroRes.cookies.get(REFRESH_COOKIE)?.maxAge).toBe(MAX_IDLE_SECONDS);
    });

    it("refresh_token 이 없으면 갱신 쿠키는 설정하지 않는다", () => {
      const res = NextResponse.json({ ok: true });
      setSessionCookies(res, {
        access_token: "acc",
        expires_in: 300,
      });
      expect(res.cookies.get(ACCESS_COOKIE)?.value).toBe("acc");
      expect(res.cookies.get(REFRESH_COOKIE)).toBeUndefined();
    });
  });

  describe("clearSessionCookies", () => {
    it("액세스/갱신 쿠키를 모두 삭제한다", () => {
      const res = NextResponse.json({ ok: true });
      clearSessionCookies(res);
      const setCookie = res.headers.getSetCookie().join("\n");
      expect(setCookie).toMatch(/ADMIN_ACCESS_TOKEN=;/);
      expect(setCookie).toMatch(/ADMIN_REFRESH_TOKEN=;/);
    });
  });
});
