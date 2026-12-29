// A sign-in provider for tests: its key, its certificate and its signed answers are made on the spot.
import { generateKeyPairSync, type KeyObject, randomUUID, sign } from "node:crypto";
import { inflateRawSync } from "node:zlib";

import type { SignatureAlgorithm } from "@node-saml/node-saml";
import { signXml } from "@node-saml/node-saml/lib/xml.js";

import type { SamlSettings } from "../settings.ts";

const KEY_BITS = 2048;
const MINUTE_MS = 60_000;
const DER = {
  bits: 0x03,
  text: 0x0c,
  time: 0x17,
  sequence: 0x30,
  set: 0x31,
  twoByteLength: 0x82,
} as const;
const SERIAL = Buffer.from("020101", "hex");
const COMMON_NAME = Buffer.from("0603550403", "hex");
const SHA256_WITH_RSA = Buffer.from("300d06092a864886f70d01010b0500", "hex");
const PROTOCOL = "urn:oasis:names:tc:SAML:2.0:protocol";
const ASSERTION = "urn:oasis:names:tc:SAML:2.0:assertion";

export const PERSISTENT = "urn:oasis:names:tc:SAML:2.0:nameid-format:persistent";
export const TRANSIENT = "urn:oasis:names:tc:SAML:2.0:nameid-format:transient";
export const EMAIL_ADDRESS = "urn:oasis:names:tc:SAML:1.1:nameid-format:emailAddress";
export const UNSPECIFIED = "urn:oasis:names:tc:SAML:1.1:nameid-format:unspecified";
export const ISSUER = "competency-matrix";

/**
Always two bytes of length: longer than needed for a short part, but readers accept it.
*/
function der(tag: number, ...parts: readonly Uint8Array[]): Buffer {
  const body = Buffer.concat(parts);
  const size = Buffer.alloc(2);
  size.writeUInt16BE(body.length);
  return Buffer.concat([Buffer.from([tag, DER.twoByteLength]), size, body]);
}

/**
Node.js reads certificates but does not make them.
*/
function certificateOf(publicKey: KeyObject, privateKey: KeyObject): string {
  const attribute = der(DER.sequence, COMMON_NAME, der(DER.text, Buffer.from("test provider")));
  const name = der(DER.sequence, der(DER.set, attribute));
  const dates = ["260101000000Z", "491231235959Z"].map((date) => der(DER.time, Buffer.from(date)));
  const key = publicKey.export({ type: "spki", format: "der" });
  const content = der(
    DER.sequence,
    SERIAL,
    SHA256_WITH_RSA,
    name,
    der(DER.sequence, ...dates),
    name,
    key,
  );
  const signature = der(DER.bits, Buffer.from([0]), sign("sha256", content, privateKey));
  return der(DER.sequence, content, SHA256_WITH_RSA, signature).toString("base64");
}

export interface TestProvider {
  readonly privateKey: string;
  readonly settings: SamlSettings;
}

export function testProvider(): TestProvider {
  const pair = generateKeyPairSync("rsa", { modulusLength: KEY_BITS });
  return {
    privateKey: pair.privateKey.export({ type: "pkcs8", format: "pem" }),
    settings: {
      entryPoint: "https://sso.example.test/saml",
      issuer: ISSUER,
      idpCert: certificateOf(pair.publicKey, pair.privateKey),
      callbackUrl: "https://matrix.example.test/auth/saml/callback",
    },
  };
}

/**
The request as the provider sees it in the address.
*/
export function requestIn(address: string): string {
  const packed = new URL(address).searchParams.get("SAMLRequest") ?? "";
  return inflateRawSync(Buffer.from(packed, "base64")).toString("utf8");
}

export interface Answer {
  readonly requestId: string;
  readonly nameId: string;
  /**
  Null leaves the NameID without a format; persistent when not given.
  */
  readonly nameIdFormat?: string | null;
  readonly email?: string;
  /**
  The name of the attribute that carries the email.
  */
  readonly emailName?: string;
  readonly audience?: string;
  /**
  Milliseconds from now to the end of the answer.
  */
  readonly endsIn?: number;
}

function assertionOf(answer: Answer): string {
  const { requestId, nameId, nameIdFormat = PERSISTENT, email, audience = ISSUER } = answer;
  const { endsIn = MINUTE_MS, emailName = "email" } = answer;
  const format = nameIdFormat === null ? "" : ` Format="${nameIdFormat}"`;
  const start = new Date(Date.now() + Math.min(endsIn, 0) - MINUTE_MS).toISOString();
  const end = new Date(Date.now() + endsIn).toISOString();
  const attributes =
    email === undefined
      ? ""
      : `<saml:AttributeStatement><saml:Attribute Name="${emailName}"><saml:AttributeValue>${email}</saml:AttributeValue></saml:Attribute></saml:AttributeStatement>`;
  return [
    `<saml:Assertion xmlns:saml="${ASSERTION}" ID="_${randomUUID()}" Version="2.0" IssueInstant="${start}">`,
    `<saml:Issuer>https://sso.example.test</saml:Issuer>`,
    `<saml:Subject><saml:NameID${format}>${nameId}</saml:NameID>`,
    `<saml:SubjectConfirmation Method="urn:oasis:names:tc:SAML:2.0:cm:bearer">`,
    `<saml:SubjectConfirmationData InResponseTo="${requestId}" NotOnOrAfter="${end}" Recipient="https://matrix.example.test/auth/saml/callback"/>`,
    `</saml:SubjectConfirmation></saml:Subject>`,
    `<saml:Conditions NotBefore="${start}" NotOnOrAfter="${end}"><saml:AudienceRestriction><saml:Audience>${audience}</saml:Audience></saml:AudienceRestriction></saml:Conditions>`,
    `<saml:AuthnStatement AuthnInstant="${start}"><saml:AuthnContext><saml:AuthnContextClassRef>urn:oasis:names:tc:SAML:2.0:ac:classes:unspecified</saml:AuthnContextClassRef></saml:AuthnContext></saml:AuthnStatement>`,
    `${attributes}</saml:Assertion>`,
  ].join("");
}

function responseAround(assertion: string, requestId: string): string {
  return [
    `<samlp:Response xmlns:samlp="${PROTOCOL}" ID="_${randomUUID()}" Version="2.0" IssueInstant="${new Date().toISOString()}" Destination="https://matrix.example.test/auth/saml/callback" InResponseTo="${requestId}">`,
    `<saml:Issuer xmlns:saml="${ASSERTION}">https://sso.example.test</saml:Issuer>`,
    `<samlp:Status><samlp:StatusCode Value="urn:oasis:names:tc:SAML:2.0:status:Success"/></samlp:Status>`,
    `${assertion}</samlp:Response>`,
  ].join("");
}

export interface Signing {
  readonly parts?: readonly ("Assertion" | "Response")[];
  readonly algorithm?: SignatureAlgorithm & ("sha1" | "sha256");
}

/**
The answer as text; the assertion is signed first, then everything around it.
*/
export function signedAnswer(
  { privateKey }: TestProvider,
  answer: Answer,
  { parts = ["Assertion", "Response"], algorithm = "sha256" }: Signing = {},
): string {
  let xml = responseAround(assertionOf(answer), answer.requestId);
  for (const part of parts) {
    const path = `//*[local-name(.)='${part}']`;
    const place = { reference: `${path}/*[local-name(.)='Issuer']`, action: "after" } as const;
    const options = { signatureAlgorithm: algorithm, digestAlgorithm: algorithm };
    xml = signXml(xml, path, place, { privateKey, ...options });
  }
  return xml;
}

export function encoded(xml: string): string {
  return Buffer.from(xml, "utf8").toString("base64");
}
