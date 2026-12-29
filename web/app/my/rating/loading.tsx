import type { JSX } from "react";

import { SheetSkeleton } from "../../../ui/shell/sheet-skeleton.tsx";

export default function RatingLoading(): JSX.Element {
  return <SheetSkeleton isOwn />;
}
