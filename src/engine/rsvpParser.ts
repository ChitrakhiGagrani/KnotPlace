import { GuestGroup, GuestSide, GuestTag } from '../types/guests';

export interface ParsedRsvpEntry {
  tempId: string;
  rawLine: string;
  name: string;
  side: GuestSide;
  headcount: number;
  tagCounts: Partial<Record<GuestTag, number>>;
  tags: GuestTag[];
  rivalryTerms: string[];
  separateFromGroupIds: string[];
  separateFromTempIds: string[];
  matchedRivalNames: string[];
}

const STOP_WORDS = new Set([
  'family',
  'clan',
  'group',
  'party',
  'uncle',
  'aunt',
  'aunty',
  'ji',
  'side',
  'from',
  'with',
  'the',
  'of',
  'and',
  'guests',
  'members',
]);

function normalizeTokens(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 2 && !STOP_WORDS.has(w));
}

function fuzzyMatchName(term: string, candidateName: string): boolean {
  const cleanTerm = term.toLowerCase().trim();
  const cleanCand = candidateName.toLowerCase().trim();
  if (!cleanTerm || !cleanCand) return false;
  if (cleanCand.includes(cleanTerm) || cleanTerm.includes(cleanCand)) return true;

  const termTokens = normalizeTokens(cleanTerm);
  const candTokens = new Set(normalizeTokens(cleanCand));
  if (termTokens.length === 0 || candTokens.size === 0) return false;
  return termTokens.some((t) => candTokens.has(t));
}

function extractLeadingCount(clause: string, keywordPattern: RegExp): { matched: boolean; count: number | null } {
  const globalRe = new RegExp(
    `(?:(\\d+)\\s+(?:[a-z]+\\s+){0,2})?(?:${keywordPattern.source})`,
    'gi'
  );
  let matched = false;
  let explicitTotal = 0;
  let sawExplicit = false;

  let m: RegExpExecArray | null;
  while ((m = globalRe.exec(clause)) !== null) {
    matched = true;
    if (m[1]) {
      explicitTotal += parseInt(m[1], 10);
      sawExplicit = true;
    }
  }
  return { matched, count: sawExplicit ? explicitTotal : null };
}

function detectSide(text: string): GuestSide {
  if (/\b(bride|ladki|ladkiwale|dulhan)\b/i.test(text)) return 'bride';
  if (/\b(groom|ladka|ladkewale|dulha)\b/i.test(text)) return 'groom';
  return 'mutual';
}

function extractHeadcount(textWithoutRivalry: string): number {
  // 1. "Name + 4" -> 1 + 4 = 5
  const plusMatch = textWithoutRivalry.match(/\+\s*(\d+)/);
  if (plusMatch) {
    return Math.max(1, Math.min(20, 1 + parseInt(plusMatch[1], 10)));
  }

  // 2. "with wife/husband and 2 kids" -> additive count
  if (/\bwith\s+(?:wife|husband|spouse|partner)\b/i.test(textWithoutRivalry)) {
    let total = 2; // main person + spouse
    const kidsMatch = textWithoutRivalry.match(/(\d+)\s*(?:kids?|children|sons?|daughters?)/i);
    if (kidsMatch) total += parseInt(kidsMatch[1], 10);
    return Math.max(1, Math.min(20, total));
  }

  // 3. "family of 3" / "group of 4" / "party of 6"
  const ofMatch = textWithoutRivalry.match(/\b(?:family|group|party)\s+of\s+(\d+)\b/i);
  if (ofMatch) {
    return Math.max(1, Math.min(20, parseInt(ofMatch[1], 10)));
  }

  // 4. "(6)" parenthetical headcount
  const parenMatch = textWithoutRivalry.match(/\(\s*(\d+)\s*\)/);
  if (parenMatch) {
    return Math.max(1, Math.min(20, parseInt(parenMatch[1], 10)));
  }

  // 5. Explicit group headcount like "3 college friends", "4 guests", "5 cousins"
  const groupNumMatch = textWithoutRivalry.match(
    /(\d+)\s+(?:college\s+)?(?:friends?|guests?|members?|people|persons?|cousins?|kids?|youths?)\b/i
  );
  if (groupNumMatch) {
    return Math.max(1, Math.min(20, parseInt(groupNumMatch[1], 10)));
  }

  // 6. Named couple "Rohan & Priya" or "Rohan and Priya"
  if (/[A-Za-z]{2,}\s*(?:&|\band\b)\s*[A-Za-z]{2,}/i.test(textWithoutRivalry)) {
    // Exclude "with wife and 2 kids" which was handled above
    if (!/\bwith\b/i.test(textWithoutRivalry)) {
      return 2;
    }
  }

  return 1;
}

function extractName(rawLine: string): string {
  // Cut at first delimiter or structural phrase
  let head = rawLine
    .split(/[,;]|\+\s*\d+|\(\s*\d+\s*\)|\bfamily\s+of\b|\bgroup\s+of\b|\bwith\s+(?:wife|husband|spouse)\b|\b(?:keep away|stay away|avoid|separate from|not near|rival|bride|groom|elderly|wheelchair|vip|college friends)\b/i)[0]
    .trim();

  // Strip leading count if e.g. "3 college friends" ended up empty or numeric
  if (!head || /^\d+$/.test(head)) {
    const cleanFallback = rawLine.split(/[,;]/)[0].trim();
    head = cleanFallback.replace(/^\d+\s+/, '').trim() || 'RSVP Family';
  }
  return head.slice(0, 48);
}

/**
 * Deterministically parses single- or multi-line WhatsApp RSVP messages into
 * editable family guest entries with headcounts, per-tag counts, sides, and rivalries.
 */
export function parseRsvpMessages(
  rawText: string,
  existingGroups: GuestGroup[] = []
): ParsedRsvpEntry[] {
  const lines = rawText
    .split(/\r?\n|;/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  const entries: ParsedRsvpEntry[] = lines.map((rawLine, idx) => {
    const tempId = `rsvp-tmp-${idx + 1}`;
    const rivalryTerms: string[] = [];
    const rivalryRegex =
      /(?:keep\s+away\s+from|stay\s+away\s+from|away\s+from|avoid|separate\s+from|not\s+near|rival(?:s)?(?:\s+with)?)\s+([a-zA-Z0-9\s'&-]{2,40}?)(?=[,;.]|$|\b(?:bride|groom|elderly|wheelchair|vip|youth|college)\b)/gi;

    let textWithoutRivalry = rawLine;
    let rm: RegExpExecArray | null;
    while ((rm = rivalryRegex.exec(rawLine)) !== null) {
      const targetChunk = rm[1].trim();
      if (targetChunk) {
        const subTerms = targetChunk
          .split(/\s*(?:&|\band\b)\s*/i)
          .map((s) => s.trim())
          .filter((s) => s.length >= 2);
        rivalryTerms.push(...subTerms);
      }
      textWithoutRivalry = textWithoutRivalry.replace(rm[0], ' ');
    }

    const headcount = extractHeadcount(textWithoutRivalry);
    const side = detectSide(textWithoutRivalry);
    const name = extractName(rawLine);

    const elderlyRes = extractLeadingCount(
      textWithoutRivalry,
      /\b(?:elderly|senior|seniors|dadi|dada|nani|nana|bua|tauji|old)\b/
    );
    const wcRes = extractLeadingCount(
      textWithoutRivalry,
      /\b(?:wheelchair|wheelchairs|mobility|accessible|walker)\b/
    );
    const vipRes = extractLeadingCount(
      textWithoutRivalry,
      /\b(?:vip|immediate|mama|chacha|tauji|close family|pandit|chief guest)\b/
    );
    const youthRes = extractLeadingCount(
      textWithoutRivalry,
      /\b(?:youth|youths|friends|college|cousins|kids|dj)\b/
    );

    const tagCounts: Partial<Record<GuestTag, number>> = {};
    const tags: GuestTag[] = [];

    if (elderlyRes.matched) {
      tagCounts.elderly = Math.min(headcount, Math.max(1, elderlyRes.count ?? 1));
      tags.push('elderly');
    }
    if (wcRes.matched) {
      tagCounts.wheelchair = Math.min(headcount, Math.max(1, wcRes.count ?? 1));
      tags.push('wheelchair');
    }
    if (vipRes.matched) {
      tagCounts.vip = Math.min(headcount, Math.max(1, vipRes.count ?? headcount));
      tags.push('vip');
    }
    if (youthRes.matched) {
      tagCounts.youth = Math.min(headcount, Math.max(1, youthRes.count ?? headcount));
      tags.push('youth');
    }
    if (tags.length === 0) {
      tags.push('regular');
    }

    const separateFromGroupIds: string[] = [];
    const matchedRivalNames: string[] = [];

    for (const term of rivalryTerms) {
      for (const existing of existingGroups) {
        if (fuzzyMatchName(term, existing.name) && !separateFromGroupIds.includes(existing.id)) {
          separateFromGroupIds.push(existing.id);
          matchedRivalNames.push(existing.name);
        }
      }
    }

    return {
      tempId,
      rawLine,
      name,
      side,
      headcount,
      tagCounts,
      tags,
      rivalryTerms,
      separateFromGroupIds,
      separateFromTempIds: [],
      matchedRivalNames,
    };
  });

  // Resolve intra-batch rivalry links
  for (let i = 0; i < entries.length; i++) {
    for (const term of entries[i].rivalryTerms) {
      for (let j = 0; j < entries.length; j++) {
        if (i === j) continue;
        if (fuzzyMatchName(term, entries[j].name)) {
          if (!entries[i].separateFromTempIds.includes(entries[j].tempId)) {
            entries[i].separateFromTempIds.push(entries[j].tempId);
            entries[i].matchedRivalNames.push(entries[j].name);
          }
          if (!entries[j].separateFromTempIds.includes(entries[i].tempId)) {
            entries[j].separateFromTempIds.push(entries[i].tempId);
          }
        }
      }
    }
  }

  return entries;
}
