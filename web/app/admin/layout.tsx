import "../../ui/admin/admin.css";

import type { JSX, ReactNode } from "react";

export default function AdminLayout({ children }: { readonly children: ReactNode }): JSX.Element {
  return <>{children}</>;
}
