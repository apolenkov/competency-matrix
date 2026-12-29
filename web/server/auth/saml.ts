import { randomBytes } from "node:crypto";

import { SAML, type SamlConfig, ValidateInResponseTo } from "@node-saml/node-saml";
import { z } from "zod";

import { returnPath } from "../../contract/return-path.ts";
import type { PrismaClient } from "../../generated/client.ts";
import type { SamlSettings } from "../settings.ts";
import { signInPerson } from "./saml-person.ts";
import { REQUEST_LIFETIME_MS, samlRequests } from "./saml-requests.ts";

const CLOCK_SKEW_MS = 5000;
const REQUEST_ID_BYTES = 20;
const NAME_ID_FORMATS = "urn:oasis:names:tc:SAML:2.0:nameid-format";

/**
SHA-256 signatures and the two transforms of SAML.
*/
const ALGORITHMS: ReadonlySet<string | undefined> = new Set([
  "http://www.w3.org/2001/04/xmldsig-more#rsa-sha256",
  "http://www.w3.org/2007/05/xmldsig-more#sha256-rsa-MGF1",
  "http://www.w3.org/2001/04/xmlenc#sha256",
  "http://www.w3.org/2000/09/xmldsig#enveloped-signature",
  "http://www.w3.org/2001/10/xml-exc-c14n#",
]);
const ANSWERED = /\bInResponseTo\s*=\s*["']([^"']*)["']/gu;
const ALGORITHM = /Algorithm\s*=\s*["']([^"']*)["']/gu;

/**
Read from the signed part of the answer only.
*/
const profileSchema = z.object({
  nameID: z.string().refine((value) => value.trim() !== ""),
  // Other formats change: an address of the mail may later belong to another person.
  nameIDFormat: z.literal(`${NAME_ID_FORMATS}:persistent`),
  // Without a NameID the library takes an attribute of this name, and a person may be able to edit attributes.
  attributes: z
    .record(z.string(), z.unknown())
    .refine((values) => !Object.hasOwn(values, "nameID"))
    .optional(),
  inResponseTo: z.string().min(1),
  // The address is checked before the change of case: some foreign letters turn into Latin ones.
  email: z
    .string()
    .trim()
    .pipe(z.email())
    .transform((value) => value.toLowerCase())
    .optional()
    .catch(undefined),
});

export type SignInProblem = "unknown" | "failed";
export type SignInOutcome = { readonly key: string } | { readonly problem: SignInProblem };

export interface SamlRequest {
  /**
  The address of the provider that carries the request.
  */
  readonly address: string;
  readonly requestId: string;
}

export interface SamlAnswer {
  /**
  As the form of the provider brings it, in Base64.
  */
  readonly text: string;
  /**
  The request begun by the browser that brings the answer.
  */
  readonly requestId: string | undefined;
}

function samlConfig(client: PrismaClient, settings: SamlSettings, returnTo?: string): SamlConfig {
  return {
    ...settings,
    audience: settings.issuer,
    identifierFormat: `${NAME_ID_FORMATS}:persistent`,
    disableRequestedAuthnContext: true,
    signatureAlgorithm: "sha256",
    digestAlgorithm: "sha256",
    wantAssertionsSigned: true,
    wantAuthnResponseSigned: true,
    acceptedClockSkewMs: CLOCK_SKEW_MS,
    validateInResponseTo: ValidateInResponseTo.always,
    requestIdExpirationPeriodMs: REQUEST_LIFETIME_MS,
    cacheProvider: samlRequests(client, returnTo),
  };
}

function xmlOf(answer: string): string {
  return Buffer.from(answer, "base64").toString("utf8");
}

/**
Another tab of this browser has begun a request of its own since then: its page and its cookie are no business of
this answer. The name of the request is not proven here, so nobody may be let in by it.
*/
export function isOfAnotherRequest({ text, requestId }: SamlAnswer): boolean {
  const names = xmlOf(text).matchAll(ANSWERED);
  const hasBegun = requestId !== undefined && requestId !== "";
  return hasBegun && names.every(([, name]) => name !== requestId);
}

/**
The settings of node-saml choose only how we sign; by itself it also accepts SHA-1 from the provider.
*/
function refuseWeakAlgorithms(answer: string): void {
  const isStrong = xmlOf(answer)
    .matchAll(ALGORITHM)
    .every(([, name]) => ALGORITHMS.has(name));
  if (!isStrong) throw new Error("The answer uses an algorithm that is not allowed");
}

/**
Remembers a new request, so that only an answer to it is accepted.
*/
export async function startSignIn(
  client: PrismaClient,
  settings: SamlSettings,
  asked?: unknown,
): Promise<SamlRequest> {
  // An XML identifier cannot begin with a digit.
  const requestId = `_${randomBytes(REQUEST_ID_BYTES).toString("hex")}`;
  const provider = new SAML({
    ...samlConfig(client, settings, returnPath(asked)),
    generateUniqueId: () => requestId,
  });
  return { address: await provider.getAuthorizeUrlAsync("", {}), requestId };
}

async function openSession(
  client: PrismaClient,
  settings: SamlSettings,
  { text, requestId }: SamlAnswer,
): Promise<SignInOutcome> {
  // A browser that began no request gets nothing, and its XML is not even parsed.
  if (requestId === undefined || requestId === "") return { problem: "failed" };
  refuseWeakAlgorithms(text);
  const provider = new SAML(samlConfig(client, settings));
  const { profile } = await provider.validatePostResponseAsync({ SAMLResponse: text });
  const { nameID, email, inResponseTo } = profileSchema.parse(profile);
  if (inResponseTo !== requestId) return { problem: "failed" };
  const key = await signInPerson(client, { subject: nameID, email }, inResponseTo);
  return key === null ? { problem: "unknown" } : { key };
}

/**
Errors stay here: their text may quote the answer, so the caller learns only the kind of the problem.
*/
export async function signInWithSaml(
  client: PrismaClient,
  settings: SamlSettings,
  answer: SamlAnswer,
): Promise<SignInOutcome> {
  try {
    return await openSession(client, settings, answer);
  } catch {
    return { problem: "failed" };
  }
}
