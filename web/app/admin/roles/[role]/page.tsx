import "../../../../ui/roles/roles.css";

import { notFound } from "next/navigation";
import type { JSX } from "react";

import type { RoleView } from "../../../../contract/catalog.ts";
import type { DictionaryRow } from "../../../../contract/dictionaries.ts";
import { roleView } from "../../../../server/admin/catalog-views.ts";
import { dictionaries } from "../../../../server/admin/dictionary-views.ts";
import { Refusal } from "../../../../server/refusal.ts";
import { database } from "../../../../server/store/database.ts";
import { RoleScreen } from "../../../../ui/roles/role-screen.tsx";
import { navOf } from "../../../nav.ts";
import { requireViewer } from "../../../viewer.ts";

interface Address {
  readonly params: Promise<{ readonly role: string }>;
}

interface Opened {
  readonly view: RoleView;
  readonly scale: readonly DictionaryRow[];
}

async function openRole(
  viewer: Awaited<ReturnType<typeof requireViewer>>,
  roleId: string,
): Promise<Opened> {
  try {
    const store = await database();
    const view = await roleView(store, viewer, roleId);
    const books = await dictionaries(store, viewer);
    return { view, scale: books.scale };
  } catch (error) {
    if (error instanceof Refusal) notFound();
    throw error;
  }
}

export default async function AdminRolePage({ params }: Address): Promise<JSX.Element> {
  const viewer = await requireViewer();
  const nav = navOf(viewer, "role");
  const { role: roleId } = await params;
  const { view, scale } = await openRole(viewer, roleId);
  return <RoleScreen view={view} scale={scale} nav={nav} viewerId={viewer.personId} />;
}
