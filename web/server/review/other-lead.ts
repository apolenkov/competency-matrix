import type { OtherLead } from "../../contract/teams.ts";
import { type OpenedReview, shownReviewer } from "../store/reviews.ts";

/**
The tech lead of the team when the check is with somebody else. Nothing to say while nobody checks the person,
and for the lead of a team: nobody checks themselves.
*/
export function otherLeadOf({ row }: OpenedReview): OtherLead | null {
  const { personId, person } = row;
  const { team } = person;
  const reviewer = shownReviewer(row);
  if (reviewer === null || team === null || team.lead === null) return null;
  const { lead, name: teamName } = team;
  return [personId, reviewer.personId].includes(lead.id) ? null : { teamName, leadName: lead.name };
}
