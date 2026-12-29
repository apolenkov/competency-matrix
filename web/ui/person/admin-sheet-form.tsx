"use client";

import type { JSX } from "react";

import type { LeadSheet } from "../../contract/sheet.ts";
import type { Nav } from "../band.tsx";
import { LeadSheetHost } from "../data/sheet-forms.tsx";
import { useAdminSheetActions } from "./use-admin-sheet.ts";

export interface AdminSheetFormProperties {
  readonly sheet: LeadSheet;
  readonly nav: Nav;
  /**
  The administrator the page was opened for.
  */
  readonly viewerId: string;
}

/**
The administrator rates in place of the tech lead: the same sheet, the administrator's side,
no recall — an administrator's answer stands until they fix it themselves.
*/
export function AdminSheetForm({ sheet, nav, viewerId }: AdminSheetFormProperties): JSX.Element {
  const control = useAdminSheetActions(sheet.reviewId, viewerId);
  return <LeadSheetHost form={{ sheet, nav, viewerId }} {...control} />;
}
