// Turning what a browser or the phone app sends about itself (the "user agent") into words for the sessions list.
// Rough on purpose: it names the common browsers and systems and says "Unknown device" for the rest.

/** "Chrome on Windows", "Safari on iPhone", "Phone app (iOS)", or "Unknown device". */
export function describeDevice(userAgent: string | null | undefined): string {
  const ua = (userAgent ?? "").trim();
  if (ua === "") return "Unknown device";

  // The phone app is not a browser: its networking layer names itself (CFNetwork on iOS, okhttp on Android).
  if (/CFNetwork|Darwin/i.test(ua) && !/Mozilla/i.test(ua)) return "Phone app (iOS)";
  if (/okhttp/i.test(ua)) return "Phone app (Android)";
  if (/^Expo\b/i.test(ua)) return "Phone app";

  const system = /iPhone/i.test(ua)
    ? "iPhone"
    : /iPad/i.test(ua)
      ? "iPad"
      : /Android/i.test(ua)
        ? "Android"
        : /Windows/i.test(ua)
          ? "Windows"
          : /Macintosh|Mac OS X/i.test(ua)
            ? "Mac"
            : /CrOS/i.test(ua)
              ? "ChromeOS"
              : /Linux/i.test(ua)
                ? "Linux"
                : null;

  // Order matters: Edge, Opera and Chrome on iOS also say "Safari" or "Chrome".
  const browser = /Edg(e|A|iOS)?\//i.test(ua)
    ? "Edge"
    : /OPR\/|Opera/i.test(ua)
      ? "Opera"
      : /Firefox\/|FxiOS/i.test(ua)
        ? "Firefox"
        : /Chrome\/|CriOS/i.test(ua)
          ? "Chrome"
          : /Safari\//i.test(ua)
            ? "Safari"
            : null;

  if (browser && system) return `${browser} on ${system}`;
  return browser ?? system ?? "Unknown device";
}

const plural = (count: number, unit: string) => `${count} ${unit}${count === 1 ? "" : "s"} ago`;

/** How long ago something happened, in words: "Just now", "5 minutes ago", "3 hours ago", "2 days ago". */
export function describeAge(milliseconds: number): string {
  const minutes = Math.floor(Math.max(0, milliseconds) / 60_000);
  if (minutes < 1) return "Just now";
  if (minutes < 60) return plural(minutes, "minute");
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return plural(hours, "hour");
  return plural(Math.floor(hours / 24), "day");
}
