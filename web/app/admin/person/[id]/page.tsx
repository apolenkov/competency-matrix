import "../../../../ui/admin/admin.css";

import type { JSX } from "react";

import { rateOffer } from "../../../../server/admin/rate-offer.ts";
import { personCard } from "../../../../server/person/card-view.ts";
import { database } from "../../../../server/store/database.ts";
import { isActivePerson } from "../../../../server/store/people.ts";
import { CardScreen } from "../../../../ui/person/card-screen.tsx";
import { type Address, openOrNotFound } from "../../../load.ts";
import { navOf } from "../../../nav.ts";
import { requireViewer } from "../../../viewer.ts";

export default async function AdminPersonPage({ params }: Address): Promise<JSX.Element> {
  const viewer = await requireViewer();
  const nav = navOf(viewer, "person");
  const { id: personId } = await params;
  const card = await openOrNotFound(async () => personCard(await database(), viewer, personId));
  const rateAs = await rateOffer(await database(), viewer, personId);
  return (
    <CardScreen
      // A link made for one person must never stand on the card of the next one.
      key={personId}
      card={card}
      nav={nav}
      viewerId={viewer.personId}
      rateAs={rateAs}
      isWorking={await isActivePerson(await database(), personId)}
    />
  );
}
