import { handleTRPCRequest } from "@budget/api";

function handler(req: Request) {
  return handleTRPCRequest(req, "/api/trpc");
}

export { handler as GET, handler as POST };
