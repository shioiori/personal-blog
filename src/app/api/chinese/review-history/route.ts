import { NextRequest, NextResponse } from "next/server";
import {
  ensureReviewHistoryTable,
  getReviewHistory,
  saveReviewHistory,
  deleteReviewHistory,
} from "@/src/lib/chinese-db";
import { getUserId, unauthorized } from "@/src/lib/auth";
import { logError } from "@/src/lib/logger";

export async function GET() {
  const userId = await getUserId();
  if (!userId) return unauthorized();
  try {
    await ensureReviewHistoryTable();
    const history = await getReviewHistory(userId, 20);
    return NextResponse.json({ history });
  } catch (e) {
    logError("GET chinese/review-history", e);
    return NextResponse.json({ error: "server_error" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const userId = await getUserId();
  if (!userId) return unauthorized();
  try {
    await ensureReviewHistoryTable();
    const { text, learnedCount } = await req.json() as { text: string; learnedCount: number };
    if (!text) return NextResponse.json({ error: "missing_text" }, { status: 400 });
    const item = await saveReviewHistory(userId, text, learnedCount ?? 0);
    return NextResponse.json({ item });
  } catch (e) {
    logError("POST chinese/review-history", e);
    return NextResponse.json({ error: "server_error" }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  const userId = await getUserId();
  if (!userId) return unauthorized();
  try {
    const { id } = await req.json() as { id: number };
    await deleteReviewHistory(userId, id);
    return NextResponse.json({ ok: true });
  } catch (e) {
    logError("DELETE chinese/review-history", e);
    return NextResponse.json({ error: "server_error" }, { status: 500 });
  }
}
