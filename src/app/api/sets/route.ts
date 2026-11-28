import { allowPublic, tooMany } from "@/lib/guard";
import { fail, ok } from "@/lib/server/respond";
import { publishedSets } from "@/lib/server/sets";
import { getStore } from "@/lib/server/store";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

/* Scenario sets published on AoteraScenarioLedger (events), with status, checks and disputes. */
export async function GET(request: Request) {
  if (!(await allowPublic(getStore(), request, "sets", 30, 600))) return tooMany();
  try {
    return ok(await publishedSets("all"), 15);
  } catch (e) {
    return fail(e);
  }
}
