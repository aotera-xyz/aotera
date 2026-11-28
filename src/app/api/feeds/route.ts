import { allowPublic, tooMany } from "@/lib/guard";
import { fail, ok } from "@/lib/server/respond";
import { latestAll } from "@/lib/server/prices";
import { getStore } from "@/lib/server/store";

export const dynamic = "force-dynamic";

/* Newest Chainlink round of every underlying the studio offers (price, round id, update time, on-chain description). */
export async function GET(request: Request) {
  if (!(await allowPublic(getStore(), request, "feeds", 60, 1200))) return tooMany();
  try {
    return ok({ feeds: await latestAll("all"), readAt: Date.now() }, 20);
  } catch (e) {
    return fail(e);
  }
}
