import { NextRequest, NextResponse } from "next/server";
import { getUserId, unauthorized } from "@/src/lib/auth";
import { ensureStudy4Tables, updateAnswer } from "@/src/lib/english-study4-db";
import type { Study4AnswerPatch, Study4KeywordPair } from "@/src/declaration/study4";
import { logError } from "@/src/lib/logger";

const TEXT_FIELDS = ["note", "qtype", "question", "userAnswer", "correctAnswer", "location", "excerpt", "explanation"] as const;
const INT_FIELDS = ["number", "part"] as const;

const isKeywordPair = (k: unknown): k is Study4KeywordPair =>
  typeof k === "object" && k !== null && typeof (k as Study4KeywordPair).question === "string" && typeof (k as Study4KeywordPair).passage === "string";

function parsePatch(body: Record<string, unknown>): Study4AnswerPatch | null {
  const patch: Study4AnswerPatch = {};
  if (body.mistakeType !== undefined) {
    if (body.mistakeType !== null && typeof body.mistakeType !== "string") return null;
    patch.mistakeType = body.mistakeType;
  }
  for (const f of TEXT_FIELDS) {
    if (body[f] === undefined) continue;
    if (typeof body[f] !== "string") return null;
    patch[f] = body[f];
  }
  for (const f of INT_FIELDS) {
    if (body[f] === undefined) continue;
    if (!Number.isInteger(body[f]) || (body[f] as number) < 1) return null;
    patch[f] = body[f] as number;
  }
  if (body.keywords !== undefined) {
    if (!Array.isArray(body.keywords) || !body.keywords.every(isKeywordPair)) return null;
    patch.keywords = body.keywords;
  }
  return patch;
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const userId = await getUserId();
  if (!userId) return unauthorized();
  const { id } = await params;
  const patch = parsePatch((await req.json()) as Record<string, unknown>);
  if (!patch) return NextResponse.json({ error: "invalid" }, { status: 400 });
  try {
    await ensureStudy4Tables();
    const ok = await updateAnswer(userId, parseInt(id, 10), patch);
    return ok ? NextResponse.json({ ok: true }) : NextResponse.json({ error: "not found or invalid" }, { status: 404 });
  } catch (e) {
    logError("PATCH english/study4/answers/[id]", e);
    return NextResponse.json({ error: "db error" }, { status: 500 });
  }
}
