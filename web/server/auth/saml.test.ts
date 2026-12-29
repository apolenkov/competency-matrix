import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";

import type { Prisma } from "../../generated/client.ts";
import { readSettings } from "../settings.ts";
import { openTestDatabase } from "../store/testing.fixtures.ts";
import {
  type Answer,
  EMAIL_ADDRESS,
  encoded,
  ISSUER,
  PERSISTENT,
  requestIn,
  signedAnswer,
  type Signing,
  testProvider,
  TRANSIENT,
  UNSPECIFIED,
} from "./saml.fixtures.ts";
import { type SignInOutcome, signInWithSaml, startSignIn } from "./saml.ts";
import { readSamlForm } from "./saml-form.ts";
import { samlRequests } from "./saml-requests.ts";
import { startSession } from "./session.fixtures.ts";
import { whoIs } from "./session.ts";

const PROVIDER = testProvider();
const STRANGER = testProvider();
const FAILED = { problem: "failed" };
const UNKNOWN = { problem: "unknown" };

const database = await openTestDatabase();
after(() => database.close());

async function addPerson(data: Partial<Prisma.PersonCreateInput> = {}): Promise<{
  readonly id: string;
  readonly email: string;
  readonly subject: string;
}> {
  const number = randomUUID();
  const email = `person-${number}@example.test`;
  const { id } = await database.client.person.create({
    data: { name: `Person ${number}`, email, ...data },
  });
  return { id, email, subject: `G-${number}` };
}

async function newRequest(): Promise<string> {
  const { requestId } = await startSignIn(database.client, PROVIDER.settings);
  return requestId;
}

/**
Sends the answer from the browser that began the request, unless the test names another one.
*/
function send(xml: string, browserRequest?: string): Promise<SignInOutcome> {
  const requestId = browserRequest ?? / InResponseTo="([^"]+)"/u.exec(xml)?.[1];
  return signInWithSaml(database.client, PROVIDER.settings, { text: encoded(xml), requestId });
}

async function signIn(
  answer: Omit<Answer, "requestId">,
  signing: Signing = {},
): Promise<SignInOutcome> {
  return send(signedAnswer(PROVIDER, { requestId: await newRequest(), ...answer }, signing));
}

async function subjectOf(id: string): Promise<string | null> {
  const person = await database.client.person.findUniqueOrThrow({ where: { id } });
  return person.ssoSubject;
}

/**
The refusal must leave neither a session nor a new person behind.
*/
async function assertRefused(
  attempt: () => Promise<SignInOutcome>,
  expected: { readonly problem: string },
): Promise<void> {
  const { session, person, auditEvent } = database.client;
  const counts = () => Promise.all([session.count(), person.count(), auditEvent.count()]);
  const earlier = await counts();
  assert.deepEqual(await attempt(), expected);
  assert.deepEqual(await counts(), earlier);
}

async function assertSignedIn(outcome: SignInOutcome, personId: string): Promise<void> {
  assert.ok("key" in outcome);
  const viewer = await whoIs(database.client, outcome.key);
  assert.equal(viewer?.personId, personId);
}

test("the request to the provider: carries our name, the return address and the permanent identifier format", async () => {
  const { address, requestId } = await startSignIn(database.client, PROVIDER.settings);
  const request = requestIn(address);
  assert.ok(request.includes(` ID="${requestId}"`));
  assert.ok(address.startsWith(`${PROVIDER.settings.entryPoint}?SAMLRequest=`));
  assert.match(
    request,
    /AssertionConsumerServiceURL="https:\/\/matrix\.example\.test\/auth\/saml\/callback"/u,
  );
  assert.ok(request.includes(`>${ISSUER}<`));
  assert.ok(request.includes(PERSISTENT));
});

test("the request to the provider: a new request removes those older than ten minutes and keeps the rest", async () => {
  const old = await newRequest();
  const fresh = await newRequest();
  await age(old, 11);
  await age(fresh, 9);
  await newRequest();
  const left = await database.client.samlRequest.findMany({
    where: { id: { in: [old, fresh] } },
  });
  assert.deepEqual(
    left.map(({ id }) => id),
    [fresh],
  );
});

async function age(id: string, minutes: number): Promise<void> {
  const createdAt = new Date(Date.now() - minutes * 60_000);
  await database.client.samlRequest.update({ where: { id }, data: { createdAt } });
}

test("a person from the list: the first sign-in finds the person by email and keeps the permanent identifier", async () => {
  const { id, email, subject } = await addPerson();
  const outcome = await signIn({ nameId: subject, email: ` ${email.toUpperCase()} ` });
  await assertSignedIn(outcome, id);
  assert.equal(await subjectOf(id), subject);
});

test("a person from the list: the second sign-in needs only the identifier, whatever the email", async () => {
  const { id, email, subject } = await addPerson();
  await signIn({ nameId: subject, email });
  await assertSignedIn(await signIn({ nameId: subject, email: "renamed@example.test" }), id);
  await assertSignedIn(await signIn({ nameId: subject }), id);
});

test("a person from the list: the identifier wins over the email of another person", async () => {
  const owner = await addPerson({ ssoSubject: "G-owner" });
  const other = await addPerson();
  await assertSignedIn(await signIn({ nameId: "G-owner", email: other.email }), owner.id);
  assert.equal(await subjectOf(other.id), null);
});

test("a person from the list: the session remembers the request it answers", async () => {
  const { id, email, subject } = await addPerson();
  const requestId = await newRequest();
  await send(signedAnswer(PROVIDER, { requestId, nameId: subject, email }));
  const session = await database.client.session.findFirstOrThrow({ where: { personId: id } });
  assert.equal(session.samlRequestId, requestId);
});

test("a person who is not let in: an email that is not in the list", async () => {
  await assertRefused(() => signIn({ nameId: "G-new", email: "new@example.test" }), UNKNOWN);
});

test("a person who is not let in: an unknown identifier without an email", async () => {
  await assertRefused(() => signIn({ nameId: "G-new" }), UNKNOWN);
});

test("a person who is not let in: an email tied to another identifier", async () => {
  const { id, email } = await addPerson({ ssoSubject: "G-first" });
  await assertRefused(() => signIn({ nameId: "G-second", email }), UNKNOWN);
  // The identifier is compared letter by letter.
  await assertRefused(() => signIn({ nameId: "g-first", email }), UNKNOWN);
  assert.equal(await subjectOf(id), "G-first");
});

test("a person who is not let in: an inactive person, by email and by identifier", async () => {
  const byEmail = await addPerson({ isActive: false });
  await assertRefused(() => signIn({ nameId: byEmail.subject, email: byEmail.email }), UNKNOWN);
  assert.equal(await subjectOf(byEmail.id), null);
  await addPerson({ isActive: false, ssoSubject: "G-left" });
  await assertRefused(() => signIn({ nameId: "G-left" }), UNKNOWN);
});

test("a person who is not let in: an inactive identifier does not pass to the owner of the email", async () => {
  await addPerson({ isActive: false, ssoSubject: "G-gone" });
  const { id, email } = await addPerson();
  await assertRefused(() => signIn({ nameId: "G-gone", email }), UNKNOWN);
  assert.equal(await subjectOf(id), null);
});

test("a person who is not let in: an empty or temporary identifier", async () => {
  const { id, email, subject } = await addPerson();
  await assertRefused(() => signIn({ nameId: "", email }), FAILED);
  await assertRefused(() => signIn({ nameId: "  ", email }), FAILED);
  await assertRefused(() => signIn({ nameId: subject, email, nameIdFormat: TRANSIENT }), FAILED);
  assert.equal(await subjectOf(id), null);
});

test("a person who is not let in: any identifier format but the persistent one", async () => {
  const { id, email, subject } = await addPerson();
  const answer = { nameId: subject, email };
  for (const nameIdFormat of [EMAIL_ADDRESS, UNSPECIFIED, null]) {
    await assertRefused(() => signIn({ ...answer, nameIdFormat }), FAILED);
  }
  assert.equal(await subjectOf(id), null);
  await assertSignedIn(await signIn({ ...answer, nameIdFormat: PERSISTENT }), id);
});

test("a person who is not let in: an attribute that stands in for an empty identifier", async () => {
  await addPerson({ ssoSubject: "G-target" });
  const answer = { nameId: "", email: "G-target", emailName: "nameID" };
  await assertRefused(() => signIn(answer), FAILED);
});

test("an answer that is not accepted: signed with a key of someone else", async () => {
  const { email, subject } = await addPerson();
  const answer = { requestId: await newRequest(), nameId: subject, email };
  await assertRefused(() => send(signedAnswer(STRANGER, answer)), FAILED);
});

test("an answer that is not accepted: without one of the two signatures", async () => {
  const { email, subject } = await addPerson();
  const answer = { nameId: subject, email };
  await assertRefused(() => signIn(answer, { parts: ["Assertion"] }), FAILED);
  await assertRefused(() => signIn(answer, { parts: ["Response"] }), FAILED);
  await assertRefused(() => signIn(answer, { parts: [] }), FAILED);
});

test("an answer that is not accepted: signed with SHA-1", async () => {
  const { email, subject } = await addPerson();
  await assertRefused(() => signIn({ nameId: subject, email }, { algorithm: "sha1" }), FAILED);
});

test("an answer that is not accepted: changed after it was signed", async () => {
  const victim = await addPerson({ ssoSubject: "G-100" });
  const answer = { requestId: await newRequest(), nameId: "G-101" };
  const signed = signedAnswer(PROVIDER, answer);
  const changed = signed.replace(">G-101<", () => ">G-100<");
  assert.notEqual(changed, signed);
  await assertRefused(() => send(changed), FAILED);
  assert.equal(await subjectOf(victim.id), "G-100");
});

test("an answer that is not accepted: to a request we never sent or sent too long ago", async () => {
  const { email, subject } = await addPerson();
  const person = { nameId: subject, email };
  const never = signedAnswer(PROVIDER, { requestId: "_never-sent", ...person });
  await assertRefused(() => send(never), FAILED);
  const requestId = await newRequest();
  await age(requestId, 11);
  await assertRefused(() => send(signedAnswer(PROVIDER, { requestId, ...person })), FAILED);
});

test("an answer that is not accepted: late by more than the allowed five seconds", async () => {
  const { id, email, subject } = await addPerson();
  await assertRefused(() => signIn({ nameId: subject, email, endsIn: -6000 }), FAILED);
  await assertSignedIn(await signIn({ nameId: subject, email, endsIn: -1000 }), id);
});

test("an answer that is not accepted: addressed to another application", async () => {
  const { email, subject } = await addPerson();
  const answer = { nameId: subject, email, audience: "another-application" };
  await assertRefused(() => signIn(answer), FAILED);
});

test("an answer that is not accepted: not an answer at all", async () => {
  await assertRefused(() => send("<a/>"), FAILED);
  await assertRefused(() => send("text"), FAILED);
});

test("an answer that is not accepted: brought without a request, refused before it is read", async () => {
  const { id, email, subject } = await addPerson();
  const answer = { requestId: await newRequest(), nameId: subject, email };
  const text = encoded(signedAnswer(PROVIDER, answer));
  for (const requestId of [undefined, ""]) {
    const bare = { text, requestId };
    await assertRefused(() => signInWithSaml(database.client, PROVIDER.settings, bare), FAILED);
  }
  // Reading the answer would have used up the request.
  await assertSignedIn(await send(signedAnswer(PROVIDER, answer)), id);
});

test("an answer that is not accepted: brought by a browser that began another request", async () => {
  const { id, email, subject } = await addPerson();
  const answer = { requestId: await newRequest(), nameId: subject, email };
  const other = await newRequest();
  await assertRefused(() => send(signedAnswer(PROVIDER, answer), other), FAILED);
  assert.equal(await subjectOf(id), null);
});

test("the same answer again: is refused after it has been used", async () => {
  const { id, email, subject } = await addPerson();
  const answer = { requestId: await newRequest(), nameId: subject, email };
  const xml = signedAnswer(PROVIDER, answer);
  await assertSignedIn(await send(xml), id);
  await assertRefused(() => send(xml), FAILED);
});

test("the same answer again: two copies at once open one session", async () => {
  const { id, email, subject } = await addPerson();
  const answer = { requestId: await newRequest(), nameId: subject, email };
  const xml = signedAnswer(PROVIDER, answer);
  const outcomes = await Promise.all([send(xml), send(xml)]);
  assert.equal(outcomes.filter((outcome) => "key" in outcome).length, 1);
  assert.equal(outcomes.filter((outcome) => "problem" in outcome).length, 1);
  assert.equal(await database.client.session.count({ where: { personId: id } }), 1);
});

test("the same answer again: a request is given out once, even to two takers at once", async () => {
  const requests = samlRequests(database.client);
  const id = await newRequest();
  const taken = await Promise.all([requests.consumeAsync?.(id), requests.consumeAsync?.(id)]);
  assert.equal(taken.filter((value) => typeof value === "string").length, 1);
});

test("the same answer again: the database itself refuses a second session for one request", async () => {
  const { id } = await addPerson();
  await startSession(database.client, id, "_one-request");
  await assert.rejects(startSession(database.client, id, "_one-request"), { code: "P2002" });
  assert.equal(await database.client.session.count({ where: { personId: id } }), 1);
});

function form(body: string, type = "application/x-www-form-urlencoded"): Request {
  const headers = { "content-type": type };
  return new Request(PROVIDER.settings.callbackUrl, { method: "POST", headers, body });
}

test("the form with the answer: gives the answer as it was sent", async () => {
  const body = new URLSearchParams({ SAMLResponse: "a+b/c=", RelayState: "" }).toString();
  assert.equal(await readSamlForm(form(body)), "a+b/c=");
});

test("the form with the answer: is refused when it has another type, no answer or two answers", async () => {
  assert.equal(await readSamlForm(form("SAMLResponse=a", "text/plain")), null);
  assert.equal(await readSamlForm(form("RelayState=a")), null);
  assert.equal(await readSamlForm(form("SAMLResponse=a&SAMLResponse=b")), null);
});

test("the form with the answer: is refused above 256 KB", async () => {
  const name = "SAMLResponse=";
  const longest = "a".repeat(256 * 1024 - name.length);
  assert.equal(await readSamlForm(form(name + longest)), longest);
  assert.equal(await readSamlForm(form(`${name}${longest}a`)), null);
});

const { entryPoint, issuer, idpCert } = PROVIDER.settings;
const saml = { SAML_ENTRY_POINT: entryPoint, SAML_ISSUER: issuer, SAML_IDP_CERT: idpCert };
const work = { NODE_ENV: "test", APP_MODE: "work", DATABASE_URL: "postgresql://db" } as const;
const training = { NODE_ENV: "test", APP_MODE: "training" } as const;

test("the settings of the sign-in: give the return address from the address of the application", () => {
  const APP_URL = "https://matrix.example.test";
  assert.deepEqual(readSettings({ ...work, ...saml, APP_URL }).saml, PROVIDER.settings);
});

test("the settings of the sign-in: are refused with a broken certificate", () => {
  const broken = { ...training, ...saml, SAML_IDP_CERT: "bm90IGEgY2VydGlmaWNhdGU=" };
  assert.throws(() => readSettings(broken), /Not a certificate/u);
});

function settingsAt(protocol: "http" | "https", host: string): string | undefined {
  return readSettings({ ...work, ...saml, APP_URL: `${protocol}://${host}` }).saml?.callbackUrl;
}

test("the settings of the sign-in: need https everywhere except localhost", () => {
  assert.throws(() => settingsAt("http", "matrix.example.test"), /begin with https/u);
  assert.throws(() => settingsAt("http", "localhost.example.test"), /begin with https/u);
  assert.ok(settingsAt("http", "localhost:3514")?.includes("localhost:3514"));
  assert.ok(settingsAt("https", "matrix.example.test")?.startsWith("https:"));
});
