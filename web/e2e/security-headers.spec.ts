import { expect, test } from "@playwright/test";

import { NEW_PASSWORD_PAGE } from "../contract/sign-in.ts";

test("pages block framing and the password page sends no referrer", async ({ request }) => {
  for (const path of ["/sign-in", NEW_PASSWORD_PAGE]) {
    const response = await request.get(path, { maxRedirects: 0 });
    expect(response.status(), path).toBe(200);
    expect(response.headers()).toMatchObject({
      "x-frame-options": "DENY",
      "content-security-policy": "frame-ancestors 'none'",
      "x-content-type-options": "nosniff",
      "permissions-policy": "camera=(), microphone=(), geolocation=()",
      "referrer-policy":
        path === NEW_PASSWORD_PAGE ? "no-referrer" : "strict-origin-when-cross-origin",
    });
  }
});
