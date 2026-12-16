import { NextRequest } from "next/server";
import { ensureStudy4Tables, getImportedIds, saveAttempt } from "@/src/lib/english-study4-db";
import { buildAttempt, parseAttemptMeta, parseResultUrl, type Study4AttemptMeta } from "@/src/lib/study4-parse";
import { bridgeJson, bridgePreflight, getBridgeUserId } from "@/src/lib/study4-bridge";
import { logError } from "@/src/lib/logger";

export const OPTIONS = () => bridgePreflight();

interface ImportBody {
  url?: unknown;
  details?: unknown;
  summary?: unknown;
  test?: unknown;
  meta?: Partial<Study4AttemptMeta>;
}

const isMeta = (m: ImportBody["meta"]): m is Study4AttemptMeta =>
  !!m && (m.takenAt === null || /^\d{4}-\d{2}-\d{2}$/.test(m.takenAt ?? "")) && (m.kind === null || typeof m.kind === "string");

export async function POST(req: NextRequest) {
  try {
    await ensureStudy4Tables();
    const userId = await getBridgeUserId(req);
    if (!userId) return bridgeJson({ error: "invalidToken" }, 401);
    const body = (await req.json().catch(() => ({}))) as ImportBody;
    const ref = typeof body.url === "string" ? parseResultUrl(body.url) : null;
    if (!ref || typeof body.details !== "string" || typeof body.summary !== "string") return bridgeJson({ error: "invalid" }, 400);
    if ((await getImportedIds(userId, "study4")).has(String(ref.resultId))) return bridgeJson({ error: "exists" }, 409);
    const meta = isMeta(body.meta)
      ? body.meta
      : typeof body.test === "string"
        ? parseAttemptMeta(body.test, ref.resultId)
        : { takenAt: null, kind: null };
    const attempt = buildAttempt(ref, { details: body.details, summary: body.summary }, meta);
    if (attempt.questions.length === 0) return bridgeJson({ error: "parseFailed" }, 422);
    const id = await saveAttempt(userId, attempt);
    return bridgeJson({ id, title: attempt.title, questions: attempt.questions.length, wrong: attempt.questions.filter((q) => !q.isCorrect).length });
  } catch (e) {
    logError("POST english/study4/bridge/import", e);
    return bridgeJson({ error: "serverError" }, 500);
  }
}
