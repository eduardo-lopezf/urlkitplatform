import { defineConfig } from 'vitest/config';

/**
 * `hookTimeout` matches `testTimeout`: the `beforeAll` of every PostgreSQL suite creates its own
 * database (`CREATE DATABASE`, which the server serializes against the other suites') and applies
 * every migration, so with 129 suites in parallel one suite's setup can take longer than the 10 s
 * Vitest gives hooks by default, even though its tests already had 30.
 */
export default defineConfig({
  test: { include: ['tests/**/*.test.ts'], testTimeout: 30_000, hookTimeout: 30_000 },
});
