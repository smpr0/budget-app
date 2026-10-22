import { CountryCode, Configuration, PlaidApi, PlaidEnvironments, Products } from "plaid";

import { parseEncryptionKey } from "./crypto";
import { env } from "./env";

/**
 * Everything the app needs from Plaid, as plain data. The sync engine and the routers only know this interface, so
 * tests use a fake and the rest of the code never touches the Plaid SDK's types. Amounts are Plaid's decimal dollars
 * (money out positive); `@budget/core` converts them.
 */
export type PlaidAccount = {
  accountId: string;
  name: string;
  officialName: string | null;
  mask: string | null;
  type: string;
  subtype: string | null;
  /** In dollars, as Plaid reports it. Null when the bank doesn't say. */
  currentBalance: number | null;
  currency: string | null;
};

export type PlaidTransaction = {
  transactionId: string;
  accountId: string;
  /** "YYYY-MM-DD" */
  date: string;
  amount: number;
  name: string;
  merchantName: string | null;
  pending: boolean;
};

export type PlaidSyncPage = {
  added: PlaidTransaction[];
  modified: PlaidTransaction[];
  removed: string[];
  nextCursor: string;
  hasMore: boolean;
};

export interface PlaidGateway {
  /** With an access token, the link is for signing in again to an existing connection (Plaid's "update mode"). */
  createLinkToken(userId: string, accessToken?: string): Promise<string>;
  exchangePublicToken(publicToken: string): Promise<{ accessToken: string; itemId: string }>;
  /** Best effort: null when the bank's name can't be found. */
  getInstitutionName(accessToken: string): Promise<string | null>;
  getAccounts(accessToken: string): Promise<PlaidAccount[]>;
  /** One page of changes since `cursor` (null for the first sync). */
  syncTransactions(accessToken: string, cursor: string | null): Promise<PlaidSyncPage>;
  removeItem(accessToken: string): Promise<void>;
}

/** Plaid answered with an error. `code` is Plaid's error code, for example `ITEM_LOGIN_REQUIRED`. */
export class PlaidApiError extends Error {
  constructor(readonly code: string) {
    super(`Plaid error: ${code}`);
    this.name = "PlaidApiError";
  }
}

/** Plaid's error code from a failed SDK call, or null if the failure wasn't a Plaid error response. */
function errorCodeOf(error: unknown): string | null {
  const code = (error as { response?: { data?: { error_code?: unknown } } } | null)?.response?.data?.error_code;
  return typeof code === "string" ? code : null;
}

/** Runs a Plaid call and turns its failures into `PlaidApiError`, dropping the SDK's request details. */
async function call<T>(request: () => Promise<{ data: T }>): Promise<T> {
  try {
    return (await request()).data;
  } catch (error) {
    // The SDK's own error carries the request, including the access token and secret: never pass it on.
    const code = errorCodeOf(error);
    throw code ? new PlaidApiError(code) : new Error("Couldn't reach Plaid");
  }
}

export function createPlaidGateway(options: { clientId: string; secret: string; environment: "sandbox" | "production" }): PlaidGateway {
  const client = new PlaidApi(
    new Configuration({
      basePath: PlaidEnvironments[options.environment],
      baseOptions: { headers: { "PLAID-CLIENT-ID": options.clientId, "PLAID-SECRET": options.secret } },
    }),
  );

  return {
    async createLinkToken(userId, accessToken) {
      const data = await call(() =>
        client.linkTokenCreate({
          user: { client_user_id: userId },
          client_name: "Budget App",
          country_codes: [CountryCode.Us],
          language: "en",
          // Update mode reuses the connection's products and must not list them again.
          ...(accessToken ? { access_token: accessToken } : { products: [Products.Transactions] }),
        }),
      );
      return data.link_token;
    },

    async exchangePublicToken(publicToken) {
      const data = await call(() => client.itemPublicTokenExchange({ public_token: publicToken }));
      return { accessToken: data.access_token, itemId: data.item_id };
    },

    async getInstitutionName(accessToken) {
      try {
        const item = await call(() => client.itemGet({ access_token: accessToken }));
        const institutionId = item.item.institution_id;
        if (!institutionId) return null;
        const institution = await call(() =>
          client.institutionsGetById({ institution_id: institutionId, country_codes: [CountryCode.Us] }),
        );
        return institution.institution.name;
      } catch {
        return null;
      }
    },

    async getAccounts(accessToken) {
      const data = await call(() => client.accountsGet({ access_token: accessToken }));
      return data.accounts.map((account) => ({
        accountId: account.account_id,
        name: account.name,
        officialName: account.official_name,
        mask: account.mask,
        type: account.type,
        subtype: account.subtype,
        currentBalance: account.balances.current,
        currency: account.balances.iso_currency_code,
      }));
    },

    async syncTransactions(accessToken, cursor) {
      const data = await call(() =>
        client.transactionsSync({ access_token: accessToken, cursor: cursor ?? undefined, count: 250 }),
      );
      const toTransaction = (t: (typeof data.added)[number]): PlaidTransaction => ({
        transactionId: t.transaction_id,
        accountId: t.account_id,
        date: t.date,
        amount: t.amount,
        name: t.name,
        merchantName: t.merchant_name ?? null,
        pending: t.pending,
      });
      return {
        added: data.added.map(toTransaction),
        modified: data.modified.map(toTransaction),
        removed: data.removed.flatMap((t) => (t.transaction_id ? [t.transaction_id] : [])),
        nextCursor: data.next_cursor,
        hasMore: data.has_more,
      };
    },

    async removeItem(accessToken) {
      await call(() => client.itemRemove({ access_token: accessToken }));
    },
  };
}

/** The gateway plus the key that encrypts access tokens. Both are needed, so the pair is all-or-nothing. */
export type PlaidConfig = { gateway: PlaidGateway; key: Buffer };

let cached: PlaidConfig | null | undefined;

/** Bank sync is on only when the Plaid keys and the encryption key are all set. */
export function getPlaidConfig(): PlaidConfig | null {
  if (cached !== undefined) return cached;
  const { PLAID_CLIENT_ID, PLAID_SECRET, PLAID_ENV, PLAID_TOKEN_ENCRYPTION_KEY } = env;
  cached =
    PLAID_CLIENT_ID && PLAID_SECRET && PLAID_TOKEN_ENCRYPTION_KEY
      ? {
          gateway: createPlaidGateway({
            clientId: PLAID_CLIENT_ID,
            secret: PLAID_SECRET,
            environment: PLAID_ENV ?? "sandbox",
          }),
          key: parseEncryptionKey(PLAID_TOKEN_ENCRYPTION_KEY),
        }
      : null;
  return cached;
}
