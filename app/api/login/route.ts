import { NextRequest, NextResponse } from "next/server";
import { requestAdminToken } from "@/lib/auth";
import { setSessionCookies } from "@/lib/session";

export async function POST(request: NextRequest) {
  let body: { username?: unknown; password?: unknown };
  try {
    body = (await request.json()) as { username?: unknown; password?: unknown };
  } catch {
    return NextResponse.json({ error: "invalid json" }, { status: 400 });
  }

  const username = typeof body.username === "string" ? body.username : "";
  const password = typeof body.password === "string" ? body.password : "";
  if (!username || !password) {
    return NextResponse.json({ error: "username/password required" }, { status: 400 });
  }

  const tokens = await requestAdminToken({
    grant_type: "password",
    username,
    password,
  });

  if (!tokens) {
    return NextResponse.json({ error: "invalid credentials" }, { status: 401 });
  }

  const response = NextResponse.json({ ok: true });
  setSessionCookies(response, tokens);
  return response;
}
