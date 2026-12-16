import { NextRequest } from "next/server";
import { ensureStudy4Tables, getImportedIds } from "@/src/lib/english-study4-db";
import { parseAccountTestsPage } from "@/src/lib/study4-parse";
import { bridgeJson, bridgePreflight, getBridgeUserId } from "@/src/lib/study4-bridge";
import { logError } from "@/src/lib/logger";

export const OPTIONS = () => bridgePreflight();

export async function POST(req: NextRequest) {
  try {
    await ensureStudy4Tables();
    const userId = await getBridgeUserId(req);
    if (!userId) return bridgeJson({ error: "invalidToken" }, 401);
    const { html } = (await req.json().catch(() => ({}))) as { html?: unknown };
    if (typeof html !== "string") return bridgeJson({ error: "invalid" }, 400);
    const { entries, lastPage } = parseAccountTestsPage(html);
    const imported = await getImportedIds(userId, "study4");
    const pending = entries
      .filter((e) => !imported.has(String(e.resultId)))
      .map(({ url, takenAt, kind }) => ({ url, takenAt, kind }));
    return bridgeJson({ pending, existing: entries.length - pending.length, lastPage });
  } catch (e) {
    logError("POST english/study4/bridge/sync", e);
    return bridgeJson({ error: "serverError" }, 500);
  }
}
