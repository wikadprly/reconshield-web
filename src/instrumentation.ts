/**
 * Next.js instrumentation hook (stable in Next 16). Automatic mitigation now
 * runs in `reconshield-ml/pipeline/responder.py` (A2). The old in-process worker
 * is kept only as an explicit rollback switch via
 * RECONSHIELD_ENABLE_LEGACY_WORKER="true".
 */
export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  if (process.env.NEXT_PHASE === "phase-production-build") return;

  const { env } = await import("@/lib/env");
  if (!env.legacyWorkerEnabled()) return;

  const { startTarpitWorker } = await import("@/services/tarpit-worker");
  startTarpitWorker();
}
