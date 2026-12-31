import type { JSX } from "react";

import { ownSkills } from "../../../server/person/own-skills.ts";
import { ownSheetWithHistory } from "../../../server/review/sheet-journal.ts";
import { database } from "../../../server/store/database.ts";
import { Band } from "../../../ui/band.tsx";
import { OwnSkills } from "../../../ui/data/own-skills.tsx";
import { SelfSheetForm } from "../../../ui/data/sheet-forms.tsx";
import { RatingGuide } from "../../../ui/sheet/rating-guide.tsx";
import { navOf } from "../../nav.ts";
import { requireViewer } from "../../viewer.ts";

export default async function MyRatingPage(): Promise<JSX.Element> {
  const viewer = await requireViewer();
  const client = await database();
  const current = await ownSheetWithHistory(client, viewer);
  const skills = await ownSkills(client, viewer);
  const nav = navOf(viewer, "rating");
  const viewerId = viewer.personId;
  return current === null ? (
    <>
      <Band nav={nav} crumbs={[]} title="Моя оценка" sub="Сейчас вашу оценку не собирают." />
      {viewer.isAssessed && (
        <main id="main-content" className="wrap">
          <RatingGuide />
          <OwnSkills skills={skills} viewerId={viewerId} />
        </main>
      )}
    </>
  ) : (
    <SelfSheetForm
      key={current.sheet.reviewId}
      {...current}
      ownSkills={skills}
      nav={nav}
      viewerId={viewerId}
    />
  );
}
