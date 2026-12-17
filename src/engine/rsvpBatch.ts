import { Guest, GuestGroup, GuestSide, GuestTag } from '../types/guests';

export interface RsvpBatchEntry {
  tempId: string;
  name: string;
  side: GuestSide;
  headcount: number;
  tagCounts: Partial<Record<GuestTag, number>>;
  separateFromGroupIds: string[];
  separateFromTempIds: string[];
}

export interface AppliedRsvpBatchResult {
  addedGroupIds: string[];
  newGroups: GuestGroup[];
  newGuests: Guest[];
  groups: GuestGroup[];
  guests: Guest[];
  unassignedGuestIds: string[];
}

/**
 * Pure deterministic RSVP batch importer shared by both the browser Zustand store
 * and the AWS Step Functions `ParseAndValidateRsvp` Lambda handler so group/guest IDs
 * and symmetric rivalry edges always match identically.
 */
export function applyRsvpEntriesToState(
  entries: RsvpBatchEntry[],
  existingGroups: GuestGroup[],
  existingGuests: Guest[],
  existingUnassignedGuestIds: string[],
  stamp: string = Date.now().toString(36)
): AppliedRsvpBatchResult {
  if (entries.length === 0) {
    return {
      addedGroupIds: [],
      newGroups: [],
      newGuests: [],
      groups: existingGroups,
      guests: existingGuests,
      unassignedGuestIds: existingUnassignedGuestIds,
    };
  }

  const tempToRealId = new Map<string, string>();
  entries.forEach((e, idx) => {
    tempToRealId.set(e.tempId, `grp-rsvp-${stamp}-${idx}`);
  });

  const newGroups: GuestGroup[] = [];
  const newGuests: Guest[] = [];
  const rivalLinks: Array<[string, string]> = [];

  entries.forEach((e, idx) => {
    const grpId = tempToRealId.get(e.tempId)!;
    const count = Math.max(1, Math.min(20, Math.round(e.headcount)));
    const sepIds = new Set<string>(e.separateFromGroupIds);
    for (const tId of e.separateFromTempIds) {
      const real = tempToRealId.get(tId);
      if (real && real !== grpId) sepIds.add(real);
    }

    const memberTags: GuestTag[][] = Array.from({ length: count }, () => []);
    const orderedTags: GuestTag[] = ['wheelchair', 'elderly', 'vip', 'youth'];
    let cursor = 0;
    for (const tag of orderedTags) {
      const n = Math.max(0, Math.min(count, Math.round(e.tagCounts[tag] ?? 0)));
      for (let k = 0; k < n; k++) {
        memberTags[cursor % count].push(tag);
        cursor++;
      }
    }
    for (let m = 0; m < count; m++) {
      if (memberTags[m].length === 0) memberTags[m].push('regular');
    }

    const grpTags = Array.from(
      new Set(memberTags.flat().filter((t) => t !== 'regular'))
    ) as GuestTag[];
    const cleanName = e.name.trim() || `RSVP Family ${idx + 1}`;
    const baseName = cleanName.split(' ')[0];

    newGroups.push({
      id: grpId,
      name: cleanName,
      side: e.side,
      tags: grpTags.length > 0 ? grpTags : ['regular'],
      separateFromGroupIds: Array.from(sepIds),
      preferNearGroupIds: [],
    });

    for (const rId of sepIds) {
      rivalLinks.push([grpId, rId]);
    }

    for (let m = 0; m < count; m++) {
      newGuests.push({
        id: `gst-rsvp-${stamp}-${idx}-${m + 1}`,
        name: `${baseName} Guest ${m + 1}`,
        familyGroupId: grpId,
        tags: memberTags[m],
        avoidGuestIds: [],
      });
    }
  });

  const updatedExisting = existingGroups.map((g) => {
    const extraRivals = rivalLinks
      .filter(([newId, existingId]) => existingId === g.id && !g.separateFromGroupIds.includes(newId))
      .map(([newId]) => newId);
    return extraRivals.length > 0
      ? { ...g, separateFromGroupIds: [...g.separateFromGroupIds, ...extraRivals] }
      : g;
  });

  const syncedNewGroups = newGroups.map((ng) => {
    const sym = new Set(ng.separateFromGroupIds);
    for (const [a, b] of rivalLinks) {
      if (b === ng.id) sym.add(a);
    }
    return { ...ng, separateFromGroupIds: Array.from(sym) };
  });

  return {
    addedGroupIds: newGroups.map((g) => g.id),
    newGroups: syncedNewGroups,
    newGuests,
    groups: [...syncedNewGroups, ...updatedExisting],
    guests: [...newGuests, ...existingGuests],
    unassignedGuestIds: [...newGuests.map((g) => g.id), ...existingUnassignedGuestIds],
  };
}
