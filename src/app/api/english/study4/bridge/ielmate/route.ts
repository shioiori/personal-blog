import { NextRequest } from "next/server";
import { ensureStudy4Tables, getImportedIds, saveAttempt } from "@/src/lib/english-study4-db";
import { buildIelmateAttempt, type IelmateAnyReview } from "@/src/lib/ielmate-parse";
import { bridgeJson, bridgePreflight, getBridgeUserId, IELMATE_ORIGIN } from "@/src/lib/study4-bridge";
import { logError } from "@/src/lib/logger";

const json = (body: unknown, status = 200) => bridgeJson(body, status, IELMATE_ORIGIN);

export const OPTIONS = () => bridgePreflight(IELMATE_ORIGIN);

export async function POST(req: NextRequest) {
  try {
    await ensureStudy4Tables();
    const userId = await getBridgeUserId(req);
    if (!userId) return json({ error: "invalidToken" }, 401);
    const { review } = (await req.json().catch(() => ({}))) as { review?: IelmateAnyReview };
    if (!review || typeof review.attemptId !== "string") return json({ error: "invalid" }, 400);
    if ((await getImportedIds(userId, "ielmate")).has(review.attemptId)) return json({ error: "exists" }, 409);
    const attempt = buildIelmateAttempt(review);
    if (attempt.questions.length === 0) return json({ error: "parseFailed" }, 422);
    const id = await saveAttempt(userId, attempt);
    return json({ id, title: attempt.title, questions: attempt.questions.length, wrong: attempt.questions.filter((q) => !q.isCorrect).length });
  } catch (e) {
    logError("POST english/study4/bridge/ielmate", e);
    return json({ error: "serverError" }, 500);
  }
}
