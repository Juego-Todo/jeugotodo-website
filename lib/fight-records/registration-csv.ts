import { parseCsv } from "./csv.ts";

export type RegistrationFighterRow = {
  email?: string;
  legalName?: string;
  firstName?: string;
  middleName?: string;
  lastName?: string;
  displayName?: string;
  alias?: string;
  dateOfBirth?: string;
  age?: string;
  gender?: string;
  address?: string;
  nationality?: string;
  contactNumber?: string;
  facebook?: string;
  weightClass?: string;
  walkingWeight?: string;
  height?: string;
  fightExperience?: string;
  record?: string;
  gym?: string;
  coach?: string;
  stance?: string;
  martialArtsSystem?: string;
  active?: string;
  timestamp?: string;
};

type FieldKey = keyof RegistrationFighterRow;

/**
 * Header matchers for the JT fighter registration Google Form export.
 * Matched in order against the lower-cased header; the first column that
 * matches wins, so duplicated headers (e.g. the second "Weight Class")
 * only fill a field that is still empty.
 */
const HEADER_MATCHERS: Array<[FieldKey, (header: string) => boolean]> = [
  ["email", (h) => h === "email address" || h === "email"],
  ["legalName", (h) => h.startsWith("full legal name")],
  ["timestamp", (h) => h === "timestamp"],
  ["alias", (h) => h.includes("alias")],
  ["dateOfBirth", (h) => h.startsWith("date of birth")],
  ["age", (h) => h === "age"],
  ["gender", (h) => h === "gender"],
  ["address", (h) => h === "address"],
  ["nationality", (h) => h === "nationality"],
  ["contactNumber", (h) => h === "contact number"],
  ["facebook", (h) => h.startsWith("facebook")],
  ["weightClass", (h) => h === "weight class"],
  ["walkingWeight", (h) => h === "walking weight"],
  ["height", (h) => h.startsWith("height")],
  ["fightExperience", (h) => h === "fight experience"],
  ["record", (h) => h.startsWith("fight status")],
  ["gym", (h) => h.startsWith("gym")],
  ["coach", (h) => h.startsWith("coach")],
  ["stance", (h) => h.startsWith("fighting stance")],
  ["martialArtsSystem", (h) => h.startsWith("martial arts system")],
  ["active", (h) => h === "active"],
];

const MIDDLE_INITIAL = /^[a-z]\.?$/i;
const SURNAME_PARTICLES = new Set(["de", "dela", "del", "delos", "los", "la", "san", "sta", "sta.", "santa", "van", "von", "di", "da"]);

function clean(value: string | undefined) {
  return (value ?? "").replace(/\s+/g, " ").trim();
}

/**
 * Split a legal name typed into the form. The form asks for
 * "LAST NAME, FIRST NAME, MIDDLE INITIAL", but people also type
 * "LAST, FIRST MI" or just "FIRST MIDDLE LAST".
 */
export function splitLegalName(legalName: string): { firstName: string; middleName: string; lastName: string } {
  const value = clean(legalName);
  if (!value) return { firstName: "", middleName: "", lastName: "" };

  if (value.includes(",")) {
    const [last, ...rest] = value.split(",").map((part) => clean(part));
    const restTokens = rest.join(" ").split(" ").filter(Boolean);
    let middleName = "";
    if (restTokens.length > 1 && MIDDLE_INITIAL.test(restTokens[restTokens.length - 1])) {
      middleName = restTokens.pop() ?? "";
    }
    return { firstName: restTokens.join(" "), middleName: middleName.replace(/\.$/, ""), lastName: last };
  }

  const tokens = value.split(" ").filter(Boolean);
  if (tokens.length === 1) return { firstName: tokens[0], middleName: "", lastName: "" };

  let lastStart = tokens.length - 1;
  while (lastStart > 1 && SURNAME_PARTICLES.has(tokens[lastStart - 1].toLowerCase())) {
    lastStart -= 1;
  }
  const lastName = tokens.slice(lastStart).join(" ");
  const before = tokens.slice(0, lastStart);
  let middleName = "";
  if (before.length > 1 && MIDDLE_INITIAL.test(before[before.length - 1])) {
    middleName = (before.pop() ?? "").replace(/\.$/, "");
  }
  return { firstName: before.join(" "), middleName, lastName };
}

function isNotApplicable(value: string) {
  return /^(n\/?a|none|-+)$/i.test(value);
}

/** Map a parsed Google Form CSV (header row first) onto registration rows. */
export function registrationRowsFromTable(table: string[][]): RegistrationFighterRow[] {
  if (table.length < 2) return [];
  const headers = table[0].map((header) => clean(header).toLowerCase());
  const columnFor = new Map<FieldKey, number>();
  headers.forEach((header, index) => {
    for (const [key, matches] of HEADER_MATCHERS) {
      if (!columnFor.has(key) && matches(header)) {
        columnFor.set(key, index);
        break;
      }
    }
  });

  if (!columnFor.has("email") || !columnFor.has("legalName")) {
    throw new Error("This CSV is missing the 'Email Address' or 'Full Legal Name' column.");
  }

  const rows: RegistrationFighterRow[] = [];
  for (const line of table.slice(1)) {
    if (line.every((value) => !clean(value))) continue;
    const row: RegistrationFighterRow = {};
    for (const [key, index] of columnFor) {
      const value = clean(line[index]);
      if (value) row[key] = value;
    }
    if (!row.email && !row.legalName) continue;

    const split = splitLegalName(row.legalName ?? "");
    row.firstName = split.firstName;
    row.middleName = split.middleName;
    row.lastName = split.lastName;
    if (row.alias && isNotApplicable(row.alias)) delete row.alias;
    rows.push(row);
  }
  return rows;
}

export function registrationRowsFromCsv(csvText: string): RegistrationFighterRow[] {
  return registrationRowsFromTable(parseCsv(csvText));
}
