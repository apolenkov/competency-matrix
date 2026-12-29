import type { PrismaClient } from "../../generated/client.ts";
import { setPassword } from "./password-link.ts";

/**
Uses a link in a browser where nobody is signed in.
*/
export async function didSetPassword(
  client: PrismaClient,
  token: string,
  password: string,
): Promise<boolean> {
  return (await setPassword(client, { token, password, browserKeys: [] })) !== null;
}
