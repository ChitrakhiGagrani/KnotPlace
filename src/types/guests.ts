export type GuestTag = 'elderly' | 'wheelchair' | 'vip' | 'youth' | 'regular';

export type GuestSide = 'bride' | 'groom' | 'mutual';

export interface GuestGroup {
  id: string;
  name: string;
  side: GuestSide;
  tags: GuestTag[];
  separateFromGroupIds: string[];
  preferNearGroupIds: string[];
}

export interface Guest {
  id: string;
  name: string;
  familyGroupId: string;
  tags: GuestTag[];
  avoidGuestIds: string[];
}

export type HeatmapMode = 'off' | 'warmth' | 'groups';

export interface SolverWeights {
  vipSightline: number;
  elderlyWarmth: number;
  familyCohesion: number;
  wheelchairEntrance: number;
  elderlyQuietness: number;
  youthDjProximity: number;
}

export const DEFAULT_SOLVER_WEIGHTS: SolverWeights = {
  vipSightline: 110,
  elderlyWarmth: 85,
  familyCohesion: 130,
  wheelchairEntrance: 45,
  elderlyQuietness: 50,
  youthDjProximity: 35,
};

export interface SolverResult {
  totalScore: number;
  hardViolations: number;
  violationDetails: string[];
  solveTimeMs: number;
  seatedCount: number;
  totalGuests: number;
  elderlyWarmPct: number;
  familiesIntactPct: number;
  rivalsSeparated: boolean;
  summary: string;
}

export interface TableCapacityExpansion {
  tableId: string;
  label: string;
  fromCapacity: number;
  toCapacity: number;
}

export interface RelocationMove {
  groupId: string;
  groupName: string;
  guestCount: number;
  fromTableLabel: string;
  toTableLabel: string;
  isNewRsvp?: boolean;
}

export interface RepairDiffSummary {
  solveTimeMs: number;
  violationsBefore: number;
  violationsAfter: number;
  stabilityPct: number;
  stayedCount: number;
  previouslySeatedCount: number;
  seatedCount: number;
  totalGuests: number;
  isInitialSeating?: boolean;
  expandedTables?: TableCapacityExpansion[];
  moves: RelocationMove[];
}
