import { NextResponse } from "next/server";
import { getUserId, unauthorized } from "@/src/lib/auth";
import { ensureStudy4Tables, getImportedResultIds } from "@/src/lib/english-study4-db";
import { parseAccountTestsPage } from "@/src/lib/study4-parse";
import { fetchStudy4Page, getStudy4Cookie, Study4Error, study4ErrorResponse } from "@/src/lib/study4-fetch";

const ACCOUNT_TESTS_URL = "https://study4.com/my-account/tests/";
const MAX_PAGES = 50;

export async function POST() {
  const userId = await getUserId();
  if (!userId) return unauthorized();
  try {
    await ensureStudy4Tables();
    const cookie = await getStudy4Cookie(userId);
    if (!cookie) return NextResponse.json({ error: "noSession" }, { status: 400 });

    const first = parseAccountTestsPage(await fetchStudy4Page(ACCOUNT_TESTS_URL, cookie));
    const rest = await Promise.all(
      Array.from({ length: Math.min(first.lastPage, MAX_PAGES) - 1 }, (_, i) =>
        fetchStudy4Page(`${ACCOUNT_TESTS_URL}?page=${i + 2}`, cookie).then(parseAccountTestsPage),
      ),
    );
    const seen = new Set<number>();
    const all = [first, ...rest].flatMap((p) => p.entries).filter((e) => !seen.has(e.resultId) && seen.add(e.resultId));
    const imported = await getImportedResultIds(userId);
    const pending = all.filter((e) => !imported.has(e.resultId));
    return NextResponse.json({ total: all.length, existing: all.length - pending.length, pending });
  } catch (e) {
    if (e instanceof Study4Error) {
      const { body, status } = study4ErrorResponse(e);
      return NextResponse.json(body, { status });
    }
    console.error("[POST english/study4/sync error]", e);
    return NextResponse.json({ error: "serverError" }, { status: 500 });
  }
}
