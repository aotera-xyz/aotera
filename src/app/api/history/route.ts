import { allowPublic, tooMany } from "@/lib/guard";
import { bad, fail, ok } from "@/lib/server/respond";
import { historyOf } from "@/lib/server/prices";
import { getStore } from "@/lib/server/store";
import { feedById } from "@/config/feeds";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

/* One Chainlink round per day for the last `days` days (2..60) of one underlying, plus realized volatility from them. */
export async function GET(request: Request) {
  if (!(await allowPublic(getStore(), request, "history", 20, 400))) return tooMany();
  const url = new URL(request.url);
  const id = url.searchParams.get("id") ?? "eth";
  const days = Number(url.searchParams.get("days") ?? 30);
  if (!feedById(id)) return bad("Unknown underlying.");
  if (!Number.isInteger(days) || days < 2 || days > 60) return bad("days must be 2 to 60.");
  try {
    return ok(await historyOf(`${id}:${days}`), 300);
  } catch (e) {
    const m = e instanceof Error ? e.message : "";
    if (/phase|reach back/.test(m)) return bad(m);
    return fail(e);
  }
}
