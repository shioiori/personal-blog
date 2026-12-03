import { createHash, randomBytes } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { sql } from "./db";
import { upsertEnglishSetting } from "./english-db";
import { STUDY4_BRIDGE_KEY } from "./english-study4-db";

const CORS_HEADERS = {
  "access-control-allow-origin": "https://study4.com",
  "access-control-allow-methods": "POST, OPTIONS",
  "access-control-allow-headers": "authorization, content-type",
  "access-control-max-age": "86400",
  vary: "origin",
};

const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

export async function createBridgeToken(userId: number): Promise<string> {
  const token = randomBytes(32).toString("base64url");
  await upsertEnglishSetting(userId, STUDY4_BRIDGE_KEY, { hash: hashToken(token) });
  return token;
}

export async function getBridgeUserId(req: NextRequest): Promise<number | null> {
  const token = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "").trim();
  if (!token) return null;
  const rows = await sql`SELECT user_id FROM english_settings WHERE key = ${STUDY4_BRIDGE_KEY} AND value->>'hash' = ${hashToken(token)}`;
  return (rows[0]?.user_id as number | undefined) ?? null;
}

export const bridgePreflight = () => new NextResponse(null, { status: 204, headers: CORS_HEADERS });

export const bridgeJson = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: CORS_HEADERS });
