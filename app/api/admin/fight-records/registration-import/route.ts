import { NextResponse } from "next/server";
import { requireAdminServiceClient } from "@/lib/auth/admin-route";
import {
  applyRegistrationImport,
  previewRegistrationImport,
} from "@/lib/fight-records/registration-import";
import { registrationRowsFromCsv } from "@/lib/fight-records/registration-csv";

export const runtime = "nodejs";

const MAX_CSV_BYTES = 5 * 1024 * 1024;

export async function GET(request: Request) {
  const admin = await requireAdminServiceClient(request);
  if ("response" in admin) return admin.response;

  try {
    const preview = await previewRegistrationImport();
    return NextResponse.json({ preview });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Unable to preview registration roster." },
      { status: 500 },
    );
  }
}

export async function POST(request: Request) {
  const admin = await requireAdminServiceClient(request);
  if ("response" in admin) return admin.response;

  const body = (await request.json().catch(() => null)) as {
    action?: string;
    createAccounts?: boolean;
    csv?: string;
    fileName?: string;
  } | null;

  const action = body?.action ?? "apply";
  if (action !== "preview" && action !== "apply") {
    return NextResponse.json({ error: "Unknown action." }, { status: 400 });
  }

  let source: { rows?: ReturnType<typeof registrationRowsFromCsv>; source?: string } = {};
  if (typeof body?.csv === "string" && body.csv.trim()) {
    if (body.csv.length > MAX_CSV_BYTES) {
      return NextResponse.json({ error: "CSV is too large (5 MB max)." }, { status: 413 });
    }
    try {
      const rows = registrationRowsFromCsv(body.csv);
      if (rows.length === 0) {
        return NextResponse.json({ error: "No fighter rows found in this CSV." }, { status: 400 });
      }
      source = { rows, source: (body.fileName || "uploaded CSV").slice(0, 120) };
    } catch (error) {
      return NextResponse.json(
        { error: error instanceof Error ? error.message : "Unable to read the CSV." },
        { status: 400 },
      );
    }
  }

  try {
    if (action === "preview") {
      const preview = await previewRegistrationImport(source);
      return NextResponse.json({ preview });
    }

    const result = await applyRegistrationImport({
      ...source,
      createAccounts: body?.createAccounts === true,
    });

    const accounts =
      result.accountsCreated || result.accountsExisting
        ? ` Accounts: ${result.accountsCreated} created, ${result.accountsExisting} already existed.`
        : " No logins were created yet; send claim emails from the fighter roster.";
    return NextResponse.json({
      ...result,
      message: `Imported ${result.created + result.updated} fighters (${result.created} new, ${result.updated} updated). Saved ${result.contactsSaved} private emails.${accounts}`,
    });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Unable to import registration roster." },
      { status: 500 },
    );
  }
}
