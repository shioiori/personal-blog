import { NextRequest, NextResponse } from "next/server";
import { getUserId, unauthorized } from "@/src/lib/auth";
import { deleteAttempt, ensureStudy4Tables, reorderManualAnswers, updateManualAttempt } from "@/src/lib/english-study4-db";
import { isHttpUrl, isManualWrongCount } from "@/src/declaration/study4";
import { logError } from "@/src/lib/logger";

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const userId = await getUserId();
  if (!userId) return unauthorized();
  const { id } = await params;
  const body = (await req.json()) as { title?: unknown; url?: unknown; sourceLabel?: unknown; wrongCount?: unknown; skill?: unknown; order?: unknown };
  if (body.order !== undefined) {
    const order = body.order;
    if (!Array.isArray(order) || order.length === 0 || !order.every((v) => Number.isInteger(v) && v > 0)) {
      return NextResponse.json({ error: "invalid" }, { status: 400 });
    }
    try {
      await ensureStudy4Tables();
      const ok = await reorderManualAnswers(userId, parseInt(id, 10), order);
      return ok ? NextResponse.json({ ok: true }) : NextResponse.json({ error: "not found" }, { status: 404 });
    } catch (e) {
      logError("PATCH english/study4/attempts/[id] order", e);
      return NextResponse.json({ error: "db error" }, { status: 500 });
    }
  }
  const [title, url, sourceLabel] = [body.title, body.url, body.sourceLabel].map((v) => (typeof v === "string" ? v.trim() : undefined));
  const wrongCount = isManualWrongCount(body.wrongCount) ? body.wrongCount : undefined;
  const skill = body.skill === "reading" || body.skill === "listening" ? body.skill : undefined;
  if (
    title === "" ||
    (body.skill !== undefined && skill === undefined) ||
    (url !== undefined && !isHttpUrl(url)) ||
    (body.wrongCount !== undefined && wrongCount === undefined) ||
    [title, url, sourceLabel, wrongCount, skill].every((v) => v === undefined)
  ) {
    return NextResponse.json({ error: "invalid" }, { status: 400 });
  }
  try {
    await ensureStudy4Tables();
    const ok = await updateManualAttempt(userId, parseInt(id, 10), { title, url, sourceLabel, wrongCount, skill });
    return ok ? NextResponse.json({ ok: true }) : NextResponse.json({ error: "not found" }, { status: 404 });
  } catch (e) {
    logError("PATCH english/study4/attempts/[id]", e);
    return NextResponse.json({ error: "db error" }, { status: 500 });
  }
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const userId = await getUserId();
  if (!userId) return unauthorized();
  const { id } = await params;
  try {
    await ensureStudy4Tables();
    await deleteAttempt(userId, parseInt(id, 10));
    return NextResponse.json({ ok: true });
  } catch (e) {
    logError("DELETE english/study4/attempts/[id]", e);
    return NextResponse.json({ error: "db error" }, { status: 500 });
  }
}
