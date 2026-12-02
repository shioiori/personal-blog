import { NextRequest, NextResponse } from "next/server";
import { getUserId, unauthorized } from "@/src/lib/auth";
import { upsertEnglishSetting } from "@/src/lib/english-db";
import { ensureStudy4Tables, STUDY4_SESSION_KEY } from "@/src/lib/english-study4-db";

export async function PUT(req: NextRequest) {
  const userId = await getUserId();
  if (!userId) return unauthorized();
  const { cookie } = (await req.json()) as { cookie?: string };
  if (!cookie?.trim()) return NextResponse.json({ error: "invalid" }, { status: 400 });
  try {
    await ensureStudy4Tables();
    await upsertEnglishSetting(userId, STUDY4_SESSION_KEY, { cookie: cookie.trim() });
    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error("[PUT english/study4/session error]", e);
    return NextResponse.json({ error: "db error" }, { status: 500 });
  }
}
