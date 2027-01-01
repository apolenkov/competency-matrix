import { expect, test } from "@playwright/test";

import { NEW_PASSWORD_PAGE } from "../contract/sign-in.ts";

test("pages block framing and the password page sends no referrer", async ({ request }) => {
  for (const [path, status] of [
    ["/sign-in", 200],
    ["/api/ready", 204],
    ["/api/live", 204],
    [NEW_PASSWORD_PAGE, 200],
  ] as const) {
    const response = await request.get(path, { maxRedirects: 0 });
    expect(response.status(), path).toBe(status);
    expect(response.headers()["x-powered-by"]).toBeUndefined();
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
