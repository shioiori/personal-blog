import { NextRequest, NextResponse } from "next/server";
import { getUserId, unauthorized } from "@/src/lib/auth";
import { ensureStudy4Tables, updateAnswer } from "@/src/lib/english-study4-db";
import type { Study4MistakeType } from "@/src/declaration/study4";
import { logError } from "@/src/lib/logger";

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const userId = await getUserId();
  if (!userId) return unauthorized();
  const { id } = await params;
  const body = (await req.json()) as { mistakeType?: string | null; note?: string };
  try {
    await ensureStudy4Tables();
    const ok = await updateAnswer(userId, parseInt(id, 10), {
      mistakeType: body.mistakeType as Study4MistakeType | null | undefined,
      note: typeof body.note === "string" ? body.note : undefined,
    });
    return ok ? NextResponse.json({ ok: true }) : NextResponse.json({ error: "not found or invalid" }, { status: 404 });
  } catch (e) {
    logError("PATCH english/study4/answers/[id]", e);
    return NextResponse.json({ error: "db error" }, { status: 500 });
  }
}
