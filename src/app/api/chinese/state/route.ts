import { NextRequest, NextResponse } from "next/server";
import { ensureTables, getCardStates, upsertCardState } from "@/src/lib/chinese-db";
import { getUserId, unauthorized } from "@/src/lib/auth";
import { logError } from "@/src/lib/logger";

export async function GET() {
  const userId = await getUserId();
  if (!userId) return unauthorized();
  try {
    await ensureTables();
    const states = await getCardStates(userId);
    return NextResponse.json(states);
  } catch (e) {
    logError("GET chinese/state", e);
    return NextResponse.json({}, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const userId = await getUserId();
  if (!userId) return unauthorized();
  try {
    await ensureTables();
    const { char, hidden } = await req.json() as { char: string; hidden: boolean };
    if (!char || typeof hidden !== "boolean") {
      return NextResponse.json({ error: "invalid" }, { status: 400 });
    }
    await upsertCardState(userId, char, hidden);
    return NextResponse.json({ ok: true });
  } catch (e) {
    logError("POST chinese/state", e);
    return NextResponse.json({ error: "db error" }, { status: 500 });
  }
}
