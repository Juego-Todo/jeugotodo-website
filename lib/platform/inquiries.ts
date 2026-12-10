export type InquiryType = "partnership" | "contact" | "seminar";

export type InquiryInput = {
  inquiryType: InquiryType;
  fullName: string;
  email: string;
  phone?: string;
  organization?: string;
  subject?: string;
  message: string;
  metadata?: Record<string, unknown>;
};

const INQUIRY_TYPES: InquiryType[] = ["partnership", "contact", "seminar"];

function asText(value: unknown, max: number) {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

/** Coerce an untrusted request body into a well-typed inquiry. */
export function normalizeInquiryInput(raw: unknown): InquiryInput {
  const body = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const inquiryType = INQUIRY_TYPES.includes(body.inquiryType as InquiryType)
    ? (body.inquiryType as InquiryType)
    : "contact";
  const metadata =
    body.metadata && typeof body.metadata === "object" && !Array.isArray(body.metadata)
      ? (body.metadata as Record<string, unknown>)
      : undefined;
  return {
    inquiryType,
    fullName: asText(body.fullName, 200),
    email: asText(body.email, 320),
    phone: asText(body.phone, 60),
    organization: asText(body.organization, 200),
    subject: asText(body.subject, 300),
    message: asText(body.message, 5000),
    metadata,
  };
}

export function validateInquiry(input: InquiryInput) {
  const errors: string[] = [];
  const fullName = input.fullName?.trim() ?? "";
  const email = input.email?.trim() ?? "";
  const message = input.message?.trim() ?? "";
  if (!fullName) errors.push("Full name is required.");
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    errors.push("A valid email is required.");
  }
  if (message.length < 10) {
    errors.push("Message must be at least 10 characters.");
  }
  return errors;
}

export type InquiryRecord = InquiryInput & {
  id: string;
  status: "new" | "reviewed" | "closed";
  createdAt: string;
};

const LOCAL_KEY = "juego-todo.platform.inquiries";

function readLocal(): InquiryRecord[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(LOCAL_KEY);
    return raw ? (JSON.parse(raw) as InquiryRecord[]) : [];
  } catch {
    return [];
  }
}

function writeLocal(records: InquiryRecord[]) {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(LOCAL_KEY, JSON.stringify(records));
}

export function createInquiryLocal(input: InquiryInput): InquiryRecord {
  const record: InquiryRecord = {
    ...input,
    id: crypto.randomUUID(),
    status: "new",
    createdAt: new Date().toISOString(),
  };
  writeLocal([record, ...readLocal()]);
  return record;
}

export function listInquiriesLocal(type?: InquiryType) {
  const records = readLocal();
  return type ? records.filter((entry) => entry.inquiryType === type) : records;
}
