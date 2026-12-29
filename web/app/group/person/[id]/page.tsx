import { notFound, redirect } from "next/navigation";
import type { JSX } from "react";

import { leadPerson } from "../../../../server/person/lead-view.ts";
import { Refusal } from "../../../../server/refusal.ts";
import { database } from "../../../../server/store/database.ts";
import { requireViewer } from "../../../viewer.ts";

interface Address {
  readonly params: Promise<{ readonly id: string }>;
}

async function openPerson(
  viewer: Awaited<ReturnType<typeof requireViewer>>,
  personId: string,
): Promise<Awaited<ReturnType<typeof leadPerson>>> {
  try {
    return await leadPerson(await database(), viewer, personId);
  } catch (error) {
    if (error instanceof Refusal) notFound();
    throw error;
  }
}

/**
The old address of the person's card: a press on a person opens the sheet at once, so the card
only leads there now. The rights are read as before, and the name of the person stands in the
stuck head of the sheet; the way back is the "My team" point of the menu.
*/
export default async function GroupPersonPage({ params }: Address): Promise<JSX.Element> {
  const viewer = await requireViewer();
  const { id: personId } = await params;
  const person = await openPerson(viewer, personId);
  redirect(`/group/${person.reviewId}/rating`);
}
