import { NextRequest, NextResponse } from "next/server";
import { getUserId, unauthorized } from "@/src/lib/auth";
import { deleteAttempt, ensureStudy4Tables } from "@/src/lib/english-study4-db";

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const userId = await getUserId();
  if (!userId) return unauthorized();
  const { id } = await params;
  try {
    await ensureStudy4Tables();
    await deleteAttempt(userId, parseInt(id, 10));
    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error("[DELETE english/study4/attempts error]", e);
    return NextResponse.json({ error: "db error" }, { status: 500 });
  }
}
