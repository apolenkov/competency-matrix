/**
Next.js calls it once at the start: with a wrong database, or with nobody to let people in, no request is
answered. A container may start again by itself, without the preparation of the database.
*/
export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const [{ database }, { canAdminEnter }, { readSettings }, { markConnectionAddress }] =
    await Promise.all([
      import("./server/store/database.ts"),
      import("./server/admin/way-in.ts"),
      import("./server/settings.ts"),
      import("./server/auth/client-address.ts"),
    ]);
  const { mode, saml, trustedProxies } = readSettings();
  if (trustedProxies === 0) markConnectionAddress();
  const client = await database();
  if (mode === "WORK" && !(await canAdminEnter(client, saml !== undefined))) {
    throw new Error(
      "No administrator can sign in: set FIRST_ADMIN_EMAIL and run the database preparation step",
    );
  }
}
