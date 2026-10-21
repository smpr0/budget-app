import { describe, expect, it } from "vitest";

import {
  detectDelimiter,
  duplicateKey,
  flagDuplicates,
  guessColumnMapping,
  mapCsvRows,
  mappingIsComplete,
  parseCsv,
  parseDateWithOrder,
  type ColumnMapping,
} from "./csv";

describe("parseCsv", () => {
  it("handles quotes, escaped quotes, embedded commas and newlines", () => {
    const text = 'a,b,c\n"x, y","say ""hi""","line1\nline2"\n';
    expect(parseCsv(text)).toEqual([
      ["a", "b", "c"],
      ["x, y", 'say "hi"', "line1\nline2"],
    ]);
  });

  it("handles CRLF, BOM, blank lines and a missing trailing newline", () => {
    expect(parseCsv("﻿a,b\r\n\r\n1,2")).toEqual([
      ["a", "b"],
      ["1", "2"],
    ]);
  });

  it("keeps empty fields", () => {
    expect(parseCsv("a,,c\n,,x")).toEqual([
      ["a", "", "c"],
      ["", "", "x"],
    ]);
  });

  it("supports other delimiters", () => {
    expect(detectDelimiter("Date;Amount;Memo\n")).toBe(";");
    expect(detectDelimiter("Date\tAmount\n")).toBe("\t");
    expect(parseCsv("a;b\n1;2", ";")).toEqual([["a", "b"], ["1", "2"]]);
  });
});

describe("parseDateWithOrder", () => {
  it("reads ISO dates regardless of order", () => {
    expect(parseDateWithOrder("2026-03-09", "dmy")).toBe("2026-03-09");
    expect(parseDateWithOrder("2026/3/9", "mdy")).toBe("2026-03-09");
  });
  it("honours month-first and day-first", () => {
    expect(parseDateWithOrder("3/9/2026", "mdy")).toBe("2026-03-09");
    expect(parseDateWithOrder("3/9/2026", "dmy")).toBe("2026-09-03");
    expect(parseDateWithOrder("09.03.26", "dmy")).toBe("2026-03-09");
  });
  it("rejects nonsense", () => {
    expect(parseDateWithOrder("13/40/2026", "mdy")).toBeNull();
    expect(parseDateWithOrder("hello", "mdy")).toBeNull();
    expect(parseDateWithOrder("3/9", "mdy")).toBeNull();
    expect(parseDateWithOrder("3/9/2026", "ymd")).toBeNull();
  });
});

describe("guessColumnMapping", () => {
  it("finds a single amount column", () => {
    const m = guessColumnMapping(["Date", "Description", "Amount", "Balance"]);
    expect(m).toMatchObject({ date: 0, description: 1, amount: 2, debit: null, credit: null });
    expect(mappingIsComplete(m)).toBe(true);
  });
  it("finds debit and credit columns", () => {
    const m = guessColumnMapping(["Posted Date", "Payee", "Debit", "Credit", "Memo"]);
    expect(m).toMatchObject({ date: 0, description: 1, amount: null, debit: 2, credit: 3 });
  });
  it("leaves unknown columns null", () => {
    const m = guessColumnMapping(["foo", "bar"]);
    expect(mappingIsComplete(m)).toBe(false);
  });
});

describe("mapCsvRows", () => {
  const base: ColumnMapping = {
    date: 0,
    description: 1,
    amount: 2,
    debit: null,
    credit: null,
    notes: 3,
    dateOrder: "mdy",
    flipSign: false,
  };

  it("maps signed amounts and reports bad rows with line numbers", () => {
    const { rows, errors } = mapCsvRows(
      [
        ["3/9/2026", "Coffee", "-4.50", "latte"],
        ["bad", "X", "1.00", ""],
        ["3/10/2026", "", "1.00", ""],
        ["3/11/2026", "Rent", "abc", ""],
        ["3/12/2026", "Zero", "0.00", ""],
        ["3/13/2026", "Pay", "$1,200.00", ""],
      ],
      base,
    );
    expect(rows).toEqual([
      { line: 2, date: "2026-03-09", amountCents: -450, merchant: "Coffee", notes: "latte" },
      { line: 7, date: "2026-03-13", amountCents: 120_000, merchant: "Pay", notes: null },
    ]);
    expect(errors.map((e) => e.line)).toEqual([3, 4, 5, 6]);
  });

  it("flips the sign for banks that export spending as positive", () => {
    const { rows } = mapCsvRows([["2026-03-09", "Coffee", "4.50", ""]], { ...base, flipSign: true });
    expect(rows[0]!.amountCents).toBe(-450);
  });

  it("combines debit and credit columns", () => {
    const mapping = { ...base, amount: null, debit: 2, credit: 3, notes: null };
    const { rows, errors } = mapCsvRows(
      [
        ["2026-03-09", "Coffee", "4.50", ""],
        ["2026-03-10", "Refund", "", "10.00"],
        ["2026-03-11", "Neither", "", ""],
      ],
      mapping,
    );
    expect(rows.map((r) => r.amountCents)).toEqual([-450, 1000]);
    expect(errors).toEqual([{ line: 4, message: "Amount is zero" }]);
  });

  it("never produces floats", () => {
    const { rows } = mapCsvRows([["2026-03-09", "Odd", "0.1", ""]], base);
    expect(rows[0]!.amountCents).toBe(10);
  });
});

describe("duplicates", () => {
  const key = (merchant: string, amountCents = -450, date = "2026-03-09") => duplicateKey({ date, amountCents, merchant });

  it("normalises case and spacing", () => {
    expect(key("  Corner   Coffee ")).toBe(key("corner coffee"));
    expect(key("Coffee")).not.toBe(key("Coffee", -451));
  });

  it("matches one-to-one", () => {
    expect(flagDuplicates([key("Coffee"), key("Coffee"), key("Tea")], [key("coffee")])).toEqual([true, false, false]);
    expect(flagDuplicates([key("Coffee")], [])).toEqual([false]);
  });
});
