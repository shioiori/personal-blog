import { getEnglishSetting } from "./english-db";
import { SESSION_KEYS } from "./english-study4-db";
import { logError } from "./logger";

export interface Study4Upstream {
  status: number;
  url: string;
  location?: string | null;
}

export class Study4Error extends Error {
  constructor(message: string, readonly upstream?: Study4Upstream) {
    super(message);
  }
}

export async function getStudy4Cookie(userId: number): Promise<string | null> {
  const value = (await getEnglishSetting(userId, SESSION_KEYS.study4)) as { cookie?: string } | null;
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
    const location = res.headers.get("location");
    throw new Study4Error(/\/login/.test(location ?? "") ? "sessionExpired" : "fetchFailed", { status: res.status, url, location });
  }
  if (!res.ok) throw new Study4Error("fetchFailed", { status: res.status, url });
  return res.text();
}

export function study4ErrorResponse(scope: string, e: Study4Error) {
  logError(scope, e, { upstream: e.upstream });
  return { body: { error: e.message, upstream: e.upstream?.status }, status: e.message === "sessionExpired" ? 401 : 502 };
}
