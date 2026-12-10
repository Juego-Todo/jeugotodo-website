import { NextResponse } from "next/server";
import { expireStalePendingOrders } from "@/lib/commerce/expire-orders";
import { createSupabaseServiceClient } from "@/lib/supabase/service";

export const runtime = "nodejs";

/**
 * With CRON_SECRET set, only Vercel Cron (which sends it) may call this. Without
 * it the job still runs: it only cancels orders that are already unpaid for over
 * an hour, so an extra call by anyone changes nothing that wasn't due.
 */
function authorizeCron(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    return true;
  }
  const authorization = request.headers.get("authorization") ?? "";
  const header = request.headers.get("x-cron-secret") ?? "";
  return authorization === `Bearer ${secret}` || header === secret;
}

/** Daily safety net; checkout also sweeps stale orders each time someone pays. */
export async function GET(request: Request) {
  if (!authorizeCron(request)) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }
  const service = createSupabaseServiceClient();
  if (!service) {
    return NextResponse.json({ error: "Supabase service role is not configured." }, { status: 503 });
  }
  const result = await expireStalePendingOrders(service, { limit: 500 });
  if (result.errors.length) console.error("expire-orders:", result.errors.join("; "));
  return NextResponse.json(result);
}
