import "./globals.css";

import type { Metadata, Viewport } from "next";
import type { JSX, ReactNode } from "react";

import { BuildMark } from "../ui/shell/build-mark.tsx";

export const metadata: Metadata = {
  title: "Матрица компетенций",
  robots: { index: false, follow: false },
};

export const viewport: Viewport = { width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { readonly children: ReactNode }): JSX.Element {
  return (
    <html lang="ru">
      <body>
        {children}
        <BuildMark />
      </body>
    </html>
  );
}
