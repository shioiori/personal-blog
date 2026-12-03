import { NextRequest, NextResponse } from "next/server";
import { getUserId, unauthorized } from "@/src/lib/auth";
import { addMistakeType, ensureStudy4Tables } from "@/src/lib/english-study4-db";
import { isStudy4Skill as isSkill } from "@/src/declaration/study4";
import { logError } from "@/src/lib/logger";

export async function POST(req: NextRequest) {
  const userId = await getUserId();
  if (!userId) return unauthorized();
  const { skill, name } = (await req.json()) as { skill?: unknown; name?: string };
  if (!isSkill(skill) || !name?.trim()) return NextResponse.json({ error: "invalid" }, { status: 400 });
  try {
    await ensureStudy4Tables();
    const id = await addMistakeType(userId, skill, name.trim());
    return NextResponse.json({ id });
  } catch (e) {
    logError("POST english/study4/mistake-types", e);
    return NextResponse.json({ error: "db error" }, { status: 500 });
  }
}
