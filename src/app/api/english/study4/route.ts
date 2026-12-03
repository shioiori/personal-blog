import { NextResponse } from "next/server";
import { getUserId, unauthorized } from "@/src/lib/auth";
import { getEnglishSetting } from "@/src/lib/english-db";
import { ensureMistakeTypes, ensureStudy4Tables, getMistakeTypes, getOverview, STUDY4_BRIDGE_KEY } from "@/src/lib/english-study4-db";
import { logError } from "@/src/lib/logger";

export async function GET() {
  const userId = await getUserId();
  if (!userId) return unauthorized();
  try {
    await ensureStudy4Tables();
    await ensureMistakeTypes(userId);
    const [overview, mistakeTypes, bridge] = await Promise.all([
      getOverview(userId),
      getMistakeTypes(userId),
      getEnglishSetting(userId, STUDY4_BRIDGE_KEY),
    ]);
    return NextResponse.json({ ...overview, mistakeTypes, bridge: !!bridge });
  } catch (e) {
    logError("GET english/study4", e);
    return NextResponse.json({ error: "db error" }, { status: 500 });
  }
}
