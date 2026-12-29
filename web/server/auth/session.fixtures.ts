import type { PrismaClient } from "../../generated/client.ts";
import { inTransaction } from "../store/database.ts";
import { writeSession } from "./session.ts";

/**
A session of the person without a sign-in, even of a removed one.
*/
export function startSession(
  client: PrismaClient,
  personId: string,
  samlRequestId?: string,
): Promise<string> {
  return inTransaction(client, (store) => writeSession(store, personId, samlRequestId));
}
