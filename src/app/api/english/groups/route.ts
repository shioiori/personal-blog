import { NextRequest, NextResponse } from "next/server";
import { ensureEnglishTables, listGroups, createGroup, setGroupChildren, GroupChildrenError } from "@/src/lib/english-db";
import { getUserId, unauthorized } from "@/src/lib/auth";

export async function GET() {
  const userId = await getUserId();
  if (!userId) return unauthorized();
  await ensureEnglishTables();
  const groups = await listGroups(userId);
  return NextResponse.json(groups);
}

export async function POST(req: NextRequest) {
  const userId = await getUserId();
  if (!userId) return unauthorized();
  await ensureEnglishTables();
  const { name, isComposite, childIds } = (await req.json()) as { name: string; isComposite?: boolean; childIds?: unknown };
  if (!name?.trim()) return NextResponse.json({ error: "name is required" }, { status: 400 });
  const created = await createGroup(userId, name.trim(), isComposite === true);
  if (created.isComposite && Array.isArray(childIds)) {
    try {
      created.childIds = await setGroupChildren(userId, created.id, childIds.filter((id): id is number => Number.isInteger(id)));
    } catch (e) {
      if (e instanceof GroupChildrenError) return NextResponse.json({ error: e.message }, { status: 400 });
      throw e;
    }
  }
  return NextResponse.json(created);
}
