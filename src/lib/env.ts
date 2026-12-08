import "server-only";

function read(name: string): string | undefined {
  const value = process.env[name];
  return value && value.trim() !== "" ? value : undefined;
}

/**
 * Central, server-only access to configuration. Secrets are read lazily so the
 * module can be imported during build without throwing, and nothing here is ever
 * exposed to the client bundle.
 */
export const env = {
  databaseUrl: () => read("DATABASE_URL"),
  pythonMlApiUrl: () => read("PYTHON_ML_API_URL"),
  mikrotikApiUrl: () => read("MIKROTIK_API_URL"),
  mikrotikApiPort: () => read("MIKROTIK_API_PORT"),
  mikrotikUsername: () => read("MIKROTIK_USERNAME"),
  mikrotikPassword: () => read("MIKROTIK_PASSWORD"),
  /** Mock data is opt-out: it is used unless explicitly disabled. */
  useMockData: () => read("RECONSHIELD_USE_MOCK_DATA") !== "false",
  /** HMAC secret for the admin session token. Server-only; required to sign in. */
  authSecret: () => read("AUTH_SECRET"),
  /** Session lifetime in hours; 48 by default, clamped to [1, 168]. */
  authSessionTtlHours: () => {
    const parsed = Number(read("AUTH_SESSION_TTL_HOURS") ?? "48");
    if (!Number.isFinite(parsed) || parsed <= 0) return 48;
    return Math.min(Math.max(parsed, 1), 168);
  },
  /**
   * Mark the session cookie `Secure`. Off by default because the lab runs plain
   * HTTP on a LAN address (a Secure cookie would silently never be stored). Turn
   * on only when the console is served over HTTPS.
   */
  authCookieSecure: () => read("AUTH_COOKIE_SECURE") === "true",
  /**
   * Router writes are opt-in. Even with RouterOS configured, nothing is written
   * to the device unless this is exactly "true".
   */
  routerWritesEnabled: () => read("RECONSHIELD_ENABLE_ROUTER_WRITES") === "true",
  maxRouterWritesPerMinute: () => {
    const parsed = Number(read("RECONSHIELD_MAX_ROUTER_WRITES_PER_MINUTE") ?? "5");
    return Number.isFinite(parsed) && parsed > 0 ? Math.min(parsed, 30) : 5;
  },
  /** CIDRs that must never be tarpitted (admin workstation, monitoring host). */
  protectedNetworks: () => read("RECONSHIELD_PROTECTED_NETWORKS") ?? "",
  /**
   * A2 moves the automatic executor to `reconshield-ml/pipeline/responder.py`.
   * The old web worker remains only as an explicit rollback switch.
   */
  legacyWorkerEnabled: () => read("RECONSHIELD_ENABLE_LEGACY_WORKER") === "true",
  workerIntervalMs: () => {
    const parsed = Number(read("RECONSHIELD_WORKER_INTERVAL_MS") ?? "10000");
    if (!Number.isFinite(parsed) || parsed <= 0) return 10_000;
    return Math.min(Math.max(parsed, 2_000), 300_000);
  },
};
