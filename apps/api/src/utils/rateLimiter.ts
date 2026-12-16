import type { Redis } from 'ioredis';

const MAX_MEMORY_KEYS = 10_000;
const PRUNE_INTERVAL_MS = 60_000;

export class FixedWindowLimiter {
  private memory = new Map<string, { count: number; resetAt: number }>();
  private lastPrunedAt = Date.now();

  constructor(private redis: Redis | null) {}

  private pruneExpired(now: number): void {
    this.lastPrunedAt = now;
    for (const [k, entry] of this.memory) {
      if (entry.resetAt <= now) {
        this.memory.delete(k);
      }
    }
  }

  async consume(
    key: string,
    max: number,
    windowSec: number
  ): Promise<{ allowed: boolean; retryAfterSec: number }> {
    if (this.redis) {
      try {
        const count = await this.redis.incr(key);
        if (count === 1) {
          await this.redis.expire(key, windowSec);
        }
        if (count > max) {
          const ttl = await this.redis.ttl(key);
          return { allowed: false, retryAfterSec: ttl > 0 ? ttl : windowSec };
        }
        return { allowed: true, retryAfterSec: 0 };
      } catch {
        // Fall through to in-memory limiter if Redis hiccups
      }
    }

    const now = Date.now();
    if (now - this.lastPrunedAt >= PRUNE_INTERVAL_MS) {
      this.pruneExpired(now);
    }

    const existing = this.memory.get(key);
    if (!existing || existing.resetAt <= now) {
      if (existing) {
        this.memory.delete(key);
      } else if (this.memory.size >= MAX_MEMORY_KEYS) {
        this.pruneExpired(now);
        while (this.memory.size >= MAX_MEMORY_KEYS) {
          const oldestKey = this.memory.keys().next().value;
          if (oldestKey === undefined) break;
          this.memory.delete(oldestKey);
        }
      }
      this.memory.set(key, { count: 1, resetAt: now + windowSec * 1000 });
      return { allowed: true, retryAfterSec: 0 };
    }

    existing.count += 1;
    if (existing.count > max) {
      return {
        allowed: false,
        retryAfterSec: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)),
      };
    }
    return { allowed: true, retryAfterSec: 0 };
  }
}
