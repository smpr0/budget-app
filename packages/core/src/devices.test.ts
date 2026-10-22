import { describe, expect, it } from "vitest";

import { describeAge, describeDevice } from "./devices";

describe("describeDevice", () => {
  const cases: [string, string][] = [
    ["Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36", "Chrome on Windows"],
    ["Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36 Edg/130.0.0.0", "Edge on Windows"],
    ["Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15", "Safari on Mac"],
    ["Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1", "Safari on iPhone"],
    ["Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/130.0.0.0 Mobile/15E148 Safari/604.1", "Chrome on iPhone"],
    ["Mozilla/5.0 (iPad; CPU OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1", "Safari on iPad"],
    ["Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36", "Chrome on Android"],
    ["Mozilla/5.0 (X11; Linux x86_64; rv:131.0) Gecko/20100101 Firefox/131.0", "Firefox on Linux"],
    ["Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36", "Chrome on ChromeOS"],
    ["Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36 OPR/115.0.0.0", "Opera on Windows"],
  ];

  it.each(cases)("%s", (userAgent, expected) => {
    expect(describeDevice(userAgent)).toBe(expected);
  });

  it("recognises the phone app by its networking layer", () => {
    expect(describeDevice("BudgetApp/1 CFNetwork/1568.100.1 Darwin/24.0.0")).toBe("Phone app (iOS)");
    expect(describeDevice("okhttp/4.12.0")).toBe("Phone app (Android)");
    expect(describeDevice("Expo/58.0")).toBe("Phone app");
  });

  it("says Unknown device when there is nothing to go on", () => {
    expect(describeDevice(null)).toBe("Unknown device");
    expect(describeDevice(undefined)).toBe("Unknown device");
    expect(describeDevice("   ")).toBe("Unknown device");
    expect(describeDevice("curl/8.4.0")).toBe("Unknown device");
  });

  it("names just the system or just the browser when that is all it can tell", () => {
    expect(describeDevice("SomeApp (Windows)")).toBe("Windows");
    expect(describeDevice("Safari/605.1.15")).toBe("Safari");
  });
});

describe("describeAge", () => {
  const minute = 60_000;

  it("says just now under a minute, and for a negative gap", () => {
    expect(describeAge(0)).toBe("Just now");
    expect(describeAge(59_999)).toBe("Just now");
    expect(describeAge(-5000)).toBe("Just now");
  });

  it("counts minutes, hours and days, singular and plural", () => {
    expect(describeAge(minute)).toBe("1 minute ago");
    expect(describeAge(5 * minute)).toBe("5 minutes ago");
    expect(describeAge(59 * minute)).toBe("59 minutes ago");
    expect(describeAge(60 * minute)).toBe("1 hour ago");
    expect(describeAge(23 * 60 * minute)).toBe("23 hours ago");
    expect(describeAge(24 * 60 * minute)).toBe("1 day ago");
    expect(describeAge(10 * 24 * 60 * minute)).toBe("10 days ago");
  });
});
