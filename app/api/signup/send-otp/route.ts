import type { NextRequest } from "next/server";
import { forwardSignup } from "@/lib/signup";

export const POST = (request: NextRequest) => forwardSignup(request, "/send-otp", ["email"]);
