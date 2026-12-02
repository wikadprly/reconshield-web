import type { MitigationMode } from "@/types/security";

/**
 * Pure eligibility check run before any router write. Mirrors the policy engine
 * in docs/flow-web-dan-tugas-admin.md §3.2: only reconnaissance flows, above the
 * confidence threshold (unless an administrator approved that detection), and
 * within the configured cap on active entries.
 */
export interface TarpitGuardInput {
  mode: MitigationMode;
  classification: string;
  confidence: number;
  confidenceThreshold: number;
  activeCount: number;
  maxActiveEntries: number;
  /** Source IP being mitigated; used for the protected-network check. */
  sourceIp?: string;
  /** CIDR or single-address entries that must never be tarpitted. */
  protectedNetworks?: string[];
  /** True when an administrator approved this specific detection. */
  viaApproval?: boolean;
}

export type TarpitGuardResult = { allowed: true } | { allowed: false; reason: string };

function ipv4ToInt(ip: string): number | null {
  const parts = ip.trim().split(".");
  if (parts.length !== 4) return null;
  let value = 0;
  for (const part of parts) {
    if (!/^\d+$/.test(part)) return null;
    const octet = Number(part);
    if (octet < 0 || octet > 255) return null;
    value = ((value << 8) | octet) >>> 0;
  }
  return value >>> 0;
}

function matchesNetwork(ip: string, entry: string): boolean {
  const trimmed = entry.trim();
  if (!trimmed) return false;
  const slash = trimmed.indexOf("/");
  if (slash === -1) return ip === trimmed;

  const base = ipv4ToInt(trimmed.slice(0, slash));
  const bits = Number(trimmed.slice(slash + 1));
  const address = ipv4ToInt(ip);
  if (base === null || address === null || !Number.isInteger(bits) || bits < 0 || bits > 32) {
    return false;
  }
  const mask = bits === 0 ? 0 : (0xffffffff << (32 - bits)) >>> 0;
  return (address & mask) === (base & mask);
}

export function parseProtectedNetworks(raw: string | undefined): string[] {
  return (raw ?? "")
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean);
}

export function isProtectedIp(ip: string | undefined, networks: string[] = []): boolean {
  if (!ip) return false;
  return networks.some((network) => matchesNetwork(ip, network));
}

export function evaluateTarpitGuard(input: TarpitGuardInput): TarpitGuardResult {
  if (input.classification !== "Reconnaissance") {
    return { allowed: false, reason: "Klasifikasi bukan Reconnaissance." };
  }
  if (isProtectedIp(input.sourceIp, input.protectedNetworks)) {
    return { allowed: false, reason: `IP sumber ${input.sourceIp} termasuk protected network.` };
  }
  if (input.mode === "Manual" && !input.viaApproval) {
    return { allowed: false, reason: "Mode Manual: mitigasi memerlukan persetujuan admin." };
  }
  if (!input.viaApproval && input.confidence < input.confidenceThreshold) {
    return {
      allowed: false,
      reason: `Keyakinan ${input.confidence}% di bawah ambang ${input.confidenceThreshold}%.`,
    };
  }
  if (input.activeCount >= input.maxActiveEntries) {
    return {
      allowed: false,
      reason: `Batas entri aktif tercapai (${input.activeCount}/${input.maxActiveEntries}).`,
    };
  }
  return { allowed: true };
}
