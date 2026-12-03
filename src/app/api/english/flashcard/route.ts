import { NextRequest, NextResponse } from "next/server";
import { ensureEnglishTables, getFlashcardsDueToday, upsertFlashcardGrade } from "@/src/lib/english-db";
import { getUserId, unauthorized } from "@/src/lib/auth";
import { logError } from "@/src/lib/logger";

export async function GET(req: NextRequest) {
  const userId = await getUserId();
  if (!userId) return unauthorized();
  try {
    await ensureEnglishTables();
    const limitParam = req.nextUrl.searchParams.get("limit");
    const limit = limitParam ? parseInt(limitParam, 10) : 0;
    const order = (req.nextUrl.searchParams.get("order") ?? "due") as "due" | "random";
    const cards = await getFlashcardsDueToday(userId, { limit, order });
    return NextResponse.json({ cards, total: cards.length });
  } catch (e) {
    logError("GET english/flashcard", e);
    return NextResponse.json({ error: "db error" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const userId = await getUserId();
  if (!userId) return unauthorized();
  try {
    await ensureEnglishTables();
    const { wordId, grade } = (await req.json()) as { wordId: number; grade: 0 | 1 | 2 | 3 };
    if (!wordId || ![0, 1, 2, 3].includes(grade)) {
      return NextResponse.json({ error: "invalid" }, { status: 400 });
    }
    if (!(await upsertFlashcardGrade(userId, wordId, grade))) {
      return NextResponse.json({ error: "not found" }, { status: 404 });
    }

    return NextResponse.json({ ok: true });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    logError("POST english/flashcard", e);
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
