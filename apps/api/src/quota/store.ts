/**
 * Counter storage. Valkey in production; memory for development and tests. Only counters with a
 * TTL are stored, keyed by pseudonym: no IP and no URL ever reaches the store.
 */
import type { Redis } from 'ioredis';

export interface QuotaStore {
  /** Adds `amount` (1 by default) to `key`, sets its TTL on first use, returns the new count. */
  increment(key: string, ttlSeconds: number, amount?: number): Promise<number>;
  /** Undoes `amount` (1 by default; 002/T072). Never goes below zero and never extends the TTL. */
  decrement?(key: string, amount?: number): Promise<void>;
  /** The current count, 0 if there is none; never creates a key (006, FR-031). */
  read?(key: string): Promise<number>;
}

export class MemoryStore implements QuotaStore {
  private readonly counters = new Map<string, { count: number; expiresAt: number }>();
  private readonly now: () => number;

  constructor(now: () => number = Date.now) {
    this.now = now;
  }

  async increment(key: string, ttlSeconds: number, amount = 1): Promise<number> {
    const now = this.now();
    const entry = this.counters.get(key);
    if (!entry || entry.expiresAt <= now) {
      this.counters.set(key, { count: amount, expiresAt: now + ttlSeconds * 1000 });
      if (this.counters.size > 100_000) this.sweep(now);
      return amount;
    }
    entry.count += amount;
    return entry.count;
  }

  async read(key: string): Promise<number> {
    const entry = this.counters.get(key);
    return entry && entry.expiresAt > this.now() ? entry.count : 0;
  }

  async decrement(key: string, amount = 1): Promise<void> {
    const entry = this.counters.get(key);
    if (entry && entry.expiresAt > this.now()) entry.count = Math.max(0, entry.count - amount);
  }

  private sweep(now: number): void {
    for (const [key, entry] of this.counters) if (entry.expiresAt <= now) this.counters.delete(key);
  }
}

export class RedisStore implements QuotaStore {
  private readonly redis: Redis;

  constructor(redis: Redis) {
    this.redis = redis;
  }

  async increment(key: string, ttlSeconds: number, amount = 1): Promise<number> {
    const result = await this.redis
      .multi()
      .incrby(key, amount)
      .expire(key, Math.max(1, Math.ceil(ttlSeconds)), 'NX')
      .exec();
    const count = result?.[0]?.[1];
    if (typeof count !== 'number') throw new Error('quota store: unexpected Valkey reply');
    return count;
  }

  async read(key: string): Promise<number> {
    return Number((await this.redis.get(key)) ?? 0);
  }

  /**
   * DECRBY only if the key still exists and is positive, so it never creates a key without TTL,
   * and never below zero.
   */
  async decrement(key: string, amount = 1): Promise<void> {
    await this.redis.eval(
      "local v = tonumber(redis.call('GET', KEYS[1]) or '0') if v > 0 then return redis.call('DECRBY', KEYS[1], math.min(v, tonumber(ARGV[1]))) end return 0",
      1,
      key,
      String(amount),
    );
  }
}
