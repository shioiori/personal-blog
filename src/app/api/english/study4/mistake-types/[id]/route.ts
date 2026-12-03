import { NextRequest, NextResponse } from "next/server";
import { getUserId, unauthorized } from "@/src/lib/auth";
import { deleteMistakeType, ensureStudy4Tables, renameMistakeType } from "@/src/lib/english-study4-db";
import { isStudy4Skill as isSkill } from "@/src/declaration/study4";
import { logError } from "@/src/lib/logger";

type Params = { params: Promise<{ id: string }> };

export async function PATCH(req: NextRequest, { params }: Params) {
  const userId = await getUserId();
  if (!userId) return unauthorized();
  const { id } = await params;
  const { skill, name } = (await req.json()) as { skill?: unknown; name?: string };
  if (!isSkill(skill) || !name?.trim()) return NextResponse.json({ error: "invalid" }, { status: 400 });
  try {
    await ensureStudy4Tables();
    const ok = await renameMistakeType(userId, skill, id, name.trim());
    return ok ? NextResponse.json({ ok: true }) : NextResponse.json({ error: "not found" }, { status: 404 });
  } catch (e) {
    logError("PATCH english/study4/mistake-types/[id]", e);
    return NextResponse.json({ error: "db error" }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest, { params }: Params) {
  const userId = await getUserId();
  if (!userId) return unauthorized();
  const { id } = await params;
  const skill = req.nextUrl.searchParams.get("skill");
  if (!isSkill(skill)) return NextResponse.json({ error: "invalid" }, { status: 400 });
  try {
    await ensureStudy4Tables();
    await deleteMistakeType(userId, skill, id);
    return NextResponse.json({ ok: true });
  } catch (e) {
    logError("DELETE english/study4/mistake-types/[id]", e);
    return NextResponse.json({ error: "db error" }, { status: 500 });
  }
}
