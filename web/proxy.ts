import { type NextRequest, NextResponse } from "next/server";

import {
  isBehindSignIn,
  OPENED_HEADER,
  openedPath,
  SIGN_IN_PAGE,
  withReturn,
} from "./contract/return-path.ts";
import { SESSION_COOKIE } from "./contract/session-cookie.ts";

const VISITS: ReadonlySet<string> = new Set(["GET", "HEAD"]);

/**
A page does not know its own address, so it is told here: without a sign-in the person comes back to it. What the
browser has written into this header itself is always dropped.

Somebody without any session goes to the sign-in from here, before the page sends its skeleton. A cookie opens
nothing by itself: the page still asks the database whose it is.
*/
export function proxy(request: NextRequest): NextResponse {
  const headers = new Headers(request.headers);
  headers.delete(OPENED_HEADER);
  if (VISITS.has(request.method)) {
    const { pathname, search } = request.nextUrl;
    const opened = openedPath(pathname, search);
    if (isBehindSignIn(pathname) && !request.cookies.has(SESSION_COOKIE)) {
      return NextResponse.redirect(new URL(withReturn(SIGN_IN_PAGE, opened), request.nextUrl));
    }
    headers.set(OPENED_HEADER, opened);
  }
  return NextResponse.next({ request: { headers } });
}

/**
Pages only: neither the calls, nor the sign-in itself, nor the files.
*/
export const config = { matcher: ["/((?!api/|auth/|_next/).*)"] };
