import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";

import { hashPassword, isPasswordOf } from "./password.ts";

const PASSWORD = `чай-и-книга-${randomUUID()}`;

test("a password fits its own hash only", async () => {
  const hash = await hashPassword(PASSWORD);
  assert.ok(await isPasswordOf(PASSWORD, hash));
  assert.ok(!(await isPasswordOf(`${PASSWORD}.`, hash)));
  assert.ok(!(await isPasswordOf("", hash)));
});

test("the hash names its cost, has its own salt and does not hold the password", async () => {
  const [first, second] = await Promise.all([hashPassword(PASSWORD), hashPassword(PASSWORD)]);
  assert.match(first, /^scrypt\$32768\$8\$3\$[-\w]{22}\$[-\w]{43}$/u);
  assert.notEqual(first, second);
  assert.ok(!first.includes(PASSWORD));
});

test("a letter typed as two signs is the same letter", async () => {
  const hash = await hashPassword("training-йод".normalize("NFC"));
  assert.ok(await isPasswordOf("training-йод".normalize("NFD"), hash));
});

test("nobody's password is checked with the same work and never fits", async () => {
  const hash = await hashPassword(PASSWORD);
  // The processor time of this process, not the clock: the load of the computer does not count.
  const workOf = async (stored: string | null): Promise<number> => {
    const before = process.cpuUsage();
    assert.equal(await isPasswordOf("training-wrong", stored), false);
    const { user, system } = process.cpuUsage(before);
    return user + system;
  };
  const known = await workOf(hash);
  const unknown = await workOf(null);
  assert.ok(unknown > known / 3 && unknown < known * 3, `${unknown} and ${known}`);
});
