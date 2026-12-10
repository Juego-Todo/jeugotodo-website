import assert from "node:assert/strict";
import test from "node:test";
import { parseCsv } from "../lib/fight-records/csv.ts";
import { matchSheetName, workbookFromCsvFiles } from "../lib/fight-records/fight-card-csv.ts";
import { registrationRowsFromCsv, splitLegalName } from "../lib/fight-records/registration-csv.ts";

const SHEETS = [
  "Marikina Barrio Brawls -1",
  "MARIKINA BRAWLS 1 FIGHTERS",
  "Marikina Barrio Brawls -2",
  "Marikina Barrio Brawls 2 fighte",
  "sta.lucia barrio brawls 1",
  "sta.lucia barrio brawls 1 fight",
  "NEW BREED 1",
  "NEW BREED 1 FIGHTERS",
  "sta.lucia barrio brawls 2 ",
  "sta.lucia barrio brawls 2 fight",
];

test("parseCsv handles quotes, escaped quotes, newlines in fields, CRLF and BOM", () => {
  const rows = parseCsv('﻿a,b,c\r\n"x, y","say ""hi""","line1\nline2"\r\n,,\n');
  assert.deepEqual(rows, [
    ["a", "b", "c"],
    ["x, y", 'say "hi"', "line1\nline2"],
    ["", "", ""],
  ]);
  assert.deepEqual(parseCsv("a,b"), [["a", "b"]]);
});

test("splitLegalName follows the form's LAST, FIRST, MI order", () => {
  assert.deepEqual(splitLegalName("DELA CRUZ, JUAN, P."), { firstName: "JUAN", middleName: "P", lastName: "DELA CRUZ" });
  assert.deepEqual(splitLegalName("Santos, Maria Clara B"), { firstName: "Maria Clara", middleName: "B", lastName: "Santos" });
  assert.deepEqual(splitLegalName("Reyes, Ana"), { firstName: "Ana", middleName: "", lastName: "Reyes" });
});

test("splitLegalName copes with names typed without commas", () => {
  assert.deepEqual(splitLegalName("Juan P. Dela Cruz"), { firstName: "Juan", middleName: "P", lastName: "Dela Cruz" });
  assert.deepEqual(splitLegalName("Mark Anthony Santos"), { firstName: "Mark Anthony", middleName: "", lastName: "Santos" });
  assert.deepEqual(splitLegalName("Cher"), { firstName: "Cher", middleName: "", lastName: "" });
  assert.deepEqual(splitLegalName("  "), { firstName: "", middleName: "", lastName: "" });
});

test("registration CSV maps Google Form headers and drops N/A aliases", () => {
  const csv = [
    'Email Address,"Full Legal Name (LAST NAME, FIRST NAME, MIDDLE INITIAL)",Timestamp,Fighter\'s Name / Alias (put N/A if not available),Date of Birth,Gym / Team Affiliation,Weight Class,Walking Weight,Fight Status (Win/Loss/Draw) (ex. 0/0/0),Weight Class',
    'Test.Fighter@Example.com,"TESTER, ALEX, Q",1/1/2025,"""The Test""",2/3/2000,Sample Gym,Lightweight,70kg,3/1/0,Featherweight',
    "other@example.com,Sam Example,1/2/2025,N/A,,,,,,",
    ",,,,,,,,,",
  ].join("\n");
  const rows = registrationRowsFromCsv(csv);
  assert.equal(rows.length, 2);
  assert.equal(rows[0].email, "Test.Fighter@Example.com");
  assert.equal(rows[0].firstName, "ALEX");
  assert.equal(rows[0].middleName, "Q");
  assert.equal(rows[0].lastName, "TESTER");
  assert.equal(rows[0].alias, '"The Test"');
  assert.equal(rows[0].gym, "Sample Gym");
  assert.equal(rows[0].weightClass, "Lightweight", "first Weight Class column wins");
  assert.equal(rows[0].record, "3/1/0");
  assert.equal(rows[1].alias, undefined);
  assert.equal(rows[1].firstName, "Sam");
  assert.equal(rows[1].lastName, "Example");
});

test("registration CSV without the key columns is rejected", () => {
  assert.throws(() => registrationRowsFromCsv("Name,Phone\nA,1"), /Email Address/);
});

test("matchSheetName maps Google Sheets tab downloads to the right sheet", () => {
  const prefix = "JT RECORD FOR LATAYANOLOGY - ";
  assert.equal(matchSheetName(`${prefix}Marikina Barrio Brawls -1.csv`, SHEETS), "Marikina Barrio Brawls -1");
  assert.equal(matchSheetName(`${prefix}Marikina Barrio Brawls -2.csv`, SHEETS), "Marikina Barrio Brawls -2");
  assert.equal(matchSheetName(`${prefix}MARIKINA BRAWLS 1 FIGHTERS.csv`, SHEETS), "MARIKINA BRAWLS 1 FIGHTERS");
  assert.equal(matchSheetName(`${prefix}sta.lucia barrio brawls 1.csv`, SHEETS), "sta.lucia barrio brawls 1");
  assert.equal(matchSheetName(`${prefix}sta.lucia barrio brawls 1 fight.csv`, SHEETS), "sta.lucia barrio brawls 1 fight");
  assert.equal(matchSheetName(`${prefix}sta.lucia barrio brawls 2 .csv`, SHEETS), "sta.lucia barrio brawls 2 ");
  assert.equal(matchSheetName(`${prefix}NEW BREED 1.csv`, SHEETS), "NEW BREED 1");
  assert.equal(matchSheetName("JT_RECORD_FOR_LATAYANOLOGY_-_Marikina_Barrio_Brawls_-1.csv", SHEETS), "Marikina Barrio Brawls -1");
  assert.equal(matchSheetName("random.csv", SHEETS), null);
});

test("workbookFromCsvFiles reports files it cannot place", () => {
  const { workbook, unmatched } = workbookFromCsvFiles(
    [
      { fileName: "NEW BREED 1.csv", csv: "a,b\n1,2" },
      { fileName: "notes.csv", csv: "x" },
    ],
    SHEETS,
  );
  assert.deepEqual(Object.keys(workbook), ["NEW BREED 1"]);
  assert.deepEqual(workbook["NEW BREED 1"], [["a", "b"], ["1", "2"]]);
  assert.deepEqual(unmatched, ["notes.csv"]);
});
