import { NextRequest, NextResponse } from "next/server";
import { getUserId, unauthorized } from "@/src/lib/auth";
import { ensureEssayTables, listHighlightTerms } from "@/src/lib/english-essay-db";
import { normalizeEssayCategories } from "@/src/lib/essay-categories";
import { findTermMatches } from "@/src/lib/essay-highlight";

export async function POST(req: NextRequest) {
  const userId = await getUserId();
  if (!userId) return unauthorized();
  await ensureEssayTables();
  let body: { categories?: unknown; groupIds?: unknown; text?: unknown };
  try {
    body = await req.json();
  } catch {
    body = {};
  }
  const text = typeof body.text === "string" ? body.text : "";
  const groupIds = Array.isArray(body.groupIds) ? body.groupIds.filter((g): g is number => Number.isInteger(g)) : [];
  const terms = await listHighlightTerms(userId, normalizeEssayCategories(body.categories), groupIds);
  return NextResponse.json({ matches: text && terms.length ? findTermMatches(text, terms) : [] });
}
