import { getEnglishSetting } from "./english-db";
import { SESSION_KEYS } from "./english-study4-db";
import { Study4Error } from "./study4-fetch";

const DOL_API = "https://api.dolenglish.vn/online-test-v2/api/user-test";
const DOL_ORIGIN = "https://tuhoc.dolenglish.vn";
const MAX_PAGES = 20;

export async function getDolToken(userId: number): Promise<string | null> {
  const value = (await getEnglishSetting(userId, SESSION_KEYS.dol)) as { token?: string } | null;
  const token = value?.token?.trim().replace(/^Bearer\s+/i, "");
  return token || null;
}

async function dolJson<T>(path: string, token: string): Promise<T> {
  const url = `${DOL_API}${path}`;
  const res = await fetch(url, {
    headers: {
      authorization: `Bearer ${token}`,
      accept: "application/json",
      origin: DOL_ORIGIN,
      referer: `${DOL_ORIGIN}/`,
      "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36",
    },
    cache: "no-store",
  });
  if (!res.ok) throw new Study4Error(res.status === 401 || res.status === 403 ? "sessionExpired" : "fetchFailed", { status: res.status, url });
  return (await res.json()) as T;
}

export const fetchDolUserTest = (id: string, token: string) => dolJson<unknown>(`/${id}?trackingTest=false`, token);

interface DolPage<T> {
  content: T[];
  last: boolean;
}

export interface DolListItem {
  id: string;
  haveHistory?: boolean;
  testSection?: { id?: string };
}

async function fetchAllPages<T>(path: (page: number) => string, token: string): Promise<T[]> {
  const items: T[] = [];
  for (let page = 0; page < MAX_PAGES; page++) {
    const res = await dolJson<DolPage<T>>(path(page), token);
    items.push(...res.content);
    if (res.last || res.content.length === 0) break;
  }
  return items;
}

export async function fetchDolCompletedIds(token: string): Promise<string[]> {
  const lists = await Promise.all(
    ["PRACTICE_TEST", "FULL_TEST"].map((testType) =>
      fetchAllPages<DolListItem>(
        (page) => `/users/me?${new URLSearchParams({ status: "COMPLETED", testType, page: String(page), size: "100" })}`,
        token,
      ),
    ),
  );
  const items = lists.flat();
  const histories = await Promise.all(
    items
      .filter((item) => item.haveHistory && item.testSection?.id)
      .map((item) =>
        fetchAllPages<DolListItem>(
          (page) => `/users/me/history?${new URLSearchParams({ testId: item.testSection!.id!, page: String(page), size: "100" })}`,
          token,
        ),
      ),
  );
  return [...new Set([...items, ...histories.flat()].map((item) => item.id))];
}
