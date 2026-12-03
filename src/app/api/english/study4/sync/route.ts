import { NextRequest, NextResponse } from "next/server";
import { getUserId, unauthorized } from "@/src/lib/auth";
import { ensureStudy4Tables, getImportedIds } from "@/src/lib/english-study4-db";
import { parseAccountTestsPage, type Study4AccountEntry } from "@/src/lib/study4-parse";
import { fetchStudy4Page, getStudy4Cookie, Study4Error, study4ErrorResponse } from "@/src/lib/study4-fetch";
import { fetchDolCompletedIds, getDolToken } from "@/src/lib/dol-fetch";
import { dolResultUrl } from "@/src/lib/dol-parse";
import { isStudy4Source, type Study4Source } from "@/src/declaration/study4";
import { logError } from "@/src/lib/logger";

const ACCOUNT_TESTS_URL = "https://study4.com/my-account/tests/";
const MAX_PAGES = 50;

type SyncEntry = Pick<Study4AccountEntry, "url" | "takenAt" | "kind"> & { externalId: string };

async function listStudy4(userId: number): Promise<SyncEntry[] | null> {
  const cookie = await getStudy4Cookie(userId);
  if (!cookie) return null;
  const first = parseAccountTestsPage(await fetchStudy4Page(ACCOUNT_TESTS_URL, cookie));
  const rest = await Promise.all(
    Array.from({ length: Math.min(first.lastPage, MAX_PAGES) - 1 }, (_, i) =>
      fetchStudy4Page(`${ACCOUNT_TESTS_URL}?page=${i + 2}`, cookie).then(parseAccountTestsPage),
    ),
  );
  return [first, ...rest].flatMap((p) => p.entries).map(({ resultId, ...e }) => ({ ...e, externalId: String(resultId) }));
}

async function listDol(userId: number): Promise<SyncEntry[] | null> {
  const token = await getDolToken(userId);
  if (!token) return null;
  return (await fetchDolCompletedIds(token)).map((id) => ({ url: dolResultUrl(id), externalId: id, takenAt: null, kind: null }));
}

export async function POST(req: NextRequest) {
  const userId = await getUserId();
  if (!userId) return unauthorized();
  const { source } = (await req.json().catch(() => ({}))) as { source?: Study4Source };
  if (!isStudy4Source(source)) return NextResponse.json({ error: "invalid" }, { status: 400 });
  try {
    await ensureStudy4Tables();
    const entries = await (source === "dol" ? listDol(userId) : listStudy4(userId));
    if (!entries) return NextResponse.json({ error: "noSession" }, { status: 400 });

    const seen = new Set<string>();
    const all = entries.filter((e) => !seen.has(e.externalId) && seen.add(e.externalId));
    const imported = await getImportedIds(userId, source);
    const pending = all.filter((e) => !imported.has(e.externalId)).map(({ url, takenAt, kind }) => ({ url, takenAt, kind }));
    return NextResponse.json({ total: all.length, existing: all.length - pending.length, pending });
  } catch (e) {
    if (e instanceof Study4Error) {
      const { body, status } = study4ErrorResponse("POST english/study4/sync", e);
      return NextResponse.json(body, { status });
    }
    logError("POST english/study4/sync", e);
    return NextResponse.json({ error: "serverError" }, { status: 500 });
  }
}
