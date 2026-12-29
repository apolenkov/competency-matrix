import { randomBytes, scrypt, type ScryptOptions, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";

const derive = promisify<string, Buffer, number, ScryptOptions, Buffer>(scrypt);

const NAME = "scrypt";
const SEPARATOR = "$";
const SALT_BYTES = 16;
const KEY_BYTES = 32;
/**
32 MB and three passes: the strength OWASP asks of scrypt, about a fifth of a second here.
*/
const COST = { N: 32_768, r: 8, p: 3 };
/**
Node refuses to take over 32 MB unless it is told.
*/
const MOST_MEMORY = 67_108_864;

interface Stored {
  readonly cost: typeof COST;
  readonly salt: Buffer;
  readonly key: Buffer;
}

/**
The same letter may come as one sign or as a letter with a mark: devices differ.
*/
function keyOf(password: string, { cost, salt }: Omit<Stored, "key">): Promise<Buffer> {
  return derive(password.normalize("NFKC"), salt, KEY_BYTES, { ...cost, maxmem: MOST_MEMORY });
}

/**
The cost stands inside, so an older hash is still read after the cost grows.
*/
function encode({ cost: { N, r, p }, salt, key }: Stored): string {
  return [NAME, N, r, p, salt.toString("base64url"), key.toString("base64url")].join(SEPARATOR);
}

function decode(text: string): Stored {
  const [name, N, r, p, salt, key] = text.split(SEPARATOR);
  if (name !== NAME || salt === undefined || key === undefined) {
    throw new Error("The stored password is not readable");
  }
  return {
    cost: { N: Number(N), r: Number(r), p: Number(p) },
    salt: Buffer.from(salt, "base64url"),
    key: Buffer.from(key, "base64url"),
  };
}

/**
A hash no password fits: the check of nobody costs the same as the check of a person.
*/
const NOBODY = encode({ cost: COST, salt: randomBytes(SALT_BYTES), key: randomBytes(KEY_BYTES) });

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(SALT_BYTES);
  return encode({ cost: COST, salt, key: await keyOf(password, { cost: COST, salt }) });
}

/**
Null stands for an unknown address or a person without a password; the work is done all the same.
*/
export async function isPasswordOf(password: string, hash: string | null): Promise<boolean> {
  const stored = decode(hash ?? NOBODY);
  const key = await keyOf(password, stored);
  return timingSafeEqual(key, stored.key) && hash !== null;
}
