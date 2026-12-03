import { NextRequest, NextResponse } from "next/server";
import { getUserId, unauthorized } from "@/src/lib/auth";
import { ensureStudy4Tables, updateMistakeTypes } from "@/src/lib/english-study4-db";
import { logError } from "@/src/lib/logger";

export async function PATCH(req: NextRequest) {
  const userId = await getUserId();
  if (!userId) return unauthorized();
  const { items } = (await req.json()) as { items?: { id?: unknown; mistakeType?: unknown }[] };
  const valid = (items ?? [])
    .filter((i) => Number.isInteger(i.id) && (i.mistakeType === null || typeof i.mistakeType === "string"))
    .map((i) => ({ id: i.id as number, mistakeType: (i.mistakeType as string | null) || null }));
  if (!valid.length) return NextResponse.json({ error: "invalid" }, { status: 400 });
  try {
    await ensureStudy4Tables();
    const updated = await updateMistakeTypes(userId, valid);
    return NextResponse.json({ updated });
  } catch (e) {
    logError("PATCH english/study4/answers", e);
    return NextResponse.json({ error: "db error" }, { status: 500 });
  }
}
