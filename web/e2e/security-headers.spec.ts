import { expect, test } from "@playwright/test";

import { NEW_PASSWORD_PAGE } from "../contract/sign-in.ts";

test("pages and endpoints send anti-framing and MIME-sniffing security headers", async ({
  request,
}) => {
  for (const [route, expectedReferrer] of [
    ["/sign-in", "strict-origin-when-cross-origin"],
    ["/api/ready", "strict-origin-when-cross-origin"],
    [NEW_PASSWORD_PAGE, "no-referrer"],
  ] as const) {
    const response = await request.get(route, { maxRedirects: 0 });
    const headers = response.headers();
    expect(headers["x-powered-by"]).toBeUndefined();
    expect(headers["x-frame-options"]).toBe("DENY");
    expect(headers["content-security-policy"]).toContain("frame-ancestors 'none'");
    expect(headers["x-content-type-options"]).toBe("nosniff");
    expect(headers["referrer-policy"]).toBe(expectedReferrer);
    expect(headers["permissions-policy"]).toBe("camera=(), microphone=(), geolocation=()");
  }
});
