import { NextResponse } from "next/server";
import { ensureEnglishTables, getDueForecast } from "@/src/lib/english-db";
import { getUserId, unauthorized } from "@/src/lib/auth";
import { logError } from "@/src/lib/logger";

export async function GET() {
  const userId = await getUserId();
  if (!userId) return unauthorized();
  try {
    await ensureEnglishTables();
    const days = await getDueForecast(userId);
    return NextResponse.json({ days });
  } catch (e) {
    logError("GET english/flashcard/forecast", e);
    return NextResponse.json({ error: "db error" }, { status: 500 });
  }
}
