/**
The name check of a form with the words of the screen that owns it: an empty name first,
a name that another value has already taken next; empty when the name is fine.
*/
export function nameProblemOf(check: {
  readonly name: string;
  readonly taken: readonly string[];
  readonly emptyName: string;
  readonly alreadyTaken: string;
}): string {
  const trimmed = check.name.trim();
  if (trimmed === "") return check.emptyName;
  return check.taken.includes(trimmed) ? check.alreadyTaken : "";
}
