import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';

export const MAX_RSVP_LINES = 50;
export const MAX_RSVP_BYTES = 8192;
export const PLAN_TTL_SECONDS = 30 * 24 * 60 * 60;

export function createShortPlanId(): string {
  return `shaadi-${randomBytes(6).toString('hex')}`;
}

export function createEditToken(): string {
  return randomBytes(16).toString('hex');
}

export function hashEditToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export function verifyEditToken(
  providedToken: string | null | undefined,
  storedHash: string | null | undefined
): boolean {
  const clean = typeof providedToken === 'string' ? providedToken.trim() : '';
  if (!clean || !storedHash) return false;

  const candidateHex = hashEditToken(clean);
  if (candidateHex.length !== storedHash.length) return false;

  try {
    const a = Buffer.from(candidateHex, 'hex');
    const b = Buffer.from(storedHash, 'hex');
    if (a.length !== b.length || a.length === 0) return false;
    return timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

export function computeTtlSeconds(nowMs: number = Date.now()): number {
  return Math.floor(nowMs / 1000) + PLAN_TTL_SECONDS;
}

export function validateRsvpPayloadSize(
  rawText: string,
  entriesCount?: number
): { ok: true; linesCount: number; bytes: number } | { ok: false; error: string } {
  const bytes = Buffer.byteLength(rawText, 'utf8');
  if (bytes > MAX_RSVP_BYTES) {
    return {
      ok: false,
      error: `RSVP text exceeds ${MAX_RSVP_BYTES} byte limit (${bytes} bytes received).`,
    };
  }

  const lines = rawText
    .split(/\r?\n|;/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

  if (lines.length > MAX_RSVP_LINES) {
    return {
      ok: false,
      error: `RSVP text exceeds ${MAX_RSVP_LINES}-line limit (${lines.length} lines received).`,
    };
  }

  if (typeof entriesCount === 'number' && entriesCount > MAX_RSVP_LINES) {
    return {
      ok: false,
      error: `RSVP entries exceed ${MAX_RSVP_LINES}-entry limit (${entriesCount} received).`,
    };
  }

  return { ok: true, linesCount: lines.length, bytes };
}

export function getHeaderCaseInsensitive(
  headers: Record<string, string | undefined> | null | undefined,
  headerName: string
): string | undefined {
  if (!headers) return undefined;
  const target = headerName.toLowerCase();
  for (const [key, value] of Object.entries(headers)) {
    if (key.toLowerCase() === target && typeof value === 'string') {
      const trimmed = value.trim();
      if (trimmed) return trimmed;
    }
  }
  return undefined;
}
