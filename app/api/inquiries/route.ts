import { NextResponse } from "next/server";
import { normalizeInquiryInput, validateInquiry } from "@/lib/platform/inquiries";
import { insertInquiry } from "@/lib/platform/inquiries-server";
import { sendInquiryConfirmation } from "@/lib/platform/email";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { createInquiryLocal } from "@/lib/platform/inquiries";
import { createRateLimiter, getClientIp } from "@/lib/auth/rate-limit";

/** Public form that sends email: 5 submissions per IP per 10 minutes (per instance). */
const inquiryLimiter = createRateLimiter({ limit: 5, windowMs: 10 * 60 * 1000 });

export async function POST(request: Request) {
  const rate = inquiryLimiter.check(getClientIp(request.headers));
  if (!rate.allowed) {
    return NextResponse.json(
      { error: "Too many inquiries. Please wait a few minutes and try again." },
      { status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) } },
    );
  }

  try {
    const body = normalizeInquiryInput(await request.json().catch(() => null));
    const errors = validateInquiry(body);
    if (errors.length > 0) {
      return NextResponse.json({ error: errors.join(" ") }, { status: 400 });
    }

    const record = isSupabaseConfigured()
      ? await insertInquiry(body)
      : createInquiryLocal(body);

    try {
      await sendInquiryConfirmation(record.email, record.fullName, body.subject || "Inquiry received");
    } catch {
      // Non-blocking
    }

    return NextResponse.json({ ok: true, inquiry: record });
  } catch (caught) {
    return NextResponse.json(
      { error: caught instanceof Error ? caught.message : "Unable to submit inquiry." },
      { status: 500 },
    );
  }
}
