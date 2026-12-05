import { sql, once } from "./db";
import { ensureEnglishTables } from "./english-db";
import viMessages from "@/messages/vi/english.json";
import { MANUAL_TEST_TOTAL, STUDY4_DEFAULT_MISTAKE_TYPES, STUDY4_MANUAL_ANSWER_FIELDS } from "@/src/declaration/study4";
import { bandFromScore } from "@/src/components/english/study4/study4-band";
import type {
  Study4AnswerPatch,
  Study4Attempt,
  Study4AttemptSource,
  Study4Overview,
  Study4MistakeType,
  Study4MistakeTypeDef,
  Study4ParsedAttempt,
  Study4Skill,
  Study4Source,
  Study4WrongAnswer,
} from "@/src/declaration/study4";

export const STUDY4_BRIDGE_KEY = "study4_bridge";

export const ensureStudy4Tables = once(async function ensureStudy4Tables() {
  await ensureEnglishTables();
  await sql.transaction([
    sql`
      CREATE TABLE IF NOT EXISTS english_study4_attempts (
        id          SERIAL PRIMARY KEY,
        user_id     INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        result_id   BIGINT NOT NULL,
        test_id     INT NOT NULL,
        title       TEXT NOT NULL,
        url         TEXT NOT NULL,
        skill       TEXT NOT NULL,
        score       INT NOT NULL,
        total       INT NOT NULL,
        band        REAL,
        duration    TEXT,
        taken_at    DATE,
        imported_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        CONSTRAINT english_study4_attempts_user_result_key UNIQUE (user_id, result_id)
      )
    `,
    sql`
      CREATE TABLE IF NOT EXISTS english_study4_answers (
        id             SERIAL PRIMARY KEY,
        attempt_id     INT NOT NULL REFERENCES english_study4_attempts(id) ON DELETE CASCADE,
        number         INT NOT NULL,
        part           INT NOT NULL,
        qtype          TEXT NOT NULL,
        question       TEXT NOT NULL DEFAULT '',
        user_answer    TEXT NOT NULL DEFAULT '',
        correct_answer TEXT NOT NULL DEFAULT '',
        is_correct     BOOLEAN NOT NULL,
        keywords       JSONB NOT NULL DEFAULT '[]',
        excerpt        TEXT NOT NULL DEFAULT '',
        explanation    TEXT NOT NULL DEFAULT '',
        location       TEXT NOT NULL DEFAULT '',
        mistake_type   TEXT,
        note           TEXT NOT NULL DEFAULT '',
        CONSTRAINT english_study4_answers_attempt_number_key UNIQUE (attempt_id, number)
      )
    `,
    sql`ALTER TABLE english_study4_attempts ADD COLUMN IF NOT EXISTS kind TEXT`,
    sql`ALTER TABLE english_study4_attempts ADD COLUMN IF NOT EXISTS source TEXT NOT NULL DEFAULT 'study4'`,
    sql`ALTER TABLE english_study4_attempts ADD COLUMN IF NOT EXISTS external_id TEXT`,
    sql`ALTER TABLE english_study4_attempts ADD COLUMN IF NOT EXISTS test_key TEXT`,
    sql`UPDATE english_study4_attempts SET external_id = result_id::text WHERE external_id IS NULL`,
    sql`UPDATE english_study4_attempts SET test_key = test_id::text WHERE test_key IS NULL`,
    sql`ALTER TABLE english_study4_attempts ALTER COLUMN result_id DROP NOT NULL`,
    sql`ALTER TABLE english_study4_attempts ALTER COLUMN test_id DROP NOT NULL`,
    sql`
      CREATE UNIQUE INDEX IF NOT EXISTS english_study4_attempts_source_external_key
      ON english_study4_attempts (user_id, source, external_id)
    `,
    sql`UPDATE english_study4_answers SET mistake_type = NULL WHERE mistake_type = 'distractor'`,
    sql`
      CREATE TABLE IF NOT EXISTS english_study4_mistake_types (
        user_id    INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        skill      TEXT NOT NULL,
        id         TEXT NOT NULL,
        name       TEXT NOT NULL,
        sort_order INT NOT NULL DEFAULT 0,
        PRIMARY KEY (user_id, skill, id)
      )
    `,
    sql`ALTER TABLE english_study4_attempts ADD COLUMN IF NOT EXISTS manual BOOLEAN NOT NULL DEFAULT false`,
    sql`ALTER TABLE english_study4_attempts ADD COLUMN IF NOT EXISTS source_label TEXT NOT NULL DEFAULT ''`,
    sql`ALTER TABLE english_study4_answers ADD COLUMN IF NOT EXISTS position INT`,
    sql`
      UPDATE english_study4_answers ans SET position = r.rn
      FROM (
        SELECT x.id, ROW_NUMBER() OVER (PARTITION BY x.attempt_id ORDER BY x.number)::int AS rn
        FROM english_study4_answers x JOIN english_study4_attempts a ON a.id = x.attempt_id
        WHERE a.manual AND x.position IS NULL
      ) r
      WHERE ans.id = r.id
    `,
  ]);
});

export async function saveAttempt(userId: number, attempt: Study4ParsedAttempt): Promise<number> {
  const [row] = await sql`
    INSERT INTO english_study4_attempts
      (user_id, source, external_id, test_key, result_id, test_id, title, url, skill, score, total, band, duration, taken_at, kind)
    VALUES
      (${userId}, ${attempt.source}, ${attempt.externalId}, ${attempt.testKey}, ${attempt.resultId}, ${attempt.testId},
       ${attempt.title}, ${attempt.url}, ${attempt.skill}, ${attempt.score}, ${attempt.total}, ${attempt.band},
       ${attempt.duration}, ${attempt.takenAt}, ${attempt.kind})
    ON CONFLICT (user_id, source, external_id) DO UPDATE SET
      test_key = EXCLUDED.test_key, title = EXCLUDED.title, url = EXCLUDED.url, skill = EXCLUDED.skill,
      score = EXCLUDED.score, total = EXCLUDED.total, band = EXCLUDED.band, duration = EXCLUDED.duration,
      taken_at = EXCLUDED.taken_at, kind = EXCLUDED.kind, imported_at = NOW()
    RETURNING id
  `;
  const attemptId = row.id as number;
  const qs = attempt.questions;
  await sql`
    INSERT INTO english_study4_answers
      (attempt_id, number, part, qtype, question, user_answer, correct_answer, is_correct,
       keywords, excerpt, explanation, location, mistake_type)
    SELECT ${attemptId}, n, p, t, q, ua, ca, ok, kw::jsonb, ex, expl, loc, mt
    FROM unnest(
      ${qs.map((q) => q.number)}::int[],
      ${qs.map((q) => q.part)}::int[],
      ${qs.map((q) => q.qtype)}::text[],
      ${qs.map((q) => q.question)}::text[],
      ${qs.map((q) => q.userAnswer)}::text[],
      ${qs.map((q) => q.correctAnswer)}::text[],
      ${qs.map((q) => q.isCorrect)}::boolean[],
      ${qs.map((q) => JSON.stringify(q.keywords))}::text[],
      ${qs.map((q) => q.excerpt)}::text[],
      ${qs.map((q) => q.explanation)}::text[],
      ${qs.map((q) => q.location)}::text[],
      ${qs.map(() => null)}::text[]
    ) AS x(n, p, t, q, ua, ca, ok, kw, ex, expl, loc, mt)
    ON CONFLICT (attempt_id, number) DO UPDATE SET
      part = EXCLUDED.part, qtype = EXCLUDED.qtype, question = EXCLUDED.question,
      user_answer = EXCLUDED.user_answer, correct_answer = EXCLUDED.correct_answer,
      is_correct = EXCLUDED.is_correct, keywords = EXCLUDED.keywords, excerpt = EXCLUDED.excerpt,
      explanation = EXCLUDED.explanation, location = EXCLUDED.location,
      mistake_type = COALESCE(english_study4_answers.mistake_type, EXCLUDED.mistake_type)
  `;
  return attemptId;
}

export async function getOverview(userId: number): Promise<Omit<Study4Overview, "bridge" | "mistakeTypes">> {
  const [attemptRows, wrongRows, statRows, partRows] = await sql.transaction([
    sql`
      SELECT id, source, external_id, test_key, title, url, skill, score, total, band, duration,
             to_char(taken_at, 'YYYY-MM-DD') AS taken_at, kind, imported_at, manual, source_label
      FROM english_study4_attempts WHERE user_id = ${userId}
      ORDER BY COALESCE(taken_at, imported_at::date), imported_at
    `,
    sql`
      SELECT ans.* FROM english_study4_answers ans
      JOIN english_study4_attempts a ON a.id = ans.attempt_id
      WHERE a.user_id = ${userId} AND NOT ans.is_correct
      ORDER BY COALESCE(a.taken_at, a.imported_at::date) DESC, a.id DESC, ans.position, ans.number
    `,
    sql`
      SELECT ans.attempt_id, ans.qtype, COUNT(*)::int AS total, COUNT(*) FILTER (WHERE NOT ans.is_correct)::int AS wrong
      FROM english_study4_answers ans
      JOIN english_study4_attempts a ON a.id = ans.attempt_id
      WHERE a.user_id = ${userId}
      GROUP BY ans.attempt_id, ans.qtype
    `,
    sql`
      SELECT ans.attempt_id, ans.part, COUNT(*) FILTER (WHERE ans.is_correct)::int AS correct, COUNT(*)::int AS total
      FROM english_study4_answers ans
      JOIN english_study4_attempts a ON a.id = ans.attempt_id
      WHERE a.user_id = ${userId}
      GROUP BY ans.attempt_id, ans.part
    `,
  ]);

  return {
    attempts: attemptRows.map((r) => ({
      id: r.id as number,
      source: r.source as Study4AttemptSource,
      manual: r.manual as boolean,
      sourceLabel: r.source_label as string,
      externalId: r.external_id as string,
      testKey: r.test_key as string,
      title: r.title as string,
      url: r.url as string,
      skill: r.skill as Study4Attempt["skill"],
      score: r.score as number,
      total: r.total as number,
      band: (r.band as number | null) ?? null,
      duration: (r.duration as string | null) ?? null,
      takenAt: (r.taken_at as string | null) ?? null,
      kind: (r.kind as string | null) ?? null,
      importedAt: new Date(r.imported_at as string).toISOString(),
    })),
    wrong: wrongRows.map((r) => ({
      id: r.id as number,
      attemptId: r.attempt_id as number,
      number: r.number as number,
      position: (r.position as number | null) ?? null,
      part: r.part as number,
      qtype: r.qtype as string,
      question: r.question as string,
      userAnswer: r.user_answer as string,
      correctAnswer: r.correct_answer as string,
      isCorrect: false,
      keywords: r.keywords as Study4WrongAnswer["keywords"],
      excerpt: r.excerpt as string,
      explanation: r.explanation as string,
      location: r.location as string,
      mistakeType: (r.mistake_type as Study4MistakeType | null) ?? null,
      note: r.note as string,
    })),
    typeStats: statRows.map((r) => ({
      attemptId: r.attempt_id as number,
      qtype: r.qtype as string,
      total: r.total as number,
      wrong: r.wrong as number,
    })),
    partScores: partRows.map((r) => ({
      attemptId: r.attempt_id as number,
      part: r.part as number,
      correct: r.correct as number,
      total: r.total as number,
    })),
  };
}

export async function createManualAttempt(
  userId: number,
  input: { skill: Study4Skill; title: string; url: string; sourceLabel: string; wrongCount: number; takenAt: string; band: number | null },
): Promise<number> {
  const externalId = `manual-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  const [row] = await sql`
    WITH a AS (
      INSERT INTO english_study4_attempts
        (user_id, source, external_id, test_key, title, url, skill, score, total, band, taken_at, manual, source_label)
      VALUES
        (${userId}, 'manual', ${externalId}, ${externalId}, ${input.title}, ${input.url}, ${input.skill},
         ${MANUAL_TEST_TOTAL - input.wrongCount}, ${MANUAL_TEST_TOTAL}, ${input.band}, ${input.takenAt}::date, true, ${input.sourceLabel})
      RETURNING id
    ), answers AS (
      INSERT INTO english_study4_answers (attempt_id, number, position, part, qtype, is_correct)
      SELECT a.id, n - ${input.wrongCount}::int - 1, n, 1, '', false
      FROM a, generate_series(1, ${input.wrongCount}::int) AS n
    )
    SELECT id FROM a
  `;
  return row.id as number;
}

export async function updateManualAttempt(
  userId: number,
  attemptId: number,
  patch: { title?: string; url?: string; sourceLabel?: string; wrongCount?: number; skill?: Study4Skill },
): Promise<boolean> {
  let wrong = patch.wrongCount ?? null;
  if (wrong === null && patch.skill) {
    // Changing the skill alone still has to recompute the band from the current score.
    const cur = await sql`SELECT score FROM english_study4_attempts WHERE id = ${attemptId} AND user_id = ${userId} AND manual`;
    if (cur.length === 0) return false;
    wrong = MANUAL_TEST_TOTAL - Number(cur[0].score);
  }
  const band = (skill: Study4Skill) => (wrong === null ? null : bandFromScore(skill, MANUAL_TEST_TOTAL - wrong, MANUAL_TEST_TOTAL));
  const newSkill = patch.skill ?? null;
  const rows = await sql`
    WITH a AS (
      UPDATE english_study4_attempts SET
        skill = COALESCE(${newSkill}::text, skill),
        title = COALESCE(${patch.title ?? null}::text, title),
        url = COALESCE(${patch.url ?? null}::text, url),
        source_label = COALESCE(${patch.sourceLabel ?? null}::text, source_label),
        score = COALESCE(${MANUAL_TEST_TOTAL}::int - ${wrong}::int, score),
        band = CASE WHEN ${wrong}::int IS NULL THEN band
                    WHEN COALESCE(${newSkill}::text, skill) = 'reading' THEN ${band("reading")}::real
                    ELSE ${band("listening")}::real END
      WHERE id = ${attemptId} AND user_id = ${userId} AND manual
      RETURNING id
    ), cur AS (
      SELECT COUNT(*)::int AS n, LEAST(MIN(number), 0) AS lo, COALESCE(MAX(position), 0) AS hi
      FROM english_study4_answers WHERE attempt_id IN (SELECT id FROM a)
    ), del AS (
      DELETE FROM english_study4_answers WHERE id IN (
        SELECT id FROM english_study4_answers WHERE attempt_id IN (SELECT id FROM a)
        ORDER BY position DESC, number DESC LIMIT GREATEST((SELECT n FROM cur) - ${wrong}::int, 0)
      )
    ), ins AS (
      INSERT INTO english_study4_answers (attempt_id, number, position, part, qtype, is_correct)
      SELECT a.id, cur.lo - g, cur.hi + g, 1, '', false
      FROM a, cur, generate_series(1, ${wrong}::int - cur.n) AS g
    )
    SELECT id FROM a
  `;
  if (rows.length > 0 && patch.skill) {
    // Mistake types are per skill: drop the ones the new skill doesn't have.
    await sql`
      UPDATE english_study4_answers ans SET mistake_type = NULL
      WHERE ans.attempt_id = ${attemptId} AND ans.mistake_type IS NOT NULL
        AND NOT EXISTS (
          SELECT 1 FROM english_study4_mistake_types t
          WHERE t.user_id = ${userId} AND t.skill = ${patch.skill} AND t.id = ans.mistake_type
        )
    `;
  }
  return rows.length > 0;
}

export async function reorderManualAnswers(userId: number, attemptId: number, ids: number[]): Promise<boolean> {
  const rows = await sql`
    UPDATE english_study4_answers ans SET position = o.pos
    FROM unnest(${ids}::int[]) WITH ORDINALITY AS o(id, pos), english_study4_attempts a
    WHERE ans.id = o.id AND ans.attempt_id = ${attemptId} AND a.id = ans.attempt_id AND a.user_id = ${userId} AND a.manual
    RETURNING ans.id
  `;
  return rows.length === ids.length;
}

export async function updateAnswer(userId: number, answerId: number, patch: Study4AnswerPatch): Promise<boolean> {
  const mistakeType = patch.mistakeType ?? null;
  const manualOnly = STUDY4_MANUAL_ANSWER_FIELDS.some((f) => patch[f] !== undefined);
  const text = (v: string | undefined) => v ?? null;
  const rows = await sql`
    UPDATE english_study4_answers ans SET
      mistake_type = CASE WHEN ${patch.mistakeType !== undefined}::boolean THEN ${mistakeType}::text ELSE ans.mistake_type END,
      note = COALESCE(${text(patch.note)}::text, ans.note),
      number = COALESCE(${patch.number ?? null}::int, ans.number),
      part = COALESCE(${patch.part ?? null}::int, ans.part),
      qtype = COALESCE(${text(patch.qtype)}::text, ans.qtype),
      question = COALESCE(${text(patch.question)}::text, ans.question),
      user_answer = COALESCE(${text(patch.userAnswer)}::text, ans.user_answer),
      correct_answer = COALESCE(${text(patch.correctAnswer)}::text, ans.correct_answer),
      location = COALESCE(${text(patch.location)}::text, ans.location),
      keywords = COALESCE(${patch.keywords ? JSON.stringify(patch.keywords) : null}::jsonb, ans.keywords),
      excerpt = COALESCE(${text(patch.excerpt)}::text, ans.excerpt),
      explanation = COALESCE(${text(patch.explanation)}::text, ans.explanation)
    FROM english_study4_attempts a
    WHERE ans.id = ${answerId} AND a.id = ans.attempt_id AND a.user_id = ${userId}
      AND (a.manual OR NOT ${manualOnly}::boolean)
      AND (
        ${mistakeType}::text IS NULL
        OR EXISTS (
          SELECT 1 FROM english_study4_mistake_types mt
          WHERE mt.user_id = ${userId} AND mt.skill = a.skill AND mt.id = ${mistakeType}::text
        )
      )
    RETURNING ans.id
  `;
  return rows.length > 0;
}

export async function getImportedIds(userId: number, source: Study4Source): Promise<Set<string>> {
  const rows = await sql`SELECT external_id FROM english_study4_attempts WHERE user_id = ${userId} AND source = ${source}`;
  return new Set(rows.map((r) => r.external_id as string));
}

export async function deleteAttempt(userId: number, attemptId: number): Promise<void> {
  await sql`DELETE FROM english_study4_attempts WHERE id = ${attemptId} AND user_id = ${userId}`;
}

const DEFAULT_NAMES = viMessages.English.Study4.mistakes as Record<string, string>;

export async function ensureMistakeTypes(userId: number): Promise<void> {
  const rows = await sql`SELECT DISTINCT skill FROM english_study4_mistake_types WHERE user_id = ${userId}`;
  const seeded = new Set(rows.map((r) => r.skill as string));
  for (const skill of Object.keys(STUDY4_DEFAULT_MISTAKE_TYPES) as Study4Skill[]) {
    if (seeded.has(skill)) continue;
    const ids = [...STUDY4_DEFAULT_MISTAKE_TYPES[skill]];
    await sql`
      INSERT INTO english_study4_mistake_types (user_id, skill, id, name, sort_order)
      SELECT ${userId}, ${skill}, id, name, ord::int
      FROM unnest(${ids}::text[], ${ids.map((id) => DEFAULT_NAMES[id] ?? id)}::text[]) WITH ORDINALITY AS x(id, name, ord)
      ON CONFLICT DO NOTHING
    `;
  }
}

export async function getMistakeTypes(userId: number): Promise<Study4MistakeTypeDef[]> {
  const rows = await sql`
    SELECT mt.skill, mt.id, mt.name, mt.sort_order,
      (SELECT COUNT(*)::int FROM english_study4_answers ans
        JOIN english_study4_attempts a ON a.id = ans.attempt_id
        WHERE a.user_id = mt.user_id AND a.skill = mt.skill AND ans.mistake_type = mt.id) AS usage
    FROM english_study4_mistake_types mt
    WHERE mt.user_id = ${userId}
    ORDER BY mt.skill, mt.sort_order, mt.name
  `;
  return rows.map((r) => ({
    skill: r.skill as Study4Skill,
    id: r.id as string,
    name: r.name as string,
    sortOrder: r.sort_order as number,
    usage: r.usage as number,
  }));
}

export async function saveMistakeTypes(userId: number, lists: Partial<Record<Study4Skill, { id?: string; name: string }[]>>): Promise<void> {
  const stamp = `c${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  const queries = Object.entries(lists).flatMap(([skill, items]) => {
    const ids = items!.map((item, i) => item.id || `${stamp}${i}`);
    const names = items!.map((i) => i.name);
    return [
      sql`
        UPDATE english_study4_answers ans SET mistake_type = NULL
        FROM english_study4_attempts a
        WHERE a.id = ans.attempt_id AND a.user_id = ${userId} AND a.skill = ${skill}
          AND ans.mistake_type IS NOT NULL AND NOT (ans.mistake_type = ANY(${ids}::text[]))
      `,
      sql`
        DELETE FROM english_study4_mistake_types
        WHERE user_id = ${userId} AND skill = ${skill} AND NOT (id = ANY(${ids}::text[]))
      `,
      sql`
        INSERT INTO english_study4_mistake_types (user_id, skill, id, name, sort_order)
        SELECT ${userId}, ${skill}, x.id, x.name, x.ord::int
        FROM unnest(${ids}::text[], ${names}::text[]) WITH ORDINALITY AS x(id, name, ord)
        ON CONFLICT (user_id, skill, id) DO UPDATE SET name = EXCLUDED.name, sort_order = EXCLUDED.sort_order
      `,
    ];
  });
  if (queries.length) await sql.transaction(queries);
}
