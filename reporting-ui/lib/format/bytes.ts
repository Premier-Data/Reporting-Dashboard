import { GB } from "@/lib/r2/folderTree";

const MB = 1000 ** 2;

/**
 * Decimal file size label (1 GB = 1000^3 bytes, 1 MB = 1000^2 bytes), matching
 * Cloudflare. Callers handle <= 0 / unknown sentinels themselves.
 */
export function formatFileSize(bytes: number): string {
  if (bytes >= GB) return `${(bytes / GB).toFixed(2)} GB`;
  return `${(bytes / MB).toFixed(0)} MB`;
}

/**
 * The download agent reports `downloadSpeedMbps` as MiB/s
 * (downloadedBytes / 1024 / 1024 / seconds). Converting back to bytes per
 * second must stay binary, otherwise ETAs are ~4.9% too long.
 */
export const AGENT_SPEED_UNIT_BYTES = 1024 * 1024;

export function speedToBytesPerSec(agentSpeed: number): number {
  return agentSpeed * AGENT_SPEED_UNIT_BYTES;
}

/** Seconds remaining for `remainingBytes` at the agent-reported speed. */
export function etaSeconds(remainingBytes: number, agentSpeed: number): number {
  return agentSpeed > 0 ? remainingBytes / speedToBytesPerSec(agentSpeed) : 0;
}
