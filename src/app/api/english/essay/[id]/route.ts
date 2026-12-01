import { NextRequest, NextResponse } from "next/server";
import { getUserId, unauthorized } from "@/src/lib/auth";
import { ensureEssayTables, getEssay, updateEssay, deleteEssay, setEssayGroups } from "@/src/lib/english-essay-db";
import { normalizeEssayCategories } from "@/src/lib/essay-categories";

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const userId = await getUserId();
  if (!userId) return unauthorized();
  await ensureEssayTables();
  const { id } = await params;
  const essay = await getEssay(userId, parseInt(id, 10));
  if (!essay) return NextResponse.json({ error: "not found" }, { status: 404 });
  return NextResponse.json(essay);
}

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const userId = await getUserId();
  if (!userId) return unauthorized();
  await ensureEssayTables();
  const { id } = await params;

  let body: { title?: unknown; categories?: unknown; done?: unknown; groupIds?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "invalid body" }, { status: 400 });
  }
  const title = typeof body.title === "string" ? body.title : undefined;
  // Unknown ids are dropped; an empty array clears the categories.
  const categories = Array.isArray(body.categories) ? normalizeEssayCategories(body.categories) : undefined;
  const done = typeof body.done === "boolean" ? body.done : undefined;

  const groupIds = Array.isArray(body.groupIds)
    ? [...new Set(body.groupIds.filter((g): g is number => Number.isInteger(g)))]
    : undefined;

  const essayId = parseInt(id, 10);
  const essay = await updateEssay(userId, essayId, { title, categories, done });
  if (!essay) return NextResponse.json({ error: "not found" }, { status: 404 });
  if (!groupIds) return NextResponse.json(essay);
  return NextResponse.json({ ...essay, groupIds: await setEssayGroups(userId, essayId, groupIds) });
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const userId = await getUserId();
  if (!userId) return unauthorized();
  await ensureEssayTables();
  const { id } = await params;
  await deleteEssay(userId, parseInt(id, 10));
  return NextResponse.json({ ok: true });
}
