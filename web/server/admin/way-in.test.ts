// No change may leave a working base without an administrator who can sign in.
import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";

import type { Prisma, PrismaClient } from "../../generated/client.ts";
import { callerOf } from "../api/caller.fixtures.ts";
import { testProvider } from "../auth/saml.fixtures.ts";
import { person, refusal } from "../review/blind.fixtures.ts";
import { prepareWork } from "../setup/work.ts";
import { openTestDatabase } from "../store/testing.fixtures.ts";

const NOBODY_LEFT = /^После этого в Матрицу не войдёт ни один администратор/u;
const DAY_MS = 86_400_000;
const OTHER = "other@example.test";
Object.assign(process.env, {
  APP_MODE: "work",
  APP_URL: "https://matrix.example.test",
  DATABASE_URL: "postgresql://unused",
});

interface Base {
  readonly client: PrismaClient;
  readonly api: ReturnType<typeof callerOf>;
  readonly otherId: string;
}

/**
The first administrator is signed in but has named no password yet; the other one can sign in as the data say.
*/
async function base(t: TestContext, other: Partial<Prisma.PersonCreateInput>): Promise<Base> {
  const { client, close } = await openTestDatabase();
  t.after(close);
  await prepareWork(client, "first@example.test");
  const { id } = await client.person.findFirstOrThrow();
  const data = { name: "Other", email: OTHER, isAdmin: true, ...other };
  const { id: otherId } = await client.person.create({ data });
  return { client, api: callerOf(client, person(id, { isAdmin: true })), otherId };
}

function linkUntil(expiresAt: Date): Partial<Prisma.PersonCreateInput> {
  return { passwordLink: { create: { tokenHash: "hash", expiresAt } } };
}

async function saveEmail({ api, otherId: personId }: Base, email: string): Promise<void> {
  const empty = { jobTitleId: null, gradeId: null, teamId: null, manualRole: null };
  await api.savePerson({ personId, name: "Other", ...empty, email });
}

function companySignIn(t: TestContext): void {
  const { entryPoint, issuer, idpCert } = testProvider().settings;
  const company = { SAML_ENTRY_POINT: entryPoint, SAML_ISSUER: issuer, SAML_IDP_CERT: idpCert };
  Object.assign(process.env, company);
  t.after(() => {
    // An empty setting counts as absent.
    for (const name of Object.keys(company)) process.env[name] = "";
  });
}

const LOSSES: Readonly<Record<string, (base: Base) => Promise<void>>> = {
  "taking the rights away": ({ api, otherId }) =>
    api.setAdmin({ personId: otherId, isAdmin: false, changesSeen: 0 }),
  "removing the person": ({ api, otherId }) => api.deletePerson({ personId: otherId }),
  "erasing the address": (it) => saveEmail(it, ""),
};

for (const [name, lose] of Object.entries(LOSSES)) {
  test(`${name} never shuts out the last administrator who can sign in`, async (t) => {
    const it = await base(t, { passwordHash: "hash" });
    const where = { id: it.otherId };
    const before = await it.client.person.findUniqueOrThrow({ where });
    const problem = await refusal(lose(it));
    assert.match(problem, NOBODY_LEFT);
    const after = await it.client.person.findUniqueOrThrow({ where });
    assert.deepEqual(after, before);
    assert.equal(await it.client.trash.count(), 0);
    await it.client.person.updateMany({ data: { passwordHash: "hash" } });
    await lose(it);
  });
}

test("a new address closes the only link, so it is refused; with a password it is saved", async (t) => {
  const tomorrow = new Date(Date.now() + DAY_MS);
  const it = await base(t, linkUntil(tomorrow));
  const problem = await refusal(saveEmail(it, "new@example.test"));
  assert.match(problem, NOBODY_LEFT);
  assert.equal(await it.client.passwordLink.count(), 1);
  await it.client.person.update({ where: { id: it.otherId }, data: { passwordHash: "hash" } });
  await saveEmail(it, "new@example.test");
  assert.equal(await it.client.passwordLink.count(), 0);
});

test("a link that still works is a way in, a dead one is not", async (t) => {
  const it = await base(t, { passwordHash: "hash" });
  await it.api.createSignInLink({ personId: it.otherId });
  const { id } = await it.client.person.findFirstOrThrow({ where: { id: { not: it.otherId } } });
  const link = { personId: id, tokenHash: "first", expiresAt: new Date(Date.now() - 1) };
  await it.client.passwordLink.create({ data: link });
  assert.match(await refusal(it.api.deletePerson({ personId: it.otherId })), NOBODY_LEFT);
  const expiresAt = new Date(Date.now() + DAY_MS);
  await it.client.passwordLink.update({ where: { personId: id }, data: { expiresAt } });
  await it.api.deletePerson({ personId: it.otherId });
});

test("an administrator who had no way in may be changed: this is how things are put right", async (t) => {
  const it = await base(t, { email: null });
  await saveEmail(it, OTHER);
  await it.api.setAdmin({ personId: it.otherId, isAdmin: false, changesSeen: 0 });
  const { email, isAdmin } = await it.client.person.findUniqueOrThrow({
    where: { id: it.otherId },
  });
  assert.deepEqual([email, isAdmin], [OTHER, false]);
});

test("the card says what a person still needs to sign in", async (t) => {
  const it = await base(t, { email: null, isAdmin: false });
  const need = async (): Promise<string | undefined> => {
    const { rights } = await it.api.personView({ personId: it.otherId });
    return rights?.signInNeed;
  };
  assert.equal(await need(), "emailAndLink");
  await saveEmail(it, OTHER);
  assert.equal(await need(), "link");
  await it.api.createSignInLink({ personId: it.otherId });
  assert.equal(await need(), "none");
  companySignIn(t);
  assert.equal(await need(), "none");
  await saveEmail(it, "");
  assert.equal(await need(), "email");
});

test("with the sign-in through the company an address or a known number is enough", async (t) => {
  companySignIn(t);
  const it = await base(t, { email: null, ssoSubject: "G-other" });
  await it.client.person.updateMany({ where: { id: { not: it.otherId } }, data: { email: null } });
  assert.match(await refusal(it.api.deletePerson({ personId: it.otherId })), NOBODY_LEFT);
  const first = { ssoSubject: "G-first" };
  await it.client.person.updateMany({ where: { id: { not: it.otherId } }, data: first });
  await it.api.deletePerson({ personId: it.otherId });
});
