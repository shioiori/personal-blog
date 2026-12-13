import { NextRequest, NextResponse } from "next/server";
import {
  ensureEnglishTables,
  renameGroup,
  deleteGroup,
  setGroupHidden,
  setGroupChildren,
  GroupChildrenError,
} from "@/src/lib/english-db";
import { getUserId, unauthorized } from "@/src/lib/auth";

// Partial update: any of name, hidden, childIds (composite groups only).
export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const userId = await getUserId();
  if (!userId) return unauthorized();
  await ensureEnglishTables();
  const { id } = await params;
  const groupId = parseInt(id, 10);
  const body = (await req.json()) as { name?: unknown; hidden?: unknown; childIds?: unknown };
  if (body.name !== undefined) {
    if (typeof body.name !== "string" || !body.name.trim()) {
      return NextResponse.json({ error: "name is required" }, { status: 400 });
    }
    await renameGroup(userId, groupId, body.name.trim());
  }
  if (typeof body.hidden === "boolean") await setGroupHidden(userId, groupId, body.hidden);
  if (Array.isArray(body.childIds)) {
    try {
      await setGroupChildren(userId, groupId, body.childIds.filter((c): c is number => Number.isInteger(c)));
    } catch (e) {
      if (e instanceof GroupChildrenError) return NextResponse.json({ error: e.message }, { status: 400 });
      throw e;
    }
  }
  return NextResponse.json({ ok: true });
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const userId = await getUserId();
  if (!userId) return unauthorized();
  await ensureEnglishTables();
  const { id } = await params;
  await deleteGroup(userId, parseInt(id, 10));
  return NextResponse.json({ ok: true });
}
