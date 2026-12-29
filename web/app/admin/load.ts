import type { AdminSheet } from "../../contract/admin.ts";
import { adminSheet } from "../../server/admin/admin-sheet.ts";
import type { SignedIn } from "../../server/auth/session.ts";
import type { Scores } from "../../server/review/person-row.ts";
import { database } from "../../server/store/database.ts";
import { loadOrRefusal } from "../load.ts";

/**
The list of the administrator or the server's own words why it is closed.
*/
export function loadAdminSheet(
  viewer: SignedIn,
  scores: Scores | "analysis",
): Promise<AdminSheet | string> {
  return loadOrRefusal(async () => adminSheet(await database(), viewer, scores));
}
