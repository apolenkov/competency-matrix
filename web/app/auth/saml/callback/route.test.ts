import assert from "node:assert/strict";
import { after, mock, test } from "node:test";

import {
  type Answer,
  encoded,
  requestIn,
  signedAnswer,
  testProvider,
} from "../../../../server/auth/saml.fixtures.ts";
import { openRouteDatabase } from "../../../../server/store/testing.fixtures.ts";
import { GET } from "../login/route.ts";
import { POST } from "./route.ts";

const ADDRESS = "https://matrix.example.test";
const CLEARED = "matrix_saml_request=; Path=/auth/saml; HttpOnly; Secure; SameSite=None; Max-Age=0";
const PROVIDER = testProvider();
const { client, close } = await openRouteDatabase({
  APP_MODE: "training",
  APP_URL: ADDRESS,
  SAML_ENTRY_POINT: PROVIDER.settings.entryPoint,
  SAML_ISSUER: PROVIDER.settings.issuer,
  SAML_IDP_CERT: PROVIDER.settings.idpCert,
});
const journal = mock.method(console, "error", () => null);
after(close);

const person = { name: "Person", email: "person@example.test" };
const { id: personId } = await client.person.create({ data: person });

interface Begun {
  readonly requestId: string;
  readonly fullCookie: string;
  /**
  What the browser sends back.
  */
  readonly cookie: string;
}

async function begin(from?: string): Promise<Begun> {
  const query = from === undefined ? "" : `?from=${encodeURIComponent(from)}`;
  const response = await GET(new Request(`${ADDRESS}/auth/saml/login${query}`));
  const request = requestIn(response.headers.get("location") ?? "");
  const [fullCookie = ""] = response.headers.getSetCookie();
  const requestId = / ID="([^"]+)"/u.exec(request)?.[1] ?? "";
  return { requestId, fullCookie, cookie: fullCookie.split(";", 1)[0] ?? "" };
}

function bring(requestId: string, cookie?: string, relay?: string): Promise<Response> {
  return send({ requestId, nameId: "G-1", email: person.email }, cookie, relay);
}

function send(answer: Answer, cookie?: string, relay?: string): Promise<Response> {
  const body = new URLSearchParams({ SAMLResponse: encoded(signedAnswer(PROVIDER, answer)) });
  if (relay !== undefined) body.set("RelayState", relay);
  const headers = new Headers(cookie === undefined ? {} : { cookie });
  return POST(new Request(PROVIDER.settings.callbackUrl, { method: "POST", headers, body }));
}

async function assertRefused(response: Response, cookies = [CLEARED]): Promise<void> {
  assert.equal(response.status, 303);
  assert.equal(response.headers.get("location"), `${ADDRESS}/sign-in?problem=failed`);
  assert.deepEqual(response.headers.getSetCookie(), cookies);
  assert.equal(await client.session.count(), 0);
  const { ssoSubject } = await client.person.findUniqueOrThrow({ where: { id: personId } });
  assert.equal(ssoSubject, null);
  assert.deepEqual(journal.mock.calls.at(-1)?.arguments, ["SAML sign-in refused: failed"]);
}

test("the sign-in gives the browser the number of its request for ten minutes", async () => {
  const { requestId, fullCookie } = await begin();
  const rules = "Path=/auth/saml; HttpOnly; Secure; SameSite=None; Max-Age=600";
  assert.equal(fullCookie, `matrix_saml_request=${requestId}; ${rules}`);
});

test("an answer without the cookie is refused", async () => {
  const { requestId } = await begin();
  await assertRefused(await bring(requestId));
  const next = await begin();
  await assertRefused(await bring(next.requestId, "matrix_saml_request="));
});

test("an answer with the cookie of another browser is refused", async () => {
  const mine = await begin();
  const foreign = await begin();
  await assertRefused(await bring(foreign.requestId, mine.cookie), []);
});

test("an answer with two such cookies is refused", async () => {
  const { requestId, cookie } = await begin();
  await assertRefused(await bring(requestId, `matrix_saml_request=_planted; ${cookie}`));
  const next = await begin();
  await assertRefused(await bring(next.requestId, `${next.cookie}; matrix_saml_request=_planted`));
});

// From here on there are sessions: a check by assertRefused, which counts none, goes above.
test("an answer with its own cookie signs the person in and removes the cookie", async () => {
  const { requestId, cookie } = await begin();
  const response = await bring(requestId, `theme=dark; ${cookie}`);
  assert.equal(response.headers.get("location"), `${ADDRESS}/`);
  const [session = "", ...others] = response.headers.getSetCookie();
  assert.match(session, /^matrix_session=[-\w]{43}; Path=\/; HttpOnly; SameSite=Lax; /u);
  assert.deepEqual(others, [CLEARED]);
  assert.equal(await client.session.count({ where: { personId, samlRequestId: requestId } }), 1);
});

test("the person returns to the page asked for at the start, whatever the provider brings", async () => {
  const page = "/admin/people?lead=a&person=b";
  const { requestId, cookie } = await begin(page);
  const response = await bring(requestId, cookie, "/admin/journal");
  const back = `${ADDRESS}/sign-in?from=${encodeURIComponent(page)}`;
  assert.equal(response.headers.get("location"), back);
  const foreign = await begin("//evil.example.test");
  const plain = await bring(foreign.requestId, foreign.cookie, "//evil.example.test");
  assert.equal(plain.headers.get("location"), `${ADDRESS}/`);
});

test("a refusal keeps the page for the next try", async () => {
  const { requestId, cookie } = await begin("/my/card");
  const response = await send({ requestId, nameId: "G-2", email: "nobody@example.test" }, cookie);
  const again = `${ADDRESS}/sign-in?problem=unknown&from=%2Fmy%2Fcard`;
  assert.equal(response.headers.get("location"), again);
  assert.deepEqual(response.headers.getSetCookie(), [CLEARED]);
});

test("of two tabs the first one takes neither the page nor the request of the second", async () => {
  const first = await begin("/my/card");
  const second = await begin("/my/journal");
  // One browser: the cookie of the second request has taken the place of the first one.
  const refused = await bring(first.requestId, second.cookie);
  assert.equal(refused.headers.get("location"), `${ADDRESS}/sign-in?problem=failed`);
  assert.deepEqual(refused.headers.getSetCookie(), []);
  const accepted = await bring(second.requestId, second.cookie);
  const back = `${ADDRESS}/sign-in?from=%2Fmy%2Fjournal`;
  assert.equal(accepted.headers.get("location"), back);
});

test("an unreadable form takes neither the page nor the request that still waits", async () => {
  const { requestId, cookie } = await begin("/my/journal");
  const body = new URLSearchParams({ SAMLResponse: "" });
  const headers = { cookie };
  const broken = new Request(PROVIDER.settings.callbackUrl, { method: "POST", headers, body });
  const refused = await POST(broken);
  assert.equal(refused.headers.get("location"), `${ADDRESS}/sign-in?problem=failed`);
  assert.deepEqual(refused.headers.getSetCookie(), []);
  const accepted = await bring(requestId, cookie);
  const back = `${ADDRESS}/sign-in?from=%2Fmy%2Fjournal`;
  assert.equal(accepted.headers.get("location"), back);
});
