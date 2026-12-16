import { NextRequest, NextResponse } from "next/server";
import { mergeGroups, GroupMergeError } from "@/src/lib/english-db";
import { ensureEssayTables } from "@/src/lib/english-essay-db";
import { getUserId, unauthorized } from "@/src/lib/auth";

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const userId = await getUserId();
  if (!userId) return unauthorized();
  await ensureEssayTables();
  const { id } = await params;
  const body = (await req.json()) as { sourceId?: unknown; name?: unknown };
  if (!Number.isInteger(body.sourceId)) return NextResponse.json({ error: "sourceId is required" }, { status: 400 });
  const name = typeof body.name === "string" ? body.name.trim() || undefined : undefined;
  try {
    await mergeGroups(userId, parseInt(id, 10), body.sourceId as number, name);
  } catch (e) {
    if (e instanceof GroupMergeError) return NextResponse.json({ error: e.message }, { status: 400 });
    throw e;
  }
  return NextResponse.json({ ok: true });
}
