/**
 * Bounded sliding-window rate limiter with automatic stale-bucket pruning
 * so long-running server processes never leak memory.
 */
export class SlidingWindowRateLimiter {
  private readonly buckets = new Map<string, number[]>();
  private readonly windowMs: number;
  private readonly maxKeys: number;

  constructor(windowMs = 60_000, maxKeys = 5_000) {
    this.windowMs = windowMs;
    this.maxKeys = maxKeys;
  }

  check(key: string, maxRequests: number, nowMs: number = Date.now()): boolean {
    const cutoff = nowMs - this.windowMs;
    const recent = (this.buckets.get(key) || []).filter((ts) => ts > cutoff);
    if (recent.length >= maxRequests) {
      this.buckets.set(key, recent);
      return false;
    }
    recent.push(nowMs);
    this.buckets.set(key, recent);

    if (this.buckets.size > this.maxKeys) {
      this.prune(nowMs);
    }
    return true;
  }

  prune(nowMs: number = Date.now()): number {
    const cutoff = nowMs - this.windowMs;
    let removed = 0;
    for (const [key, timestamps] of this.buckets.entries()) {
      const recent = timestamps.filter((ts) => ts > cutoff);
      if (recent.length === 0) {
        this.buckets.delete(key);
        removed++;
      } else {
        this.buckets.set(key, recent);
      }
    }
    return removed;
  }

  get size(): number {
    return this.buckets.size;
  }
}
