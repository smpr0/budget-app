const { defineConfig } = require("eslint/config");
const expoConfig = require("eslint-config-expo/flat");

module.exports = defineConfig([
  expoConfig,
  { ignores: ["dist/*", ".expo/*"] },
  {
    // The phone bundle must never contain server code (the database driver, secrets). Type-only imports are erased
    // at build time, so they are fine.
    rules: {
      "@typescript-eslint/no-restricted-imports": [
        "error",
        {
          paths: [
            {
              name: "@budget/api",
              allowTypeImports: true,
              message: "Import only types from @budget/api; its runtime code is server-only.",
            },
            { name: "@budget/db", message: "@budget/db is server-only." },
            { name: "@budget/auth", message: "Use @budget/auth/native on the phone; the package root is server-only." },
          ],
          patterns: [{ group: ["@budget/db/*"], message: "@budget/db is server-only." }],
        },
      ],
    },
  },
]);
