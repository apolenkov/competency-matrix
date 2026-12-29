import { z } from "zod";

import type { JournalEntry } from "../../contract/admin.ts";
import type { PeopleList } from "../../contract/people.ts";
import { journalEntries } from "../admin/journal.ts";
import { trashList } from "../admin/trash-list.ts";
import { createPerson, peopleList } from "../people-list/people-list.ts";
import { restoreTrash } from "../trash/restore.ts";
import { id, signedIn, text } from "./procedure.ts";

export const peopleProcedures = {
  people: signedIn.query(({ ctx: { client, viewer } }): Promise<PeopleList> =>
    peopleList(client, viewer),
  ),
  createPerson: signedIn
    .input(z.object({ name: text, teamId: id.optional() }))
    .mutation(({ ctx: { client, viewer }, input }) => createPerson(client, viewer, input)),
  journal: signedIn
    .input(z.object({ personId: id.optional(), action: text.optional() }))
    .query(({ ctx: { client, viewer }, input }): Promise<JournalEntry[]> =>
      journalEntries(client, viewer, input),
    ),
  trash: signedIn.query(({ ctx: { client, viewer } }) => trashList(client, viewer)),
  restore: signedIn
    .input(z.object({ trashId: id }))
    .mutation(({ ctx: { client, viewer }, input: { trashId } }) =>
      restoreTrash(client, viewer, trashId),
    ),
};
