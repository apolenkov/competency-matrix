// Loaded before the built application: gives it a working database in memory with one administrator, so the
// checks see the work mode without a server of PostgreSQL. The link of the administrator goes to the parent.
import { testProvider } from "../server/auth/saml.fixtures.ts";
import { firstAdminLink, prepareWork } from "../server/setup/work.ts";
import { openRouteDatabase } from "../server/store/testing.fixtures.ts";

const EMAIL = "first@example.org";
const { settings } = testProvider();
const COMPANY = {
  SAML_ENTRY_POINT: settings.entryPoint,
  SAML_ISSUER: settings.issuer,
  SAML_IDP_CERT: settings.idpCert,
};
const { client } = await openRouteDatabase({
  APP_MODE: "work",
  DATABASE_URL: "postgresql://unused",
  ...(process.env.CHECK_COMPANY === "true" && COMPANY),
});
await prepareWork(client, EMAIL);
console.log(`LINK ${await firstAdminLink(client, EMAIL)}`);
// The administrators are gone, and the container has started again without the preparation of the database.
if (process.env.CHECK_NOBODY === "true") await client.person.updateMany({ data: { email: null } });
