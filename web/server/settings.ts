import { X509Certificate } from "node:crypto";

import { z } from "zod";

const LOCAL_ADDRESS = "http://localhost:3514";
const SAML_CALLBACK = "/auth/saml/callback";

/**
PEM, or the bare Base64 that a provider shows in its metadata. A typo stops the start, not the first sign-in.
*/
function isCertificate(value: string): boolean {
  try {
    return (
      new X509Certificate(value.includes("-----BEGIN") ? value : Buffer.from(value, "base64"))
        .publicKey.type === "public"
    );
  } catch {
    return false;
  }
}

const settingsSchema = z
  .object({
    /**
    No default: a server that forgot it must not open the training sign-in.
    */
    APP_MODE: z.enum(["training", "work"]),
    APP_URL: z.url().optional(),
    DATABASE_URL: z.string().min(1).optional(),
    CATALOG_DATA_DIR: z.string().min(1).optional(),
    TRAINING_DATA_DIR: z.string().min(1).default(".artifacts/training-db"),
    /**
    How many of our own proxies stand in front; none by default, and then no header is believed.
    */
    TRUSTED_PROXIES: z.coerce.number().int().min(0).default(0),
    FIRST_ADMIN_EMAIL: z.email().toLowerCase().optional(),
    SAML_ENTRY_POINT: z.url({ protocol: /^https?$/u }).optional(),
    SAML_ISSUER: z.string().min(1).optional(),
    SAML_IDP_CERT: z.string().refine(isCertificate, "Not a certificate").optional(),
  })
  .refine(({ APP_MODE, DATABASE_URL }) => APP_MODE === "training" || DATABASE_URL !== undefined, {
    error: "DATABASE_URL is required in the work mode",
  })
  // A guessed address would send the links of the passwords and the sign-in to a wrong place.
  .refine(({ APP_MODE, APP_URL }) => APP_MODE === "training" || APP_URL !== undefined, {
    error: "APP_URL is required in the work mode",
  });

type Values = z.infer<typeof settingsSchema>;

export interface SamlSettings {
  /**
  The address of the provider that takes our requests.
  */
  readonly entryPoint: string;
  /**
  Our name at the provider; its answers must be addressed to it.
  */
  readonly issuer: string;
  readonly idpCert: string;
  readonly callbackUrl: string;
}

export interface Settings {
  readonly mode: "TRAINING" | "WORK";
  readonly appUrl: URL;
  /**
  Absent only in training: the database then lives in a folder.
  */
  readonly databaseUrl: string | undefined;

  readonly trainingFolder: string;
  /**
  Who enters the first people into an empty working database.
  */
  readonly firstAdminEmail: string | undefined;
  /**
  How many proxies of our own add an address to X-Forwarded-For.
  */
  readonly trustedProxies: number;
  /**
  Absent where the sign-in through the company is not set up: people then sign in with a password alone.
  */
  readonly saml: SamlSettings | undefined;
}

/**
The cookie of a sign-in is Secure: browsers keep it on https and on this computer only.
*/
function assertSafeAddress(address: string): void {
  const { protocol, hostname } = new URL(address);
  if (protocol === "https:" || (protocol === "http:" && hostname === "localhost")) return;
  throw new Error(
    "APP_URL must begin with https, except for localhost, in the work mode and with SAML",
  );
}

function samlOf(values: Values, address: string): SamlSettings | undefined {
  const { SAML_ENTRY_POINT: entryPoint, SAML_ISSUER: issuer, SAML_IDP_CERT: idpCert } = values;
  if (entryPoint !== undefined && issuer !== undefined && idpCert !== undefined) {
    return {
      entryPoint,
      issuer,
      idpCert,
      callbackUrl: new URL(SAML_CALLBACK, address).href,
    };
  }
  const isUntouched = [entryPoint, issuer, idpCert].every((value) => value === undefined);
  if (isUntouched) return undefined;
  throw new Error("SAML_ENTRY_POINT, SAML_ISSUER and SAML_IDP_CERT go together");
}

export function readSettings(environment: NodeJS.ProcessEnv = process.env): Settings {
  // Treat empty environment settings as absent.
  const filled = Object.entries(environment).filter(([, value]) => value !== "");
  const values = settingsSchema.parse(Object.fromEntries(filled));
  const address = values.APP_URL ?? LOCAL_ADDRESS;
  const saml = samlOf(values, address);
  if (saml !== undefined || values.APP_MODE === "work") assertSafeAddress(address);
  return {
    mode: values.APP_MODE === "training" ? "TRAINING" : "WORK",
    appUrl: new URL(address),
    databaseUrl: values.DATABASE_URL,

    trainingFolder: values.TRAINING_DATA_DIR,
    firstAdminEmail: values.FIRST_ADMIN_EMAIL,
    trustedProxies: values.TRUSTED_PROXIES,
    saml,
  };
}
