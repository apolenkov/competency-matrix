/**
The card of a person. myCard and leadPerson are not for the administrator only: their rights come with them.
*/
import { z } from "zod";

import type { JournalEntry } from "../../contract/admin.ts";
import type { LeadPersonView, MyCard, PersonView } from "../../contract/person.ts";
import { RATING_MODES } from "../../contract/rating-mode.ts";
import type { LeadSheet } from "../../contract/sheet.ts";
import { createSignInLink } from "../admin/sign-in-link.ts";
import { adminSaveRatings, adminSendRatings, adminSheetForPerson } from "../person/admin-sheet.ts";
import { personView, savePerson } from "../person/card-view.ts";
import { leadPerson } from "../person/lead-view.ts";
import { myCard, myJournal } from "../person/my-card.ts";
import { deletePerson } from "../trash/delete-person.ts";
import { id, rating, review, signedIn, text } from "./procedure.ts";

const person = z.object({ personId: id });
const ratingList = z.array(rating).min(1);
const skillIds = z.array(id).min(1);
const productChanges = z.object({ added: z.array(id), removed: z.array(id) }).optional();

export const personProcedures = {
  myCard: signedIn.query(({ ctx: { client, viewer } }): Promise<MyCard> => myCard(client, viewer)),
  myJournal: signedIn.query(({ ctx: { client, viewer } }): Promise<JournalEntry[]> =>
    myJournal(client, viewer),
  ),
  leadPerson: signedIn
    .input(person)
    .query(({ ctx: { client, viewer }, input: { personId } }): Promise<LeadPersonView> =>
      leadPerson(client, viewer, personId),
    ),
  personView: signedIn
    .input(person)
    .query(({ ctx: { client, viewer }, input: { personId } }): Promise<PersonView> =>
      personView(client, viewer, personId),
    ),
  savePerson: signedIn
    .input(
      person.extend({
        name: text,
        email: text.optional(),
        jobTitleId: id.nullable(),
        productChanges,
        gradeId: id.nullable(),
        teamId: id.nullable(),
        manualRole: text.nullable(),
        isFemale: z.boolean().optional(),
        ratingMode: z.enum(RATING_MODES).optional(),
        ratingModeWas: z.enum(RATING_MODES).optional(),
        reviewerWas: id.nullable().optional(),
        pickedReviewer: id.optional(),
        saveId: z.uuid().optional(),
      }),
    )
    .mutation(({ ctx: { client, viewer }, input }): Promise<string | null> =>
      savePerson(client, viewer, input),
    ),
  deletePerson: signedIn
    .input(person)
    .mutation(({ ctx: { client, viewer }, input: { personId } }): Promise<void> =>
      deletePerson(client, viewer, personId),
    ),
  createSignInLink: signedIn
    .input(person)
    .mutation(({ ctx: { client, viewer }, input: { personId } }): Promise<string> =>
      createSignInLink(client, viewer, personId),
    ),
  adminSheetOf: signedIn
    .input(person)
    .query(({ ctx: { client, viewer }, input: { personId } }): Promise<LeadSheet> =>
      adminSheetForPerson(client, viewer, personId),
    ),
  adminSave: signedIn
    .input(review.extend({ ratings: ratingList }))
    .mutation(({ ctx: { client, viewer }, input: { reviewId, ratings } }) =>
      adminSaveRatings(client, { viewer, reviewId }, ratings),
    ),
  adminSend: signedIn
    .input(review.extend({ skillIds }))
    .mutation(({ ctx: { client, viewer }, input }) =>
      adminSendRatings(client, { viewer, reviewId: input.reviewId }, input.skillIds),
    ),
};
