import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

// The phone signs in through Better Auth's Expo client, the server runs the matching plugin. Different versions can
// disagree about the sign-in protocol, and Dependabot updates the phone app and the server separately. This test makes
// a mismatch fail the pull request instead of failing on someone's phone.

const installedVersion = (relativePath: string): string =>
  (JSON.parse(readFileSync(new URL(relativePath, import.meta.url), "utf8")) as { version: string }).version;

const server = (name: string) => installedVersion(`../../../../packages/auth/node_modules/${name}/package.json`);
const phone = (name: string) => installedVersion(`../../node_modules/${name}/package.json`);

describe("Better Auth versions", () => {
  it.each(["better-auth", "@better-auth/expo"])("%s is the same on the phone and on the server", (name) => {
    expect(phone(name)).toBe(server(name));
  });

  it("the Expo plugin and the core library are the same version", () => {
    expect(phone("@better-auth/expo")).toBe(phone("better-auth"));
  });
});
