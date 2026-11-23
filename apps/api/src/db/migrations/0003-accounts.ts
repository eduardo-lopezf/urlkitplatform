/**
 * Accounts (006, data-model.md): one account per organization, its sessions and the one-time
 * challenges of signing in and changing the address. `accounts.email` is the only personal datum of
 * the product; a challenge holds an address for 15 minutes at most. Secrets are stored only as
 * SHA-256 hashes, and there are no passwords. `down` drops only these three tables.
 */
import { sql, type Kysely } from 'kysely';

export async function up(db: Kysely<unknown>): Promise<void> {
  await db.schema
    .createTable('accounts')
    .addColumn('id', 'uuid', (c) => c.primaryKey().defaultTo(sql`gen_random_uuid()`))
    .addColumn('email', 'text', (c) =>
      c
        .notNull()
        .unique()
        .check(sql`char_length(email) BETWEEN 3 AND 254`),
    )
    .addColumn('organization_id', 'uuid', (c) =>
      c.notNull().unique().references('organizations.id'),
    )
    .addColumn('created_at', 'timestamptz', (c) => c.notNull().defaultTo(sql`now()`))
    .addColumn('last_active_at', 'timestamptz', (c) => c.notNull().defaultTo(sql`now()`))
    .addColumn('deletion_warned_at', 'timestamptz')
    .execute();

  await db.schema
    .createTable('account_sessions')
    .addColumn('id', 'text', (c) => c.primaryKey().check(sql`id ~ '^[0-9a-hjkmnp-tv-z]{12}$'`))
    .addColumn('account_id', 'uuid', (c) =>
      c.notNull().references('accounts.id').onDelete('cascade'),
    )
    .addColumn('secret_hash', 'bytea', (c) =>
      c.notNull().check(sql`octet_length(secret_hash) = 32`),
    )
    .addColumn('created_at', 'timestamptz', (c) => c.notNull().defaultTo(sql`now()`))
    .addColumn('last_used_at', 'timestamptz', (c) => c.notNull().defaultTo(sql`now()`))
    .execute();
  await db.schema
    .createIndex('account_sessions_account')
    .on('account_sessions')
    .column('account_id')
    .execute();

  await db.schema
    .createTable('sign_in_challenges')
    .addColumn('id', 'uuid', (c) => c.primaryKey().defaultTo(sql`gen_random_uuid()`))
    .addColumn('purpose', 'text', (c) =>
      c.notNull().check(sql`purpose IN ('sign-in', 'email-change')`),
    )
    .addColumn('email', 'text', (c) => c.notNull())
    .addColumn('account_id', 'uuid', (c) => c.references('accounts.id').onDelete('cascade'))
    .addColumn('code_hash', 'bytea', (c) => c.notNull().check(sql`octet_length(code_hash) = 32`))
    .addColumn('link_hash', 'bytea', (c) => c.check(sql`octet_length(link_hash) = 32`))
    .addColumn('failed_attempts', 'integer', (c) =>
      c
        .notNull()
        .defaultTo(0)
        .check(sql`failed_attempts BETWEEN 0 AND 5`),
    )
    .addColumn('created_at', 'timestamptz', (c) => c.notNull().defaultTo(sql`now()`))
    .addColumn('expires_at', 'timestamptz', (c) => c.notNull())
    // A sign-in has a link and no account; an address change has an account and no link.
    .addCheckConstraint(
      'sign_in_challenges_shape',
      sql`(purpose = 'sign-in' AND link_hash IS NOT NULL AND account_id IS NULL)
        OR (purpose = 'email-change' AND link_hash IS NULL AND account_id IS NOT NULL)`,
    )
    .execute();
  await db.schema
    .createIndex('sign_in_challenges_expires')
    .on('sign_in_challenges')
    .column('expires_at')
    .execute();
  await db.schema
    .createIndex('sign_in_challenges_link')
    .on('sign_in_challenges')
    .column('link_hash')
    .execute();
}

export async function down(db: Kysely<unknown>): Promise<void> {
  await db.schema.dropTable('sign_in_challenges').execute();
  await db.schema.dropTable('account_sessions').execute();
  await db.schema.dropTable('accounts').execute();
}
