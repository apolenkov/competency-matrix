import type { RateAs } from "../contract/person.ts";

/**
The sheet behind the rating button, the same from the dashboard, from the card and by the old address.
*/
export function rateHref(personId: string, rateAs: RateAs): string {
  return rateAs === "reviewer" ? `/group/person/${personId}` : `/admin/person/${personId}/rate`;
}
