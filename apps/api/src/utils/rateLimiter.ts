import type { Redis } from 'ioredis';

export class FixedWindowLimiter {
  private memory = new Map<string, { count: number; resetAt: number }>();

  constructor(private redis: Redis | null) {}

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
    const existing = this.memory.get(key);
    if (!existing || existing.resetAt <= now) {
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
