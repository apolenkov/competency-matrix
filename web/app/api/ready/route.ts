import { database } from "../../../server/store/database.ts";

export const dynamic = "force-dynamic";

export async function GET(): Promise<Response> {
  try {
    const client = await database();
    await client.adminUndo.findFirst({ select: { reviewId: true } });
    return new Response(null, { status: 204 });
  } catch {
    return new Response(null, { status: 503 });
  }
}
