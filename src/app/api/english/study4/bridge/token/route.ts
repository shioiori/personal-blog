import { NextResponse } from "next/server";
import { getUserId, unauthorized } from "@/src/lib/auth";
import { ensureStudy4Tables } from "@/src/lib/english-study4-db";
import { createBridgeToken } from "@/src/lib/study4-bridge";
import { logError } from "@/src/lib/logger";

export async function POST() {
  const userId = await getUserId();
  if (!userId) return unauthorized();
  try {
    await ensureStudy4Tables();
    return NextResponse.json({ token: await createBridgeToken(userId) });
  } catch (e) {
    logError("POST english/study4/bridge/token", e);
    return NextResponse.json({ error: "serverError" }, { status: 500 });
  }
}
