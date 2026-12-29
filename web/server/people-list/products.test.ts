import assert from "node:assert/strict";
import test from "node:test";

import { required } from "../../../src/logic/required.ts";
import { type Api, callerOf, idOf } from "../api/caller.fixtures.ts";
import {
  ADMIN,
  ADMIN_LEAD,
  LEAD,
  person,
  refusal,
  TALKING,
  training,
} from "../review/blind.fixtures.ts";
import { openTestDatabase } from "../store/testing.fixtures.ts";
import { fillDemo } from "../training/hr.ts";

const kind = "product";
const first = "Клуб чтения";
const second = "Старая книга";
const personId = TALKING;

async function products(api: Api): Promise<string[]> {
  const { rows } = await api.people();
  const card = await api.personView({ personId });
  const row = required(rows.find((item) => item.personId === personId));
  assert.deepEqual(row.products, card.products);
  return row.products.map((item) => item.name);
}

test("training people have products, a second start leaves them alone", async (t) => {
  const { client, close } = await openTestDatabase();
  t.after(close);
  await fillDemo(client);
  const api = callerOf(client, ADMIN);
  assert.deepEqual(await products(api), [first, second]);
  await api.deleteEntry({ kind, id: await idOf(api, kind, first) });
  await fillDemo(client);
  assert.deepEqual(await products(api), [second]);
});

test("card and dictionary share products, deletion keeps links for 30 days and records changes", async (t) => {
  const client = await training(t);
  const api = callerOf(client, ADMIN);
  for (const name of [first, second]) await api.saveEntry({ kind, name });
  const id = await idOf(api, kind, first);
  const other = await idOf(api, kind, second);
  const { name, team, jobTitleId, gradeId, manualRole } = await api.personView({ personId });
  const edit = { personId, name, teamId: team?.id ?? null, jobTitleId, gradeId, manualRole };
  await api.savePerson({ ...edit, productChanges: { added: [id, other, id], removed: [] } });
  assert.deepEqual(await products(api), [first, second]);
  await api.saveEntry({ kind, id, name: "Восход" });
  await api.deleteEntry({ kind, id });
  assert.deepEqual(await products(api), [second]);
  assert.equal(
    await refusal(api.savePerson({ ...edit, productChanges: { added: [id], removed: [] } })),
    "Такого продукта нет",
  );
  await api.savePerson({ ...edit, productChanges: { added: [], removed: [other] } });
  assert.deepEqual(await products(api), []);
  const trash = await api.trash();
  await api.restore({ trashId: required(trash.find((item) => item.name === "Восход")).id });
  assert.deepEqual(await products(api), ["Восход"]);
  const events = await client.auditEvent.findMany({ where: { actorId: ADMIN.personId } });
  const noted = events
    .filter((event) => event.subject?.includes("Восход") === true)
    .map((event) => event.action);
  assert.deepEqual(new Set(noted), new Set(["CHANGE_DICTIONARY", "DELETE_ENTRY", "RESTORE_ENTRY"]));
  assert.ok(
    events.some((event) => event.action === "CHANGE_PERSON" && event.subject?.includes("продукты")),
  );
  await api.deleteEntry({ kind, id });
  const gone = await client.trash.findFirstOrThrow({ where: { refId: id } });
  await client.trash.update({
    where: { id: gone.id },
    data: { deletedAt: new Date(Date.now() - 31 * 86_400_000) },
  });
  assert.equal(await refusal(api.restore({ trashId: gone.id })), "Этого уже нет в удалённых");
});

test("neither a lead nor an employee can edit products", async (t) => {
  const client = await training(t);
  for (const viewer of [LEAD, person(TALKING)]) {
    const api = callerOf(client, viewer);
    assert.equal(
      await refusal(api.saveEntry({ kind, name: first })),
      "Это доступно только администратору",
    );
    assert.equal(
      await refusal(api.deleteEntry({ kind, id: "unknown" })),
      "Это доступно только администратору",
    );
  }
});

import { productEdit } from "../../contract/product-edit.ts";

async function openCard(api: Api) {
  const card = await api.personView({ personId });
  const { name, team, jobTitleId, gradeId, manualRole } = card;
  return async (ids: string[]) =>
    api.savePerson({
      personId,
      name,
      teamId: team?.id ?? null,
      jobTitleId,
      gradeId,
      manualRole,
      ...productEdit(card, ids),
    });
}

test("two administrators changing products from stale cards retain both additions", async (t) => {
  const client = await training(t);
  const api = callerOf(client, ADMIN);
  const other = callerOf(client, ADMIN_LEAD);
  for (const name of [first, second]) await api.saveEntry({ kind, name });
  const save = await openCard(api);
  const saveOther = await openCard(other);
  const id = await idOf(api, kind, first);
  const next = await idOf(api, kind, second);
  await save([id]);
  await saveOther([next]);
  assert.deepEqual(await products(api), [first, second]);
  const remove = await openCard(api);
  const unchanged = await openCard(other);
  await remove([next]);
  await unchanged([id, next]);
  assert.deepEqual(await products(api), [second]);
});
