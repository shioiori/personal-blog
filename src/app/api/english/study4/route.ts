import { NextRequest, NextResponse } from "next/server";
import { getUserId, unauthorized } from "@/src/lib/auth";
import {
  ensureMistakeTypes,
  ensureStudy4Tables,
  getImportedResultIds,
  getMistakeTypes,
  getOverview,
  saveAttempt,
} from "@/src/lib/english-study4-db";
import { buildAttempt, parseAttemptMeta, parseResultUrl, type Study4AttemptMeta } from "@/src/lib/study4-parse";
import { fetchStudy4Page, getStudy4Cookie, Study4Error, study4ErrorResponse } from "@/src/lib/study4-fetch";

export async function GET() {
  const userId = await getUserId();
  if (!userId) return unauthorized();
  try {
    await ensureStudy4Tables();
    await ensureMistakeTypes(userId);
    const [overview, mistakeTypes, cookie] = await Promise.all([getOverview(userId), getMistakeTypes(userId), getStudy4Cookie(userId)]);
    return NextResponse.json({ ...overview, mistakeTypes, hasSession: !!cookie });
  } catch (e) {
    console.error("[GET english/study4 error]", e);
    return NextResponse.json({ error: "db error" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const userId = await getUserId();
  if (!userId) return unauthorized();
  const body = (await req.json()) as { url?: string; meta?: Partial<Study4AttemptMeta> };
  const ref = parseResultUrl(body.url ?? "");
  if (!ref) return NextResponse.json({ error: "invalidUrl" }, { status: 400 });
  try {
    await ensureStudy4Tables();
    if ((await getImportedResultIds(userId)).has(ref.resultId)) {
      return NextResponse.json({ error: "exists" }, { status: 409 });
    }
    const cookie = await getStudy4Cookie(userId);
    if (!cookie) return NextResponse.json({ error: "noSession" }, { status: 400 });

    const given = body.meta;
    const hasMeta = !!given && (given.takenAt === null || /^\d{4}-\d{2}-\d{2}$/.test(given.takenAt ?? ""));
    const [details, summary, meta] = await Promise.all([
      fetchStudy4Page(ref.detailsUrl, cookie),
      fetchStudy4Page(ref.summaryUrl, cookie),
      hasMeta
        ? Promise.resolve({ takenAt: given!.takenAt ?? null, kind: given!.kind ?? null })
        : fetchStudy4Page(ref.testUrl, cookie).then((html) => parseAttemptMeta(html, ref.resultId)),
    ]);
    const attempt = buildAttempt(ref, { details, summary }, meta);
    if (attempt.questions.length === 0) return NextResponse.json({ error: "parseFailed" }, { status: 422 });
    const id = await saveAttempt(userId, attempt);
    return NextResponse.json({ id, skill: attempt.skill, questions: attempt.questions.length, wrong: attempt.questions.filter((q) => !q.isCorrect).length });
  } catch (e) {
    if (e instanceof Study4Error) {
      const { body: errorBody, status } = study4ErrorResponse(e);
      return NextResponse.json(errorBody, { status });
    }
    console.error("[POST english/study4 error]", e);
    return NextResponse.json({ error: "serverError" }, { status: 500 });
  }
}
