// Invented job titles and HR grades of the training people, laid over a freshly filled database.
import { required } from "../../../src/logic/required.ts";
import type { PrismaClient } from "../../generated/client.ts";
import { lockCatalog } from "../store/catalog-seed.ts";
import { inTransaction, type Store } from "../store/database.ts";
import { addTrainingPasswords } from "./accounts.ts";
import { fillTraining } from "./fill.ts";
import { TRAINING_ADMIN, TRAINING_LEAD } from "./training-people.ts";

/**
Invented HR grades; each expects the level by skills of the same name.
*/
const GRADES = ["Junior", "Middle", "Senior"];

const LIBRARIAN = "Библиотекарь";
const JUNIOR = "Младший библиотекарь";

/**
Invented job titles with the usual grade of each.
*/
const JOB_TITLES: Readonly<Record<string, string>> = {
  [JUNIOR]: "Junior",
  [LIBRARIAN]: "Middle",
  "Старший библиотекарь": "Senior",
  "Руководитель группы": "Senior",
  "Заведующий библиотекой": "Senior",
};

/**
The job title and the HR grade of each person. Against the level by skills the grades give all
three verdicts: higher than the skills, lower than them and the same.
*/
const PEOPLE: Readonly<Record<string, readonly [jobTitle: string, grade: string]>> = {
  "anna-berezova": ["Старший библиотекарь", "Senior"],
  "igor-lugov": [LIBRARIAN, "Middle"],
  "maria-snegova": [LIBRARIAN, "Middle"],
  "pavel-roshchin": ["Старший библиотекарь", "Senior"],
  "olga-klyucheva": [JUNIOR, "Junior"],
  "denis-polyansky": [JUNIOR, "Junior"],
  [TRAINING_LEAD.id]: ["Руководитель группы", "Senior"],
  [TRAINING_ADMIN.id]: ["Заведующий библиотекой", "Senior"],
};

/**
The levels already stand: the training fill has made the first filling of the catalogue.
*/
async function addGrades(store: Store): Promise<ReadonlyMap<string, string>> {
  const levels = await store.level.findMany({ select: { id: true, name: true } });
  const ids = new Map<string, string>();
  for (const [position, name] of GRADES.entries()) {
    const expectedLevelId = required(levels.find((level) => level.name === name)).id;
    const data = { name, position, expectedLevelId };
    const { id } = await store.grade.create({ data, select: { id: true } });
    ids.set(name, id);
  }
  return ids;
}

async function addJobTitles(
  store: Store,
  grades: ReadonlyMap<string, string>,
): Promise<ReadonlyMap<string, string>> {
  const ids = new Map<string, string>();
  for (const [position, [name, grade]] of Object.entries(JOB_TITLES).entries()) {
    const data = { name, position, gradeId: required(grades.get(grade)) };
    const { id } = await store.jobTitle.create({ data, select: { id: true } });
    ids.set(name, id);
  }
  return ids;
}

async function addHr(store: Store): Promise<void> {
  await lockCatalog(store);
  const grades = await addGrades(store);
  await addProducts(store);
  const jobTitles = await addJobTitles(store, grades);
  for (const [id, [jobTitle, grade]] of Object.entries(PEOPLE)) {
    const data = {
      jobTitleId: required(jobTitles.get(jobTitle)),
      gradeId: required(grades.get(grade)),
    };
    await store.person.update({ where: { id }, data });
  }
}

/**
The training database as the application starts it. A database filled earlier stays as it is,
so what the administrator has removed does not come back.
*/
export async function fillDemo(client: PrismaClient): Promise<void> {
  const isNew = (await client.installation.count()) === 0;
  await fillTraining(client);
  if (isNew) await inTransaction(client, addHr);
  await addTrainingPasswords(client);
}

async function addProducts(store: Store): Promise<void> {
  const groups = [
    { name: "Клуб чтения", people: ["anna-berezova", "igor-lugov", "denis-polyansky"] },
    { name: "Старая книга", people: ["igor-lugov", "maria-snegova", "olga-klyucheva"] },
    { name: "Книжный обмен", people: ["pavel-roshchin", TRAINING_LEAD.id, TRAINING_ADMIN.id] },
  ];
  // The products of the questionnaire already stand in the dictionary.
  const first = await store.product.count();
  for (const [index, { name, people }] of groups.entries()) {
    const data = { name, position: first + index };
    const { id } = await store.product.create({ data });
    await store.personProduct.createMany({
      data: people.map((personId) => ({ personId, productId: id })),
    });
  }
}
