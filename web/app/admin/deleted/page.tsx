import { redirect } from "next/navigation";

/**
Old bookmarks open the same section of the dictionaries.
*/
export default function AdminDeletedPage(): never {
  redirect("/admin/dictionaries?show=deleted#deleted");
}
