import { notFound } from "next/navigation";
import type { JSX } from "react";

import type { LeadSheet } from "../../../../contract/sheet.ts";
import type { SignedIn } from "../../../../server/auth/session.ts";
import { Refusal } from "../../../../server/refusal.ts";
import { leadSheet } from "../../../../server/review/sheets.ts";
import { database } from "../../../../server/store/database.ts";
import { LeadSheetForm } from "../../../../ui/data/sheet-forms.tsx";
import { afterSend } from "../../../after-send.ts";
import { navOf } from "../../../nav.ts";
import { requireViewer } from "../../../viewer.ts";

interface Address {
  readonly params: Promise<{ readonly review: string }>;
}

async function openSheet(viewer: SignedIn, reviewId: string): Promise<LeadSheet> {
  try {
    return await leadSheet(await database(), viewer, reviewId);
  } catch (error) {
    if (error instanceof Refusal) notFound();
    throw error;
  }
}

export default async function LeadRatingPage({ params }: Address): Promise<JSX.Element> {
  const viewer = await requireViewer();
  const { review: reviewId } = await params;
  const sheet = await openSheet(viewer, reviewId);
  return (
    <LeadSheetForm
      sheet={await afterSend(await database(), viewer, sheet)}
      nav={navOf(viewer, "group-review")}
      viewerId={viewer.personId}
    />
  );
}
