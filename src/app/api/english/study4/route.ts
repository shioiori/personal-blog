import { NextRequest, NextResponse } from "next/server";
import { getUserId, unauthorized } from "@/src/lib/auth";
import {
  ensureMistakeTypes,
  ensureStudy4Tables,
  getImportedIds,
  getMistakeTypes,
  getOverview,
  saveAttempt,
} from "@/src/lib/english-study4-db";
import { buildAttempt, parseAttemptMeta, parseResultUrl, type Study4AttemptMeta } from "@/src/lib/study4-parse";
import { fetchStudy4Page, getStudy4Cookie, Study4Error, study4ErrorResponse } from "@/src/lib/study4-fetch";
import { fetchDolUserTest, getDolToken } from "@/src/lib/dol-fetch";
import { buildDolAttempt, parseDolResultUrl } from "@/src/lib/dol-parse";
import type { Study4ParsedAttempt } from "@/src/declaration/study4";
import { logError } from "@/src/lib/logger";

export async function GET() {
  const userId = await getUserId();
  if (!userId) return unauthorized();
  try {
    await ensureStudy4Tables();
    await ensureMistakeTypes(userId);
    const [overview, mistakeTypes, cookie, token] = await Promise.all([
      getOverview(userId),
      getMistakeTypes(userId),
      getStudy4Cookie(userId),
      getDolToken(userId),
    ]);
    return NextResponse.json({ ...overview, mistakeTypes, sessions: { study4: !!cookie, dol: !!token } });
  } catch (e) {
    logError("GET english/study4", e);
    return NextResponse.json({ error: "db error" }, { status: 500 });
  }
}

async function loadStudy4(userId: number, url: string, given?: Partial<Study4AttemptMeta>): Promise<Study4ParsedAttempt | string> {
  const ref = parseResultUrl(url)!;
  if ((await getImportedIds(userId, "study4")).has(String(ref.resultId))) return "exists";
  const cookie = await getStudy4Cookie(userId);
  if (!cookie) return "noSession";
  const hasMeta = !!given && (given.takenAt === null || /^\d{4}-\d{2}-\d{2}$/.test(given.takenAt ?? ""));
  const [details, summary, meta] = await Promise.all([
    fetchStudy4Page(ref.detailsUrl, cookie),
    fetchStudy4Page(ref.summaryUrl, cookie),
    hasMeta
      ? Promise.resolve({ takenAt: given!.takenAt ?? null, kind: given!.kind ?? null })
      : fetchStudy4Page(ref.testUrl, cookie).then((html) => parseAttemptMeta(html, ref.resultId)),
  ]);
  return buildAttempt(ref, { details, summary }, meta);
}

async function loadDol(userId: number, id: string): Promise<Study4ParsedAttempt | string> {
  if ((await getImportedIds(userId, "dol")).has(id)) return "exists";
  const token = await getDolToken(userId);
  if (!token) return "noSession";
  return buildDolAttempt(await fetchDolUserTest(id, token));
}

export async function POST(req: NextRequest) {
  const userId = await getUserId();
  if (!userId) return unauthorized();
  const body = (await req.json()) as { url?: string; meta?: Partial<Study4AttemptMeta> };
  const url = body.url ?? "";
  const dolId = parseDolResultUrl(url);
  if (!dolId && !parseResultUrl(url)) return NextResponse.json({ error: "invalidUrl" }, { status: 400 });
  try {
    await ensureStudy4Tables();
    const attempt = dolId ? await loadDol(userId, dolId) : await loadStudy4(userId, url, body.meta);
    if (typeof attempt === "string") {
      return NextResponse.json({ error: attempt }, { status: attempt === "exists" ? 409 : 400 });
    }
    if (attempt.questions.length === 0) return NextResponse.json({ error: "parseFailed" }, { status: 422 });
    const id = await saveAttempt(userId, attempt);
    return NextResponse.json({ id, skill: attempt.skill, questions: attempt.questions.length, wrong: attempt.questions.filter((q) => !q.isCorrect).length });
  } catch (e) {
    if (e instanceof Study4Error) {
      const { body: errorBody, status } = study4ErrorResponse("POST english/study4", e);
      return NextResponse.json(errorBody, { status });
    }
    logError("POST english/study4", e);
    return NextResponse.json({ error: "serverError" }, { status: 500 });
  }
}
