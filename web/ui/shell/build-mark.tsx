import type { JSX } from "react";

/**
The build the page comes from, at the foot of every screen: one look tells which version is open.
*/
export function BuildMark(): JSX.Element {
  return <footer className="wrap build-mark">Сборка {process.env.BUILD_MARK}</footer>;
}
