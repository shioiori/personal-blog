import { NextRequest, NextResponse } from "next/server";
import { getUserId, unauthorized } from "@/src/lib/auth";
import { ensureStudy4Tables, saveMistakeTypes } from "@/src/lib/english-study4-db";
import { isStudy4Skill, type Study4Skill } from "@/src/declaration/study4";
import { logError } from "@/src/lib/logger";

type Item = { id?: string; name: string };

const isItems = (v: unknown): v is Item[] =>
  Array.isArray(v) &&
  v.every((i) => i && typeof i.name === "string" && i.name.trim() && (i.id === undefined || typeof i.id === "string"));

export async function PUT(req: NextRequest) {
  const userId = await getUserId();
  if (!userId) return unauthorized();
  const body = (await req.json()) as Record<string, unknown>;
  const lists: Partial<Record<Study4Skill, Item[]>> = {};
  for (const [skill, items] of Object.entries(body)) {
    if (!isStudy4Skill(skill) || !isItems(items)) return NextResponse.json({ error: "invalid" }, { status: 400 });
    lists[skill] = items.map((i) => ({ id: i.id, name: i.name.trim() }));
  }
  try {
    await ensureStudy4Tables();
    await saveMistakeTypes(userId, lists);
    return NextResponse.json({ ok: true });
  } catch (e) {
    logError("PUT english/study4/mistake-types", e);
    return NextResponse.json({ error: "db error" }, { status: 500 });
  }
}
