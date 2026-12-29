/**
The addresses and passwords of the invented people. They are training ones by design: anybody may read them
here and on the first page of the training mode, and only prepare.ts of that mode writes them to a database.
*/
import type { TrainingPerson } from "../../contract/sign-in.ts";
import type { PrismaClient } from "../../generated/client.ts";
import { hashPassword, isPasswordOf } from "../auth/password.ts";
import type { Settings } from "../settings.ts";
import { WORKING } from "../store/people.ts";
import { TRAINING_ADMIN, TRAINING_LEAD, TRAINING_PEOPLE } from "./training-people.ts";

const IDS = [TRAINING_ADMIN.id, TRAINING_LEAD.id, ...TRAINING_PEOPLE.map(({ id }) => id)];

export function trainingEmail(id: string): string {
  return `${id}@example.test`;
}

function trainingPassword(id: string): string {
  return `training-${id}`;
}

/**
A password that a trainee has named stays; the people of a database filled before passwords get theirs.
*/
export async function addTrainingPasswords(client: PrismaClient): Promise<void> {
  const people = await client.person.findMany({
    where: { id: { in: IDS }, passwordHash: null },
    select: { id: true },
  });
  await Promise.all(
    people.map(async ({ id }) =>
      client.person.updateMany({
        where: { id, email: trainingEmail(id), passwordHash: null },
        data: { passwordHash: await hashPassword(trainingPassword(id)) },
      }),
    ),
  );
}

/**
The check costs as much as a sign-in, so the last hash of each person is kept with its answer.
*/
const checked = new Map<string, { readonly hash: string; readonly check: Promise<boolean> }>();

function isTrainingPassword(id: string, hash: string): Promise<boolean> {
  const known = checked.get(id);
  if (known?.hash === hash) return known.check;
  const check = isPasswordOf(trainingPassword(id), hash);
  checked.set(id, { hash, check });
  return check;
}

/**
Empty when it would not work: the person has named another one, or has none.
*/
async function offeredPassword(id: string, hash: string | null): Promise<string> {
  return hash !== null && (await isTrainingPassword(id, hash)) ? trainingPassword(id) : "";
}

function markOf(isAdmin: boolean, teams: number): string {
  if (isAdmin) return "Администратор";
  return teams > 0 ? "Лид" : "Сотрудник";
}

/**
Whom the first page offers to sign in as. The work mode offers nobody and does not even ask the database.
*/
export async function trainingPeople(
  client: PrismaClient,
  mode: Settings["mode"],
): Promise<TrainingPerson[]> {
  if (mode !== "TRAINING") return [];
  const people = await client.person.findMany({
    where: { id: { in: IDS }, email: { not: null }, ...WORKING },
    select: {
      id: true,
      name: true,
      email: true,
      passwordHash: true,
      isAdmin: true,
      _count: { select: { leads: { where: { deletedAt: null } } } },
    },
  });
  const listed = people.toSorted((first, second) => IDS.indexOf(first.id) - IDS.indexOf(second.id));
  return Promise.all(
    listed.map(async ({ id, name, isAdmin, email, passwordHash, _count }) => ({
      caption: `${name} · ${markOf(isAdmin, _count.leads)}`,
      email: email ?? "",
      password: await offeredPassword(id, passwordHash),
    })),
  );
}
