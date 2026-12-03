import { NextRequest, NextResponse } from "next/server";
import { getUserId, unauthorized } from "@/src/lib/auth";
import { upsertEnglishSetting } from "@/src/lib/english-db";
import { ensureStudy4Tables, SESSION_KEYS } from "@/src/lib/english-study4-db";
import { isStudy4Source, type Study4Source } from "@/src/declaration/study4";
import { logError } from "@/src/lib/logger";

export async function PUT(req: NextRequest) {
  const userId = await getUserId();
  if (!userId) return unauthorized();
  const { source, value } = (await req.json()) as { source?: Study4Source; value?: string };
  if (!isStudy4Source(source) || !value?.trim()) return NextResponse.json({ error: "invalid" }, { status: 400 });
  try {
    await ensureStudy4Tables();
    await upsertEnglishSetting(userId, SESSION_KEYS[source], source === "dol" ? { token: value.trim() } : { cookie: value.trim() });
    return NextResponse.json({ ok: true });
  } catch (e) {
    logError("PUT english/study4/session", e);
    return NextResponse.json({ error: "db error" }, { status: 500 });
  }
}
