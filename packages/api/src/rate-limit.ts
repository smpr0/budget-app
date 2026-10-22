/**
 * A sliding-window counter: at most `max` calls per `windowMs` for each key. It lives in this server process's memory,
 * so on serverless hosting each instance counts separately and a restart forgets everything. That is fine for slowing
 * down an accidental loop or a runaway client on expensive calls; it is not a defence against a determined attacker
 * (a shared store such as Redis would be, and is a later step). Sign-in and sign-up have their own limiter in Better Auth.
 */
export function createRateLimiter(now: () => number = Date.now) {
  const calls = new Map<string, number[]>();
  let sinceCleanup = 0;

  return {
    /** Records a call and says whether it is allowed. When it isn't, `retryAfterMs` is how long until it will be. */
    check(key: string, limit: { max: number; windowMs: number }): { allowed: boolean; retryAfterMs: number } {
      const time = now();
      const recent = (calls.get(key) ?? []).filter((t) => t > time - limit.windowMs);

      if (recent.length >= limit.max) {
        calls.set(key, recent);
        return { allowed: false, retryAfterMs: Math.max(1, recent[0]! + limit.windowMs - time) };
      }
      recent.push(time);
      calls.set(key, recent);

      // Forget keys that have gone quiet so the map doesn't grow without bound.
      if (++sinceCleanup >= 1000) {
        sinceCleanup = 0;
        for (const [k, times] of calls) if (times[times.length - 1]! <= time - limit.windowMs) calls.delete(k);
      }
      return { allowed: true, retryAfterMs: 0 };
    },
  };
}

export const apiLimiter = createRateLimiter();
