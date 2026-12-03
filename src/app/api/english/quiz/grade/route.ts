import { NextRequest, NextResponse } from "next/server";
import { ensureEnglishTables, gradeQuizAnswer } from "@/src/lib/english-db";
import { getUserId, unauthorized } from "@/src/lib/auth";
import { logError } from "@/src/lib/logger";

export async function POST(req: NextRequest) {
  const userId = await getUserId();
  if (!userId) return unauthorized();
  try {
    await ensureEnglishTables();
    const { wordId, correct } = (await req.json()) as { wordId: number; correct: boolean };
    if (!wordId || typeof correct !== "boolean") {
      return NextResponse.json({ error: "invalid" }, { status: 400 });
    }
    if (!(await gradeQuizAnswer(userId, wordId, correct))) {
      return NextResponse.json({ error: "not found" }, { status: 404 });
    }
    return NextResponse.json({ ok: true });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    logError("POST english/quiz/grade", e);
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
