import { describe, expect, it } from "vitest";

import { csvCell, money, monthEndBalances, toCsv } from "./csv-write";

describe("csvCell", () => {
  it("writes plain text, numbers and empties as they are", () => {
    expect(csvCell("Coffee")).toBe("Coffee");
    expect(csvCell(42)).toBe("42");
    expect(csvCell(true)).toBe("true");
    expect(csvCell(null)).toBe("");
    expect(csvCell(undefined)).toBe("");
  });

  it("quotes cells with commas, quotes and line breaks", () => {
    expect(csvCell("a,b")).toBe('"a,b"');
    expect(csvCell('say "hi"')).toBe('"say ""hi"""');
    expect(csvCell("line1\nline2")).toBe('"line1\nline2"');
    expect(csvCell("line1\r\nline2")).toBe('"line1\r\nline2"');
  });

  it.each(["=SUM(A1:A9)", "+1+1", "-2+3", "@cmd", "\tcmd", "\rcmd", '=HYPERLINK("http://evil.test","x")'])(
    "neutralises text a spreadsheet would run as a formula: %j",
    (text) => {
      expect(csvCell(text).replace(/^"/, "")).toMatch(/^'/);
    },
  );

  it("leaves a formula-like character in the middle of text alone", () => {
    expect(csvCell("A=B")).toBe("A=B");
    expect(csvCell("5-3")).toBe("5-3");
  });

  it("writes amounts as plain decimal numbers, including negative ones, without neutralising them", () => {
    expect(csvCell(money(-1234))).toBe("-12.34");
    expect(csvCell(money(5))).toBe("0.05");
    expect(csvCell(money(0))).toBe("0.00");
    expect(csvCell(money(100000))).toBe("1000.00");
  });
});

describe("toCsv", () => {
  it("writes a BOM, a header and CRLF-separated rows", () => {
    expect(toCsv(["Date", "Merchant", "Amount"], [["2026-01-02", "Cafe, Inc", money(-450)]])).toBe(
      '﻿Date,Merchant,Amount\r\n2026-01-02,"Cafe, Inc",-4.50\r\n',
    );
  });

  it("writes just the header when there are no rows", () => {
    expect(toCsv(["A", "B"], [])).toBe("﻿A,B\r\n");
  });
});

describe("monthEndBalances", () => {
  it("carries the balance forward through months with no change", () => {
    expect(monthEndBalances(1000, { "2026-02": 500, "2026-04": -200 }, ["2026-01", "2026-02", "2026-03", "2026-04"])).toEqual([
      1000, 1500, 1500, 1300,
    ]);
  });

  it("returns nothing for no months", () => {
    expect(monthEndBalances(1000, {}, [])).toEqual([]);
  });
});
