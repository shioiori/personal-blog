import { NextRequest, NextResponse } from "next/server";
import { getUserId, unauthorized } from "@/src/lib/auth";
import { createManualAttempt, ensureStudy4Tables } from "@/src/lib/english-study4-db";
import { MANUAL_TEST_TOTAL, isHttpUrl, isManualWrongCount, isStudy4Skill } from "@/src/declaration/study4";
import { bandFromScore } from "@/src/components/english/study4/study4-band";
import { logError } from "@/src/lib/logger";

export async function POST(req: NextRequest) {
  const userId = await getUserId();
  if (!userId) return unauthorized();
  const body = (await req.json()) as Record<string, unknown>;
  const title = typeof body.title === "string" ? body.title.trim() : "";
  const url = typeof body.url === "string" ? body.url.trim() : "";
  const sourceLabel = typeof body.sourceLabel === "string" ? body.sourceLabel.trim() : "";
  const wrongCount = body.wrongCount;
  const takenAt = body.takenAt;
  if (
    !isStudy4Skill(body.skill) ||
    !title ||
    !isHttpUrl(url) ||
    !isManualWrongCount(wrongCount) ||
    typeof takenAt !== "string" ||
    !/^\d{4}-\d{2}-\d{2}$/.test(takenAt)
  ) {
    return NextResponse.json({ error: "invalid" }, { status: 400 });
  }
  try {
    await ensureStudy4Tables();
    const id = await createManualAttempt(userId, {
      skill: body.skill,
      title,
      url,
      sourceLabel,
      wrongCount,
      takenAt,
      band: bandFromScore(body.skill, MANUAL_TEST_TOTAL - wrongCount, MANUAL_TEST_TOTAL),
    });
    return NextResponse.json({ id });
  } catch (e) {
    logError("POST english/study4/attempts", e);
    return NextResponse.json({ error: "db error" }, { status: 500 });
  }
}
