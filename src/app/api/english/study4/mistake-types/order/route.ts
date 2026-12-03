import { NextRequest, NextResponse } from "next/server";
import { getUserId, unauthorized } from "@/src/lib/auth";
import { ensureStudy4Tables, reorderMistakeTypes } from "@/src/lib/english-study4-db";
import { isStudy4Skill as isSkill } from "@/src/declaration/study4";
import { logError } from "@/src/lib/logger";

export async function PUT(req: NextRequest) {
  const userId = await getUserId();
  if (!userId) return unauthorized();
  const { skill, ids } = (await req.json()) as { skill?: unknown; ids?: unknown };
  if (!isSkill(skill) || !Array.isArray(ids) || !ids.every((i) => typeof i === "string")) {
    return NextResponse.json({ error: "invalid" }, { status: 400 });
  }
  try {
    await ensureStudy4Tables();
    await reorderMistakeTypes(userId, skill, ids);
    return NextResponse.json({ ok: true });
  } catch (e) {
    logError("PUT english/study4/mistake-types/order", e);
    return NextResponse.json({ error: "db error" }, { status: 500 });
  }
}
