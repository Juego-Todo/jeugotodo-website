import { parseCsv } from "./csv.ts";

function squash(value: string) {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, "");
}

/**
 * Work out which workbook sheet an uploaded CSV is. Google Sheets names a
 * per-tab download "<Workbook> - <Sheet>.csv", so we match the longest known
 * sheet name contained in the file name (ignoring case and punctuation).
 */
export function matchSheetName(fileName: string, sheetNames: string[]): string | null {
  const base = squash(fileName.replace(/\.csv$/i, ""));
  let best: string | null = null;
  let bestScore = -1;
  for (const sheet of sheetNames) {
    const key = squash(sheet);
    if (!key || !base.includes(key)) continue;
    // Prefer a name at the very end of the file name, then the longest one,
    // so "... fight" sheets win over the card sheet whose name they contain.
    const score = (base.endsWith(key) ? 10_000 : 0) + key.length;
    if (score > bestScore) {
      best = sheet;
      bestScore = score;
    }
  }
  return best;
}

/** Build a raw workbook ({ sheetName: rows }) from uploaded per-tab CSVs. */
export function workbookFromCsvFiles(
  files: Array<{ fileName: string; csv: string }>,
  sheetNames: string[],
): { workbook: Record<string, string[][]>; unmatched: string[] } {
  const workbook: Record<string, string[][]> = {};
  const unmatched: string[] = [];
  for (const file of files) {
    const sheet = matchSheetName(file.fileName, sheetNames);
    if (!sheet) {
      unmatched.push(file.fileName);
      continue;
    }
    workbook[sheet] = parseCsv(file.csv);
  }
  return { workbook, unmatched };
}
