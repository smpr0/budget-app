/**
 * Local-only test account for manual testing, seeds and end-to-end tests.
 * Never use these values outside a local development database.
 */
export const DEV_USER = {
  name: "Dev User",
  email: "dev@budget-app.test",
  password: "dev-password-123",
} as const;
