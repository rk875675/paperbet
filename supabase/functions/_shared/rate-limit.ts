// Fixed-window rate limiter backed by Upstash Redis REST API.
// Fails open if Redis is unreachable (better UX for a paper-trading app).

export type RateCategory = "read" | "write" | "auth";

type WindowConfig = { limit: number; windowSeconds: number };

const IP_LIMITS: Record<RateCategory, WindowConfig> = {
  read:  { limit: 60,  windowSeconds: 60 },
  write: { limit: 20,  windowSeconds: 60 },
  auth:  { limit: 10,  windowSeconds: 60 },
};

const USER_LIMITS: Record<"read" | "write", WindowConfig> = {
  read:  { limit: 120, windowSeconds: 60 },
  write: { limit: 30,  windowSeconds: 60 },
};

export const WALLET_LIMITS: Record<string, WindowConfig> = {
  dailyClaim:     { limit: 3,  windowSeconds: 60 },
  rewardedCredit: { limit: 10, windowSeconds: 60 },
};

export type RateLimitResult =
  | { allowed: true }
  | { allowed: false; retryAfter: number };

// ---------------------------------------------------------------------------
// Redis REST helpers
// ---------------------------------------------------------------------------

async function pipeline(
  commands: string[][],
): Promise<{ result: number }[]> {
  const url = Deno.env.get("UPSTASH_REDIS_REST_URL");
  const token = Deno.env.get("UPSTASH_REDIS_REST_TOKEN");
  if (!url || !token) throw new Error("Upstash Redis not configured");

  const res = await fetch(`${url}/pipeline`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(commands),
  });

  if (!res.ok) {
    throw new Error(`Upstash error ${res.status}`);
  }

  return (await res.json()) as { result: number }[];
}

async function checkWindow(
  key: string,
  cfg: WindowConfig,
): Promise<RateLimitResult> {
  const windowMs = cfg.windowSeconds * 1000;
  const windowId = Math.floor(Date.now() / windowMs);
  const fullKey = `${key}:${windowId}`;

  const results = await pipeline([
    ["INCR", fullKey],
    ["PEXPIRE", fullKey, String(windowMs)],
  ]);

  const count = results[0].result;
  if (count > cfg.limit) {
    const windowEnd = (windowId + 1) * windowMs;
    const retryAfter = Math.max(Math.ceil((windowEnd - Date.now()) / 1000), 1);
    return { allowed: false, retryAfter };
  }

  return { allowed: true };
}

// ---------------------------------------------------------------------------
// Public API — call these from handler.ts in the right order
// ---------------------------------------------------------------------------

/** Check IP-based limit. Call BEFORE auth so unauthenticated floods are blocked early. */
export async function checkIpRateLimit(
  category: RateCategory,
  ip: string,
): Promise<RateLimitResult> {
  try {
    return await checkWindow(`rl:${category}:ip:${ip}`, IP_LIMITS[category]);
  } catch (err) {
    console.error("IP rate-limit check failed, allowing request:", err);
    return { allowed: true };
  }
}

/** Check user-based limit + optional wallet sub-limit. Call AFTER auth. */
export async function checkUserRateLimit(
  category: RateCategory,
  userId: string,
  walletEndpoint?: string,
): Promise<RateLimitResult> {
  try {
    if (category !== "auth") {
      const userCfg = USER_LIMITS[category as "read" | "write"];
      const r = await checkWindow(`rl:${category}:user:${userId}`, userCfg);
      if (!r.allowed) return r;
    }

    if (walletEndpoint && WALLET_LIMITS[walletEndpoint]) {
      return await checkWindow(
        `rl:wallet:${walletEndpoint}:user:${userId}`,
        WALLET_LIMITS[walletEndpoint],
      );
    }

    return { allowed: true };
  } catch (err) {
    console.error("User rate-limit check failed, allowing request:", err);
    return { allowed: true };
  }
}
