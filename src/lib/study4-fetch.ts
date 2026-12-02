import { getEnglishSetting } from "./english-db";
import { STUDY4_SESSION_KEY } from "./english-study4-db";

export class Study4Error extends Error {}

export async function getStudy4Cookie(userId: number): Promise<string | null> {
  const value = (await getEnglishSetting(userId, STUDY4_SESSION_KEY)) as { cookie?: string } | null;
  const cookie = value?.cookie?.trim();
  if (!cookie) return null;
  return cookie.includes("=") ? cookie : `sessionid=${cookie}`;
}

export async function fetchStudy4Page(url: string, cookie: string): Promise<string> {
  const res = await fetch(url, {
    headers: {
      cookie,
      "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36",
      "accept-language": "vi,en;q=0.9",
    },
    redirect: "manual",
    cache: "no-store",
  });
  if (res.status >= 300 && res.status < 400) {
    throw new Study4Error(/\/login/.test(res.headers.get("location") ?? "") ? "sessionExpired" : "fetchFailed");
  }
  if (!res.ok) throw new Study4Error("fetchFailed");
  return res.text();
}

export function study4ErrorResponse(e: Study4Error) {
  return { body: { error: e.message }, status: e.message === "sessionExpired" ? 401 : 502 };
}
