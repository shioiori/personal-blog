import { sql, once } from "./db";
import { deleteImages } from "./english-images";
import { normalizeIpa } from "./english-ipa";
import type { EnglishWord, EnglishSense, EnglishGroup, FlashcardCard, ImportWordInput } from "@/src/declaration/english";

// ── Schema ────────────────────────────────────────────────────────────────────

export const ensureEnglishTables = once(async function ensureEnglishTables() {
  await sql.transaction([
    sql`
      CREATE TABLE IF NOT EXISTS english_words (
        id         SERIAL PRIMARY KEY,
        user_id    INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        word       TEXT NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `,
    sql`
      ALTER TABLE english_words ADD COLUMN IF NOT EXISTS crawl_data JSONB
    `,
    sql`
      ALTER TABLE english_words ADD COLUMN IF NOT EXISTS related_words TEXT
    `,
    sql`
      ALTER TABLE english_words ADD COLUMN IF NOT EXISTS alt_spelling TEXT
    `,
    sql`
      ALTER TABLE english_words ADD COLUMN IF NOT EXISTS source_url TEXT
    `,
    // Set when this row was added as a duplicate of another user's word. While
    // this row has no senses of its own, it's a pure reference — display data
    // is resolved live from the origin row (see resolveOrigins) so the original
    // owner's later edits stay visible. The first edit this user makes inserts
    // real sense rows here (see updateWord), forking it into an independent
    // copy without ever touching the origin row.
    sql`
      ALTER TABLE english_words ADD COLUMN IF NOT EXISTS origin_word_id INT REFERENCES english_words(id) ON DELETE SET NULL
    `,
    sql`
      CREATE TABLE IF NOT EXISTS english_senses (
        id                SERIAL PRIMARY KEY,
        word_id           INT NOT NULL REFERENCES english_words(id) ON DELETE CASCADE,
        phonetic          TEXT,
        part_of_speech    TEXT,
        cambridge_meaning TEXT,
        meaning_vi        TEXT,
        example           TEXT,
        synonyms          TEXT,
        antonyms          TEXT,
        sort_order        INT NOT NULL DEFAULT 0
      )
    `,
    sql`
      ALTER TABLE english_senses ADD COLUMN IF NOT EXISTS note TEXT
    `,
    sql`
      ALTER TABLE english_senses ADD COLUMN IF NOT EXISTS images TEXT[] NOT NULL DEFAULT '{}'
    `,
    sql`
      CREATE TABLE IF NOT EXISTS english_word_groups (
        id         SERIAL PRIMARY KEY,
        user_id    INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        name       TEXT NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        CONSTRAINT english_word_groups_user_name_key UNIQUE (user_id, name)
      )
    `,
    // Tracks the hostname a group was auto-created for, independent of its
    // (user-editable) display name, so renaming an auto-created group doesn't
    // make the next source_url sync recreate a duplicate under the old name.
    // Superseded by source_url below (groups are now per-page, not per-domain)
    // but kept so pre-existing hostname-based groups aren't orphaned.
    sql`
      ALTER TABLE english_word_groups ADD COLUMN IF NOT EXISTS source_hostname TEXT
    `,
    sql`
      CREATE UNIQUE INDEX IF NOT EXISTS english_word_groups_user_hostname_key
        ON english_word_groups (user_id, source_hostname) WHERE source_hostname IS NOT NULL
    `,
    // The exact page a group was auto-created for (hash fragment stripped).
    // Matched instead of source_hostname so words from different pages on the
    // same site land in separate groups.
    sql`
      ALTER TABLE english_word_groups ADD COLUMN IF NOT EXISTS source_url TEXT
    `,
    sql`
      CREATE UNIQUE INDEX IF NOT EXISTS english_word_groups_user_source_url_key
        ON english_word_groups (user_id, source_url) WHERE source_url IS NOT NULL
    `,
    sql`
      CREATE TABLE IF NOT EXISTS english_word_group_members (
        group_id INT NOT NULL REFERENCES english_word_groups(id) ON DELETE CASCADE,
        word_id  INT NOT NULL REFERENCES english_words(id) ON DELETE CASCADE,
        PRIMARY KEY (group_id, word_id)
      )
    `,
    // A composite group holds no words of its own: its words are the union of
    // every descendant group's words (see english_word_group_children).
    sql`
      ALTER TABLE english_word_groups ADD COLUMN IF NOT EXISTS is_composite BOOLEAN NOT NULL DEFAULT FALSE
    `,
    // Hidden groups are left out of every group list/picker in the UI (they
    // still work as children of a composite group and keep their words).
    sql`
      ALTER TABLE english_word_groups ADD COLUMN IF NOT EXISTS hidden BOOLEAN NOT NULL DEFAULT FALSE
    `,
    sql`
      CREATE TABLE IF NOT EXISTS english_word_group_children (
        parent_id INT NOT NULL REFERENCES english_word_groups(id) ON DELETE CASCADE,
        child_id  INT NOT NULL REFERENCES english_word_groups(id) ON DELETE CASCADE,
        PRIMARY KEY (parent_id, child_id),
        CHECK (parent_id <> child_id)
      )
    `,
    sql`
      CREATE TABLE IF NOT EXISTS english_flashcard (
        word_id     INT PRIMARY KEY REFERENCES english_words(id) ON DELETE CASCADE,
        active      BOOLEAN NOT NULL DEFAULT TRUE,
        due_date    DATE NOT NULL DEFAULT CURRENT_DATE,
        interval    INT NOT NULL DEFAULT 1,
        ease_factor REAL NOT NULL DEFAULT 2.5,
        repetitions INT NOT NULL DEFAULT 0,
        updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `,
    sql`
      CREATE TABLE IF NOT EXISTS english_settings (
        user_id    INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        key        TEXT NOT NULL,
        value      JSONB NOT NULL,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        PRIMARY KEY (user_id, key)
      )
    `,
  ]);
});

// ── Settings ─────────────────────────────────────────────────────────────────

export async function getEnglishSetting(userId: number, key: string): Promise<unknown> {
  const rows = await sql`SELECT value FROM english_settings WHERE user_id = ${userId} AND key = ${key}`;
  return rows[0]?.value ?? null;
}

export async function upsertEnglishSetting(userId: number, key: string, value: unknown) {
  await sql`
    INSERT INTO english_settings (user_id, key, value, updated_at)
    VALUES (${userId}, ${key}, ${JSON.stringify(value)}::jsonb, NOW())
    ON CONFLICT (user_id, key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()
  `;
}

// ── SM-2 SRS algorithm (self-contained, mirrors chinese-db.ts) ──────────────────

export function calcNextInterval(grade: 0 | 1 | 2 | 3, interval: number, easeFactor: number, repetitions: number) {
  if (grade === 0) return { interval: 1, easeFactor: Math.max(1.3, easeFactor - 0.2), repetitions: 0 };
  if (grade === 1) {
    const next = repetitions === 0 ? 1 : repetitions === 1 ? 3 : Math.max(1, Math.round(interval * 1.2));
    return { interval: next, easeFactor: Math.max(1.3, easeFactor - 0.15), repetitions: repetitions + 1 };
  }
  if (grade === 2) {
    const next = repetitions === 0 ? 1 : repetitions === 1 ? 6 : Math.round(interval * easeFactor);
    return { interval: next, easeFactor, repetitions: repetitions + 1 };
  }
  const next = repetitions === 0 ? 4 : repetitions === 1 ? 10 : Math.round(interval * easeFactor * 1.3);
  return { interval: next, easeFactor: Math.min(2.5, easeFactor + 0.15), repetitions: repetitions + 1 };
}

// ── Words / senses ───────────────────────────────────────────────────────────

export interface SenseInput {
  phonetic?: string | null;
  partOfSpeech?: string | null;
  cambridgeMeaning?: string | null;
  meaningVi?: string | null;
  example?: string | null;
  synonyms?: string | null;
  antonyms?: string | null;
  note?: string | null;
  images?: string[] | null;
}

function mapSenseRow(r: Record<string, unknown>): EnglishSense {
  return {
    id: r.id as number,
    phonetic: (r.phonetic as string | null) ?? undefined,
    partOfSpeech: (r.part_of_speech as string | null) ?? undefined,
    cambridgeMeaning: (r.cambridge_meaning as string | null) ?? undefined,
    meaningVi: (r.meaning_vi as string | null) ?? undefined,
    example: (r.example as string | null) ?? undefined,
    synonyms: (r.synonyms as string | null) ?? undefined,
    antonyms: (r.antonyms as string | null) ?? undefined,
    note: (r.note as string | null) ?? undefined,
    images: (r.images as string[] | null) ?? [],
    sortOrder: (r.sort_order as number) ?? 0,
  };
}

async function insertSenses(wordId: number, senses: SenseInput[]): Promise<void> {
  for (let i = 0; i < senses.length; i++) {
    const s = senses[i];
    await sql`
      INSERT INTO english_senses (word_id, phonetic, part_of_speech, cambridge_meaning, meaning_vi, example, synonyms, antonyms, note, images, sort_order)
      VALUES (${wordId}, ${normalizeIpa(s.phonetic)},${s.partOfSpeech ?? null}, ${s.cambridgeMeaning ?? null}, ${s.meaningVi ?? null}, ${s.example ?? null}, ${s.synonyms ?? null}, ${s.antonyms ?? null}, ${s.note ?? null}, ${s.images ?? []}, ${i})
    `;
  }
}

const splitLinks = (text?: string | null) => (text ?? "").split(",").map((w) => w.trim()).filter(Boolean);
const hasLink = (text: string | null | undefined, word: string) => splitLinks(text).some((w) => w.toLowerCase() === word.toLowerCase());
const addLink = (text: string | null | undefined, word: string) => [...splitLinks(text), word].join(", ");
const removeLink = (text: string | null | undefined, word: string) => splitLinks(text).filter((w) => w.toLowerCase() !== word.toLowerCase()).join(", ") || null;

const LINK_FIELDS = ["related_words", "synonyms", "antonyms"] as const;
type LinkField = (typeof LINK_FIELDS)[number];
type LinkSets = Record<LinkField, Set<string>>;

function collectLinks(related: string | null, senses: Record<string, any>[]): LinkSets {
  const lower = (texts: (string | null)[]) => new Set(texts.flatMap((t) => splitLinks(t).map((x) => x.toLowerCase())));
  return { related_words: lower([related]), synonyms: lower(senses.map((s) => s.synonyms)), antonyms: lower(senses.map((s) => s.antonyms)) };
}

async function readLinks(wordId: number): Promise<LinkSets> {
  const [w] = await sql`SELECT related_words FROM english_words WHERE id = ${wordId}`;
  const senses = await sql`SELECT synonyms, antonyms FROM english_senses WHERE word_id = ${wordId}`;
  return collectLinks(w?.related_words ?? null, senses);
}

export async function syncReverseLinks(userId: number, sourceIds?: number[], previous?: Map<number, LinkSets>): Promise<number> {
  const words = await sql`SELECT id, word, related_words FROM english_words WHERE user_id = ${userId}`;
  const senses = await sql`SELECT s.id, s.word_id, s.part_of_speech, s.synonyms, s.antonyms FROM english_senses s JOIN english_words w ON w.id = s.word_id WHERE w.user_id = ${userId} ORDER BY s.sort_order`;
  const byName = new Map(words.map((w) => [String(w.word).trim().toLowerCase(), w]));
  const sensesOf = new Map<number, Record<string, any>[]>();
  for (const s of senses) sensesOf.set(s.word_id, [...(sensesOf.get(s.word_id) ?? []), s]);
  const rowsOf = (b: Record<string, any>, f: LinkField) => (f === "related_words" ? [b] : sensesOf.get(b.id) ?? []);
  const dirty = new Set<Record<string, any>>();

  for (const a of sourceIds ? words.filter((w) => sourceIds.includes(w.id)) : words) {
    const self = String(a.word).trim();
    const aSenses = sensesOf.get(a.id) ?? [];
    const now = collectLinks(a.related_words, aSenses);
    const target = (name: string) => {
      const b = byName.get(name);
      return b && b.id !== a.id ? b : undefined;
    };
    for (const f of LINK_FIELDS) {
      for (const name of now[f]) {
        const b = target(name);
        const rows = b ? rowsOf(b, f) : [];
        if (!rows.length || rows.some((x) => hasLink(x[f], self))) continue;
        const pos = aSenses.find((s) => hasLink(s[f], name))?.part_of_speech?.toLowerCase();
        const t = rows.find((x) => x.part_of_speech?.toLowerCase() === pos) ?? rows[0];
        t[f] = addLink(t[f], self);
        dirty.add(t);
      }
      for (const name of previous?.get(a.id)?.[f] ?? []) {
        const b = !now[f].has(name) && target(name);
        for (const row of b ? rowsOf(b, f) : []) {
          if (!hasLink(row[f], self)) continue;
          row[f] = removeLink(row[f], self);
          dirty.add(row);
        }
      }
    }
  }

  for (const row of dirty) {
    if ("word_id" in row) await sql`UPDATE english_senses SET synonyms = ${row.synonyms}, antonyms = ${row.antonyms} WHERE id = ${row.id}`;
    else await sql`UPDATE english_words SET related_words = ${row.related_words} WHERE id = ${row.id}`;
  }
  return dirty.size;
}

export async function createWord(userId: number, word: string, senses: SenseInput[], crawlData?: unknown, relatedWords?: string | null, altSpelling?: string | null, sourceUrl?: string | null, originWordId?: number | null): Promise<EnglishWord> {
  const rows = await sql`INSERT INTO english_words (user_id, word, related_words, alt_spelling, source_url, origin_word_id) VALUES (${userId}, ${word}, ${relatedWords ?? null}, ${altSpelling ?? null}, ${sourceUrl ?? null}, ${originWordId ?? null}) RETURNING id, word, created_at`;
  const id = rows[0].id as number;
  // No senses given for a word that references another user's word: leave it
  // as a pure reference (no own sense rows) instead of inserting a blank
  // placeholder — getWord/listWords resolve its display data from the origin.
  if (senses.length > 0) await insertSenses(id, senses);
  else if (!originWordId) await insertSenses(id, [{}]);
  await syncReverseLinks(userId, [id]);
  await sql`
    INSERT INTO english_flashcard (word_id, active) VALUES (${id}, TRUE)
    ON CONFLICT (word_id) DO NOTHING
  `;
  if (crawlData) await upsertWordCrawlData(userId, id, crawlData);
  if (sourceUrl) {
    const groupId = await getOrCreateGroupByUrl(userId, sourceUrl);
    await addWordsToGroup(userId, groupId, [id]);
  }
  const created = await getWord(userId, id);
  if (!created) throw new Error("failed to load created word");
  return created;
}

// Strips the hash fragment (scroll anchors etc. don't make it a different
// page); falls back to the raw string if it isn't a parseable URL.
function normalizeSourceUrl(sourceUrl: string): string {
  try {
    const u = new URL(sourceUrl);
    u.hash = "";
    return u.toString();
  } catch {
    return sourceUrl.trim();
  }
}

// Groups words added from the same page together, named after that page's
// URL, so re-adding from the same page reuses the group instead of creating
// a duplicate. Matched by the group's source_url (not its display name) so
// renaming the group never makes a later sync recreate a duplicate under the
// old name. Different pages on the same site each get their own group.
async function getOrCreateGroupByUrl(userId: number, sourceUrl: string): Promise<number> {
  const url = normalizeSourceUrl(sourceUrl);
  const existing = await sql`SELECT id FROM english_word_groups WHERE user_id = ${userId} AND source_url = ${url}`;
  if (existing[0]) return existing[0].id as number;

  const rows = await sql`INSERT INTO english_word_groups (user_id, name, source_url) VALUES (${userId}, ${url}, ${url}) RETURNING id`;
  return rows[0].id as number;
}

// Adds an already-existing word to the group for `sourceUrl`'s page,
// creating that group if needed. Used when the browser extension adds a
// word that's already in the DB from a different page: if the page is one
// the word is already grouped under, membership insert is a no-op
// (ON CONFLICT DO NOTHING); a new page gets its own group.
export async function linkWordToSourceGroup(userId: number, wordId: number, sourceUrl: string): Promise<void> {
  const groupId = await getOrCreateGroupByUrl(userId, sourceUrl);
  await addWordsToGroup(userId, groupId, [wordId]);
}

export async function updateWord(userId: number, id: number, word: string, senses: SenseInput[], relatedWords?: string | null, altSpelling?: string | null, sourceUrl?: string | null): Promise<boolean> {
  const previous = await readLinks(id);
  const rows = await sql`UPDATE english_words SET word = ${word}, related_words = ${relatedWords ?? null}, alt_spelling = ${altSpelling ?? null}, source_url = ${sourceUrl ?? null} WHERE id = ${id} AND user_id = ${userId} RETURNING id`;
  if (!rows[0]) return false;
  const oldImages = await getSenseImages(id);
  await sql`DELETE FROM english_senses WHERE word_id = ${id}`;
  if (senses.length > 0) await insertSenses(id, senses);
  else await insertSenses(id, [{}]);
  const kept = new Set(senses.flatMap((s) => s.images ?? []));
  await deleteImages(userId, oldImages.filter((k) => !kept.has(k)));
  await syncReverseLinks(userId, [id], new Map([[id, previous]]));
  // Invariant: a word can never have a sourceUrl without being a member of
  // that source's group — enforced here so it holds regardless of which
  // group chips the caller did or didn't toggle.
  if (sourceUrl) await linkWordToSourceGroup(userId, id, sourceUrl);
  return true;
}

export async function deleteWord(userId: number, id: number): Promise<void> {
  const rows = await sql`SELECT id FROM english_words WHERE id = ${id} AND user_id = ${userId}`;
  if (!rows[0]) return;
  const images = await getSenseImages(id);
  await sql`DELETE FROM english_words WHERE id = ${id} AND user_id = ${userId}`;
  await deleteImages(userId, images);
}

async function getSenseImages(wordId: number): Promise<string[]> {
  const rows = await sql`SELECT images FROM english_senses WHERE word_id = ${wordId}`;
  return rows.flatMap((r) => (r.images as string[] | null) ?? []);
}

// ── Cambridge crawl-data cache (mirrors chinese's crawl_data pattern) ───────────

export async function getWordCrawlData(userId: number, id: number): Promise<unknown | null> {
  const rows = await sql`SELECT crawl_data FROM english_words WHERE id = ${id} AND user_id = ${userId}`;
  return (rows[0]?.crawl_data as unknown | null) ?? null;
}

export async function upsertWordCrawlData(userId: number, id: number, crawlData: unknown): Promise<void> {
  await sql`
    UPDATE english_words SET crawl_data = ${JSON.stringify(crawlData)}::jsonb WHERE id = ${id} AND user_id = ${userId}
  `;
}

// Case-insensitive lookup by exact word or alt spelling, used to warn the
// user before spending AI tokens re-defining a word they already have.
export async function findWordByText(userId: number, text: string, candidates?: string[], includeOthers = false): Promise<{ id: number; word: string; userId: number } | null> {
  const terms = (candidates && candidates.length > 0 ? candidates : [text]).map((t) => t.toLowerCase());
  const rows = await sql`
    SELECT w.id, w.word, w.user_id FROM english_words w
    WHERE (LOWER(w.word) = ANY(${terms}) OR LOWER(w.alt_spelling) = ANY(${terms}))
      AND (w.user_id = ${userId} OR (${includeOthers} AND EXISTS (
        SELECT 1 FROM english_senses s WHERE s.word_id = w.id AND COALESCE(s.meaning_vi, '') <> ''
      )))
    ORDER BY (w.user_id = ${userId}) DESC,
      (SELECT COUNT(*) FROM english_senses s WHERE s.word_id = w.id) DESC,
      w.id ASC
    LIMIT 1
  `;
  return rows[0] ? { id: rows[0].id as number, word: rows[0].word as string, userId: rows[0].user_id as number } : null;
}

// A row with origin_word_id set and no sense rows of its own is a pure
// reference to another user's word (see ensureEnglishTables' comment on
// origin_word_id). Resolves its display word/senses/crawlData/relatedWords/
// altSpelling live from that origin row, so the original owner's later edits
// stay visible until this user makes their own edit (which forks it via
// insertSenses in updateWord).
interface ResolvedOrigin {
  word: string;
  senses: EnglishSense[];
  crawlData: unknown | null;
  relatedWords: string | null;
  altSpelling: string | null;
}

function groupSensesByWord(rows: Record<string, unknown>[]): Map<number, EnglishSense[]> {
  const byWord = new Map<number, EnglishSense[]>();
  for (const r of rows) {
    const wid = r.word_id as number;
    if (!byWord.has(wid)) byWord.set(wid, []);
    byWord.get(wid)!.push(mapSenseRow(r));
  }
  return byWord;
}

async function resolveOrigins(originWordIds: number[]): Promise<Map<number, ResolvedOrigin>> {
  const result = new Map<number, ResolvedOrigin>();
  if (originWordIds.length === 0) return result;
  const [originRows, originSenseRows] = await Promise.all([
    sql`SELECT id, word, crawl_data, related_words, alt_spelling FROM english_words WHERE id = ANY(${originWordIds})`,
    sql`SELECT * FROM english_senses WHERE word_id = ANY(${originWordIds}) ORDER BY sort_order ASC, id ASC`,
  ]);
  const sensesByWord = groupSensesByWord(originSenseRows);
  for (const r of originRows) {
    const id = r.id as number;
    result.set(id, {
      word: r.word as string,
      senses: sensesByWord.get(id) ?? [],
      crawlData: (r.crawl_data as unknown | null) ?? null,
      relatedWords: (r.related_words as string | null) ?? null,
      altSpelling: (r.alt_spelling as string | null) ?? null,
    });
  }
  return result;
}

export async function getWord(userId: number, id: number): Promise<EnglishWord | null> {
  const [wordRows, senseRows, groupRows, fcRows] = await Promise.all([
    sql`SELECT id, word, created_at, crawl_data, related_words, alt_spelling, source_url, origin_word_id FROM english_words WHERE id = ${id} AND user_id = ${userId}`,
    sql`SELECT * FROM english_senses WHERE word_id = ${id} ORDER BY sort_order ASC, id ASC`,
    sql`SELECT group_id FROM english_word_group_members WHERE word_id = ${id}`,
    sql`SELECT active FROM english_flashcard WHERE word_id = ${id}`,
  ]);
  if (!wordRows[0]) return null;

  let displayWord = wordRows[0].word as string;
  let crawlData: unknown | null = (wordRows[0].crawl_data as unknown | null) ?? null;
  let relatedWords = wordRows[0].related_words as string | null;
  let altSpelling = wordRows[0].alt_spelling as string | null;
  let senses: EnglishSense[] = senseRows.map(mapSenseRow);
  const originWordId = wordRows[0].origin_word_id as number | null;
  if (senses.length === 0 && originWordId) {
    const origin = (await resolveOrigins([originWordId])).get(originWordId);
    if (origin) {
      displayWord = origin.word;
      crawlData = origin.crawlData;
      relatedWords = origin.relatedWords;
      altSpelling = origin.altSpelling;
      senses = origin.senses;
    }
  }

  return {
    id: wordRows[0].id as number,
    word: displayWord,
    createdAt: (wordRows[0].created_at as Date).toISOString(),
    senses,
    groupIds: groupRows.map((r) => r.group_id as number),
    flashcardActive: (fcRows[0]?.active as boolean) ?? true,
    crawlData: crawlData ?? undefined,
    relatedWords: relatedWords ?? undefined,
    altSpelling: altSpelling ?? undefined,
    sourceUrl: (wordRows[0].source_url as string | null) ?? undefined,
  };
}

function toSummarySenses(senses: EnglishSense[]): EnglishSense[] {
  return senses.map((s, i) =>
    i === 0
      ? { partOfSpeech: s.partOfSpeech, phonetic: s.phonetic, meaningVi: s.meaningVi, cambridgeMeaning: s.meaningVi ? undefined : s.cambridgeMeaning }
      : { partOfSpeech: s.partOfSpeech }
  );
}

export async function listWords(userId: number, opts: { groupId?: number; search?: string; summary?: boolean } = {}): Promise<EnglishWord[]> {
  let wordRows;
  if (opts.groupId) {
    // A composite group's words are those of all its descendant groups.
    const groupIds = await expandGroupIds(userId, [opts.groupId]);
    wordRows = await sql`
      SELECT w.id, w.word, w.created_at, w.crawl_data, w.related_words, w.alt_spelling, w.source_url, w.origin_word_id FROM english_words w
      WHERE w.user_id = ${userId}
        AND w.id IN (SELECT word_id FROM english_word_group_members WHERE group_id = ANY(${groupIds}::int[]))
      ORDER BY w.word ASC
    `;
  } else if (opts.search) {
    const pattern = `%${opts.search}%`;
    wordRows = await sql`
      SELECT id, word, created_at, crawl_data, related_words, alt_spelling, source_url, origin_word_id FROM english_words
      WHERE user_id = ${userId} AND (word ILIKE ${pattern} OR alt_spelling ILIKE ${pattern})
      ORDER BY word ASC
    `;
  } else {
    wordRows = await sql`SELECT id, word, created_at, crawl_data, related_words, alt_spelling, source_url, origin_word_id FROM english_words WHERE user_id = ${userId} ORDER BY word ASC`;
  }

  if (wordRows.length === 0) return [];
  const ids = wordRows.map((r) => r.id as number);

  const originIds = [...new Set(wordRows.filter((r) => r.origin_word_id).map((r) => r.origin_word_id as number))];

  const [senseRows, groupRows, fcRows, origins] = await Promise.all([
    opts.summary
      ? sql`
          SELECT id, word_id, sort_order, part_of_speech, phonetic, meaning_vi,
            CASE WHEN COALESCE(meaning_vi, '') = '' THEN cambridge_meaning END AS cambridge_meaning
          FROM english_senses WHERE word_id = ANY(${ids}) ORDER BY sort_order ASC, id ASC
        `
      : sql`SELECT * FROM english_senses WHERE word_id = ANY(${ids}) ORDER BY sort_order ASC, id ASC`,
    sql`SELECT word_id, group_id FROM english_word_group_members WHERE word_id = ANY(${ids})`,
    sql`SELECT word_id, active FROM english_flashcard WHERE word_id = ANY(${ids})`,
    resolveOrigins(originIds),
  ]);

  const sensesByWord = groupSensesByWord(senseRows);
  const groupsByWord = new Map<number, number[]>();
  for (const r of groupRows) {
    const wid = r.word_id as number;
    if (!groupsByWord.has(wid)) groupsByWord.set(wid, []);
    groupsByWord.get(wid)!.push(r.group_id as number);
  }
  const activeByWord = new Map<number, boolean>();
  for (const r of fcRows) activeByWord.set(r.word_id as number, r.active as boolean);

  // Reference rows (no own senses, origin_word_id set) resolve their display
  // data live from the origin row — see resolveOrigins.
  return wordRows.map((r) => {
    const id = r.id as number;
    const origin = sensesByWord.has(id) ? undefined : origins.get(r.origin_word_id as number);
    const senses = sensesByWord.get(id) ?? origin?.senses ?? [];
    return {
      id,
      word: origin?.word ?? (r.word as string),
      createdAt: (r.created_at as Date).toISOString(),
      senses: opts.summary ? toSummarySenses(senses) : senses,
      ...(opts.summary ? { summary: true } : {}),
      groupIds: groupsByWord.get(id) ?? [],
      flashcardActive: activeByWord.get(id) ?? true,
      crawlData: (origin ? origin.crawlData : (r.crawl_data as unknown | null)) ?? undefined,
      relatedWords: (origin ? origin.relatedWords : (r.related_words as string | null)) ?? undefined,
      altSpelling: (origin ? origin.altSpelling : (r.alt_spelling as string | null)) ?? undefined,
      sourceUrl: (r.source_url as string | null) ?? undefined,
    };
  });
}

// ── Groups ───────────────────────────────────────────────────────────────────

// Every group id reachable from `ids` through english_word_group_children,
// `ids` themselves included. UNION (not UNION ALL) makes the recursion stop
// even if a cycle ever slipped into the table.
export async function expandGroupIds(userId: number, ids: number[]): Promise<number[]> {
  if (ids.length === 0) return [];
  const rows = await sql`
    WITH RECURSIVE tree(id) AS (
      SELECT id FROM english_word_groups WHERE user_id = ${userId} AND id = ANY(${ids}::int[])
      UNION
      SELECT c.child_id FROM tree t JOIN english_word_group_children c ON c.parent_id = t.id
    )
    SELECT id FROM tree
  `;
  return rows.map((r) => r.id as number);
}

export async function listGroups(userId: number): Promise<EnglishGroup[]> {
  // word_ids is the group's effective word list: its own members plus every
  // descendant's members (a composite group has no members of its own).
  const rows = await sql`
    WITH RECURSIVE tree(root_id, id) AS (
      SELECT id, id FROM english_word_groups WHERE user_id = ${userId}
      UNION
      SELECT t.root_id, c.child_id FROM tree t JOIN english_word_group_children c ON c.parent_id = t.id
    ),
    words AS (
      SELECT t.root_id, array_agg(DISTINCT m.word_id) AS word_ids
      FROM tree t JOIN english_word_group_members m ON m.group_id = t.id
      GROUP BY t.root_id
    ),
    children AS (
      SELECT c.parent_id, array_agg(c.child_id) AS child_ids
      FROM english_word_group_children c
      JOIN english_word_groups p ON p.id = c.parent_id AND p.user_id = ${userId}
      GROUP BY c.parent_id
    )
    SELECT g.id, g.name, g.source_url, g.is_composite, g.hidden,
           COALESCE(w.word_ids, '{}') AS word_ids,
           COALESCE(ch.child_ids, '{}') AS child_ids
    FROM english_word_groups g
    LEFT JOIN words w ON w.root_id = g.id
    LEFT JOIN children ch ON ch.parent_id = g.id
    WHERE g.user_id = ${userId}
    ORDER BY g.name
  `;
  return rows.map((r) => ({
    id: r.id as number,
    name: r.name as string,
    wordIds: (r.word_ids as number[]) ?? [],
    sourceUrl: (r.source_url as string | null) ?? undefined,
    isComposite: r.is_composite as boolean,
    hidden: r.hidden as boolean,
    childIds: (r.child_ids as number[]) ?? [],
  }));
}

export async function createGroup(userId: number, name: string, isComposite = false): Promise<EnglishGroup> {
  const rows = await sql`
    INSERT INTO english_word_groups (user_id, name, is_composite) VALUES (${userId}, ${name}, ${isComposite})
    RETURNING id, name
  `;
  return { id: rows[0].id as number, name: rows[0].name as string, wordIds: [], isComposite, hidden: false, childIds: [] };
}

export async function renameGroup(userId: number, id: number, name: string): Promise<void> {
  await sql`UPDATE english_word_groups SET name = ${name} WHERE id = ${id} AND user_id = ${userId}`;
}

export async function setGroupHidden(userId: number, id: number, hidden: boolean): Promise<void> {
  await sql`UPDATE english_word_groups SET hidden = ${hidden} WHERE id = ${id} AND user_id = ${userId}`;
}

export class GroupChildrenError extends Error {}

// Replaces a composite group's children. Rejects children that aren't the
// user's, and any child that would create a cycle (the parent reachable from
// the child).
export async function setGroupChildren(userId: number, parentId: number, childIds: number[]): Promise<number[]> {
  const parent = await sql`SELECT is_composite FROM english_word_groups WHERE id = ${parentId} AND user_id = ${userId}`;
  if (!parent[0]) throw new GroupChildrenError("group not found");
  if (!parent[0].is_composite) throw new GroupChildrenError("group is not a composite group");
  const ids = [...new Set(childIds)].filter((id) => id !== parentId);
  const owned = ids.length
    ? (await sql`SELECT id FROM english_word_groups WHERE user_id = ${userId} AND id = ANY(${ids}::int[])`).map((r) => r.id as number)
    : [];
  if (owned.length && (await expandGroupIds(userId, owned)).includes(parentId)) {
    throw new GroupChildrenError("cycle");
  }
  await sql.transaction([
    sql`DELETE FROM english_word_group_children WHERE parent_id = ${parentId}`,
    sql`
      INSERT INTO english_word_group_children (parent_id, child_id)
      SELECT ${parentId}, unnest(${owned}::int[])
    `,
  ]);
  return owned;
}

export async function deleteGroup(userId: number, id: number): Promise<void> {
  await sql`DELETE FROM english_word_groups WHERE id = ${id} AND user_id = ${userId}`;
}

export class GroupMergeError extends Error {}

export async function mergeGroups(userId: number, targetId: number, sourceId: number, name?: string): Promise<void> {
  if (targetId === sourceId) throw new GroupMergeError("same group");
  const ids = [targetId, sourceId];
  const rows = await sql`SELECT id, is_composite, source_url FROM english_word_groups WHERE user_id = ${userId} AND id = ANY(${ids}::int[])`;
  const target = rows.find((r) => r.id === targetId);
  const source = rows.find((r) => r.id === sourceId);
  if (!target || !source) throw new GroupMergeError("group not found");
  if (target.is_composite || source.is_composite) throw new GroupMergeError("composite");
  if (name) {
    const clash = await sql`SELECT 1 FROM english_word_groups WHERE user_id = ${userId} AND name = ${name} AND id <> ALL(${ids}::int[])`;
    if (clash[0]) throw new GroupMergeError("name taken");
  }
  await sql.transaction([
    sql`INSERT INTO english_word_group_members (group_id, word_id) SELECT ${targetId}, word_id FROM english_word_group_members WHERE group_id = ${sourceId} ON CONFLICT DO NOTHING`,
    sql`INSERT INTO english_word_group_children (parent_id, child_id) SELECT parent_id, ${targetId} FROM english_word_group_children WHERE child_id = ${sourceId} ON CONFLICT DO NOTHING`,
    sql`INSERT INTO english_essay_group (essay_id, group_id) SELECT essay_id, ${targetId} FROM english_essay_group WHERE group_id = ${sourceId} ON CONFLICT DO NOTHING`,
    sql`INSERT INTO english_essay_category_group (user_id, category, group_id) SELECT user_id, category, ${targetId} FROM english_essay_category_group WHERE group_id = ${sourceId} ON CONFLICT DO NOTHING`,
    sql`DELETE FROM english_word_groups WHERE id = ${sourceId} AND user_id = ${userId}`,
    sql`UPDATE english_word_groups SET name = COALESCE(${name ?? null}, name), source_url = COALESCE(source_url, ${source.source_url ?? null}) WHERE id = ${targetId} AND user_id = ${userId}`,
  ]);
}

export async function addWordsToGroup(userId: number, groupId: number, wordIds: number[]): Promise<void> {
  await sql`
    INSERT INTO english_word_group_members (group_id, word_id)
    SELECT g.id, w.id FROM english_word_groups g
    JOIN english_words w ON w.user_id = g.user_id
    WHERE g.id = ${groupId} AND g.user_id = ${userId} AND NOT g.is_composite AND w.id = ANY(${wordIds})
    ON CONFLICT DO NOTHING
  `;
}

export async function removeWordFromGroup(userId: number, groupId: number, wordId: number): Promise<void> {
  await sql`
    DELETE FROM english_word_group_members
    WHERE group_id = ${groupId} AND word_id = ${wordId}
      AND group_id IN (SELECT id FROM english_word_groups WHERE user_id = ${userId})
  `;
}

// ── Flashcard / SRS ──────────────────────────────────────────────────────────

export async function setFlashcardActive(userId: number, wordIds: number[], active: boolean): Promise<void> {
  await sql`
    INSERT INTO english_flashcard (word_id, active)
    SELECT id, ${active} FROM english_words WHERE id = ANY(${wordIds}) AND user_id = ${userId}
    ON CONFLICT (word_id) DO UPDATE SET active = ${active}, updated_at = NOW()
  `;
}

export async function getFlashcardsDueToday(userId: number, opts: { limit?: number; order?: "due" | "random" } = {}): Promise<FlashcardCard[]> {
  const rows = await sql`
    SELECT w.id, w.word, w.origin_word_id
    FROM english_flashcard f
    JOIN english_words w ON w.id = f.word_id
    WHERE w.user_id = ${userId} AND f.active = TRUE AND f.due_date <= CURRENT_DATE
    ORDER BY CASE WHEN ${opts.order === "random"}::boolean THEN random() END, f.due_date ASC
    LIMIT ${opts.limit && opts.limit > 0 ? opts.limit : null}::int
  `;
  if (rows.length === 0) return [];

  const ids = rows.map((r) => r.id as number);
  const originIds = [...new Set(rows.filter((r) => r.origin_word_id).map((r) => r.origin_word_id as number))];
  const [senseRows, origins] = await Promise.all([
    sql`SELECT * FROM english_senses WHERE word_id = ANY(${ids}) ORDER BY sort_order ASC, id ASC`,
    resolveOrigins(originIds),
  ]);
  const sensesByWord = groupSensesByWord(senseRows);
  return rows.map((r) => {
    const wordId = r.id as number;
    const word = r.word as string;
    const own = sensesByWord.get(wordId);
    const origin = own ? undefined : origins.get(r.origin_word_id as number);
    return { wordId, word: origin?.word ?? word, senses: own ?? origin?.senses ?? [] };
  });
}

export interface DueForecastDay {
  date: string; // YYYY-MM-DD
  count: number;
}

// Number of active cards due on each of the next 7 days (today included).
// "Today" also absorbs any overdue cards (due_date < today), matching what
// getFlashcardsDueToday would actually serve up if reviewed today.
//
// All date math happens in SQL (Postgres CURRENT_DATE / generate_series) and
// dates are returned as plain "YYYY-MM-DD" text — deliberately avoiding any
// JS `Date` local-time arithmetic, which previously shifted every day by one
// in timezones ahead of UTC (e.g. Asia/Saigon, UTC+7): `new Date()` at local
// midnight, converted with `.toISOString()`, lands on the PREVIOUS day in UTC.
export async function getDueForecast(userId: number): Promise<DueForecastDay[]> {
  const rows = await sql`
    WITH days AS (
      SELECT generate_series(0, 6) AS offset_days
    )
    SELECT
      to_char(CURRENT_DATE + (days.offset_days || ' days')::interval, 'YYYY-MM-DD') AS date,
      (
        SELECT COUNT(*)::int
        FROM english_flashcard f
        JOIN english_words w ON w.id = f.word_id
        WHERE w.user_id = ${userId} AND f.active = TRUE
          AND (
            (days.offset_days = 0 AND f.due_date <= CURRENT_DATE)
            OR (days.offset_days > 0 AND f.due_date = CURRENT_DATE + (days.offset_days || ' days')::interval)
          )
      ) AS count
    FROM days
    ORDER BY days.offset_days
  `;
  return rows.map((r) => ({ date: r.date as string, count: r.count as number }));
}

export async function upsertFlashcardGrade(userId: number, wordId: number, grade: 0 | 1 | 2 | 3): Promise<boolean> {
  const owned = await sql`SELECT 1 FROM english_words WHERE id = ${wordId} AND user_id = ${userId}`;
  if (!owned[0]) return false;
  const rows = await sql`SELECT interval, ease_factor, repetitions FROM english_flashcard WHERE word_id = ${wordId}`;
  const { interval, easeFactor, repetitions } = calcNextInterval(
    grade,
    (rows[0]?.interval as number) ?? 1,
    (rows[0]?.ease_factor as number) ?? 2.5,
    (rows[0]?.repetitions as number) ?? 0,
  );
  // Compute the due date in SQL (CURRENT_DATE + N days) rather than with a JS
  // `Date` — `new Date()` + `.toISOString()` shifts by one day in timezones
  // ahead of UTC (e.g. Asia/Saigon, UTC+7), silently scheduling cards a day
  // off depending on what time of day the grade was submitted.
  await sql`
    INSERT INTO english_flashcard (word_id, active, due_date, interval, ease_factor, repetitions, updated_at)
    VALUES (${wordId}, TRUE, CURRENT_DATE + (${interval} || ' days')::interval, ${interval}, ${easeFactor}, ${repetitions}, NOW())
    ON CONFLICT (word_id) DO UPDATE SET
      due_date = CURRENT_DATE + (${interval} || ' days')::interval,
      interval = ${interval},
      ease_factor = ${easeFactor},
      repetitions = ${repetitions},
      updated_at = NOW()
  `;
  return true;
}

export async function gradeQuizAnswer(userId: number, wordId: number, correct: boolean): Promise<boolean> {
  if (!correct) return upsertFlashcardGrade(userId, wordId, 0);
  const rows = await sql`
    SELECT f.due_date <= CURRENT_DATE AS due
    FROM english_words w
    LEFT JOIN english_flashcard f ON f.word_id = w.id
    WHERE w.id = ${wordId} AND w.user_id = ${userId}
  `;
  if (!rows[0]) return false;
  if (rows[0].due === false) return true;
  return upsertFlashcardGrade(userId, wordId, 2);
}

// ── Bulk import ──────────────────────────────────────────────────────────────

export async function bulkImportWords(
  userId: number,
  items: ImportWordInput[],
  groupId?: number,
  onDuplicate: "skip" | "overwrite" = "skip"
): Promise<{ created: number; overwritten: number; skipped: string[] }> {
  if (groupId) {
    const owned = await sql`SELECT 1 FROM english_word_groups WHERE id = ${groupId} AND user_id = ${userId} AND NOT is_composite`;
    if (!owned[0]) throw new Error("group not found");
  }
  const existingRows = await sql`SELECT id, LOWER(word) AS w FROM english_words WHERE user_id = ${userId}`;
  const existingIdByWord = new Map<string, number>(existingRows.map((r) => [r.w as string, r.id as number]));

  let created = 0;
  let overwritten = 0;
  const skipped: string[] = [];
  const createdIds: number[] = [];

  for (const item of items) {
    const key = item.word.trim().toLowerCase();
    if (!key) continue;
    const existingId = existingIdByWord.get(key);

    if (existingId !== undefined) {
      if (onDuplicate === "overwrite") {
        const senses: SenseInput[] = item.senses.length > 0 ? item.senses : [{}];
        await updateWord(userId, existingId, item.word.trim(), senses);
        overwritten++;
      } else {
        skipped.push(item.word);
      }
      if (groupId) {
        await sql`INSERT INTO english_word_group_members (group_id, word_id) VALUES (${groupId}, ${existingId}) ON CONFLICT DO NOTHING`;
      }
      continue;
    }

    const senses: SenseInput[] = item.senses.length > 0 ? item.senses : [{}];
    const rows = await sql`INSERT INTO english_words (user_id, word) VALUES (${userId}, ${item.word.trim()}) RETURNING id`;
    const wordId = rows[0].id as number;
    existingIdByWord.set(key, wordId);
    await insertSenses(wordId, senses);
    await sql`INSERT INTO english_flashcard (word_id, active) VALUES (${wordId}, TRUE) ON CONFLICT (word_id) DO NOTHING`;
    if (groupId) {
      await sql`INSERT INTO english_word_group_members (group_id, word_id) VALUES (${groupId}, ${wordId}) ON CONFLICT DO NOTHING`;
    }
    createdIds.push(wordId);
    created++;
  }

  if (createdIds.length) await syncReverseLinks(userId, createdIds);
  return { created, overwritten, skipped };
}
