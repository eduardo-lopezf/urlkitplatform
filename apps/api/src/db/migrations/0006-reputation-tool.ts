/**
 * URL Reputation (010) is the eleventh tool, but the CHECK of `batches.tool` (0002) and
 * `history_entries.tool` (0004) was written with ten, so both inserts failed: a batch of
 * reputation entries answered 503 `batch.unavailable`, and saving a reputation result to the
 * history would have failed the same way. Found in production (001/T113); the contract tests
 * never saw it because they use an in-memory store.
 *
 * The list stays literal, as in 0002 and 0004: an applied migration must not change meaning when
 * the code adds a tool. What keeps schema and registry in step is
 * `tests/integration/db.test.ts`, which drives both inserts from `TOOL_IDS`.
 *
 * `down` puts the ten-tool CHECK back, and fails if a `reputation` row already exists. That is
 * the point: reverting would make those rows invalid.
 */
import { sql, type Kysely } from 'kysely';

const ELEVEN = sql`('clean', 'parse', 'inspect', 'diff', 'explain', 'headers', 'metadata', 'tls', 'dns', 'security', 'reputation')`;
const TEN = sql`('clean', 'parse', 'inspect', 'diff', 'explain', 'headers', 'metadata', 'tls', 'dns', 'security')`;

export async function up(db: Kysely<unknown>): Promise<void> {
  await sql`ALTER TABLE batches DROP CONSTRAINT IF EXISTS batches_tool_check`.execute(db);
  await sql`ALTER TABLE batches ADD CONSTRAINT batches_tool_check CHECK (tool IN ${ELEVEN})`.execute(
    db,
  );
  await sql`ALTER TABLE history_entries DROP CONSTRAINT IF EXISTS history_entries_tool_check`.execute(
    db,
  );
  await sql`ALTER TABLE history_entries ADD CONSTRAINT history_entries_tool_check CHECK (tool IN ${ELEVEN})`.execute(
    db,
  );
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await sql`ALTER TABLE history_entries DROP CONSTRAINT IF EXISTS history_entries_tool_check`.execute(
    db,
  );
  await sql`ALTER TABLE history_entries ADD CONSTRAINT history_entries_tool_check CHECK (tool IN ${TEN})`.execute(
    db,
  );
  await sql`ALTER TABLE batches DROP CONSTRAINT IF EXISTS batches_tool_check`.execute(db);
  await sql`ALTER TABLE batches ADD CONSTRAINT batches_tool_check CHECK (tool IN ${TEN})`.execute(
    db,
  );
}
