import type { NextRequest } from "next/server";
import { forwardSignup } from "@/lib/signup";

export const POST = (request: NextRequest) =>
  forwardSignup(request, "", ["email", "emailVerificationToken", "password", "name", "privacyConsent"]);
