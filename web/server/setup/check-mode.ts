// Runs before the migrations: a wrong setting must not change the tables of someone else's database.
import { readSettings } from "../settings.ts";
import { checkMode, connect } from "../store/database.ts";

const settings = readSettings();
const client = await connect(settings);
const [table] = await client.$queryRaw<{ isThere: boolean }[]>`
  SELECT to_regclass('"Installation"') IS NOT NULL AS "isThere"`;
if (table?.isThere === true && (await client.installation.count()) > 0) {
  await checkMode(client, settings.mode);
}
await client.$disconnect();
