// Gives the first administrator of a working database a one-time link to name a password.
import { readSettings } from "../settings.ts";
import { checkMode, connect } from "../store/database.ts";
import { firstAdminLink } from "./work.ts";

const settings = readSettings();
if (settings.mode !== "WORK") {
  throw new Error(
    "The training people have their passwords already: the link is for APP_MODE=work",
  );
}
// The link opens the account of the administrator: it must not stay in a file or in a log.
if (!process.stdout.isTTY) throw new Error("Run it in a terminal: the link is shown only there");
const client = await connect(settings);
await checkMode(client, settings.mode);
try {
  const path = await firstAdminLink(client, settings.firstAdminEmail);
  console.log(`${new URL(path, settings.appUrl).href}\nIt works once and for seven days.`);
} finally {
  await client.$disconnect();
}
