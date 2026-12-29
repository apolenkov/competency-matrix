import { createHash, randomBytes } from "node:crypto";

const TOKEN_BYTES = 32;

export function newToken(): string {
  return randomBytes(TOKEN_BYTES).toString("base64url");
}

/**
The database keeps a hash: a copy of it opens neither a session nor a one-time link.
*/
export function hashOf(text: string): string {
  return createHash("sha256").update(text).digest("hex");
}
