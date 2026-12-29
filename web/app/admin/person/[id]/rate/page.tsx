import "../../../../../ui/admin/admin.css";

import { redirect } from "next/navigation";
import type { JSX } from "react";

import { rateOffer } from "../../../../../server/admin/rate-offer.ts";
import { adminSheetForPerson } from "../../../../../server/person/admin-sheet.ts";
import { database } from "../../../../../server/store/database.ts";
import { AdminSheetForm } from "../../../../../ui/person/admin-sheet-form.tsx";
import { rateHref } from "../../../../../ui/rate-href.ts";
import { afterSend } from "../../../../after-send.ts";
import { type Address, openOrNotFound } from "../../../../load.ts";
import { navOf } from "../../../../nav.ts";
import { requireViewer } from "../../../../viewer.ts";

export default async function AdminRatePage({ params }: Address): Promise<JSX.Element> {
  const viewer = await requireViewer();
  const nav = navOf(viewer, "person");
  const { id: personId } = await params;
  const rateAs = await openOrNotFound(async () => rateOffer(await database(), viewer, personId));
  // The answers of the assigned reviewer count only on the sheet of the reviewer.
  if (rateAs === "reviewer") redirect(rateHref(personId, rateAs));
  const sheet = await openOrNotFound(async () =>
    adminSheetForPerson(await database(), viewer, personId),
  );
  return (
    <AdminSheetForm
      sheet={await afterSend(await database(), viewer, sheet)}
      nav={nav}
      viewerId={viewer.personId}
    />
  );
}
