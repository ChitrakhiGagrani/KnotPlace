export type WallEdge = 'north' | 'south' | 'east' | 'west';

export type HeaterKind = 'brass-patio' | 'tower-blower' | 'sigri-brazier';

export interface RoomConfig {
  widthM: number;
  heightM: number;
  outdoorTempC: number;
  baseAmbientC: number;
  presetId: string;
  presetName: string;
  partitionCols: number;
  partitionRows: number;
}

export interface DoorFixture {
  id: string;
  label: string;
  edge: WallEdge;
  /** 0..1 normalized position along the wall */
  offsetRatio: number;
  widthM: number;
  isOpen: boolean;
  /** 0.2..1.5 multiplier for cold wind infiltration */
  draughtIntensity: number;
  accessible: boolean;
}

export interface WindowFixture {
  id: string;
  label: string;
  edge: WallEdge;
  offsetRatio: number;
  widthM: number;
  drafty: boolean;
  chillFactor: number;
}

export interface HeaterFixture {
  id: string;
  label: string;
  x: number;
  y: number;
  powerKw: number;
  radiusM: number;
  active: boolean;
  kind: HeaterKind;
}

export interface MandapConfig {
  x: number;
  y: number;
  widthM: number;
  heightM: number;
  havanHeatKw: number;
  clearRadiusM: number;
}

export interface BanquetTable {
  id: string;
  number: number;
  label: string;
  x: number;
  y: number;
  radiusM: number;
  capacity: number;
  wheelchairSlots: number;
  wheelchairAccessible: boolean;
  locked: boolean;
  partitionId: string;
}

export type GuestSide = 'Bride' | 'Groom' | 'Mutual';
export type AgeGroup = 'Elder' | 'Adult' | 'Youth' | 'Child';
export type MobilityNeed = 'standard' | 'wheelchair';
export type WarmthNeed = 'critical' | 'high' | 'normal';
export type VipTier = 'elder-vip' | 'family-vip' | 'guest';

export interface Guest {
  id: string;
  name: string;
  familyId: string;
  familyName: string;
  side: GuestSide;
  ageGroup: AgeGroup;
  mobility: MobilityNeed;
  warmthNeed: WarmthNeed;
  vipTier: VipTier;
  conflictsWith: string[];
  assignedTableId: string | null;
  locked: boolean;
  isLastMinuteRsvp?: boolean;
  note?: string;
}

export interface VenueState {
  room: RoomConfig;
  mandap: MandapConfig;
  doors: DoorFixture[];
  windows: WindowFixture[];
  heaters: HeaterFixture[];
  tables: BanquetTable[];
}

export interface HeatmapCell {
  gx: number;
  gy: number;
  x: number;
  y: number;
  tempC: number;
  draughtSpeed: number;
  effectiveTempC: number;
  mandapScore: number;
  accessibleClearance: number;
  partitionId: string;
}

export interface HeatmapField {
  cols: number;
  rows: number;
  cellWidthM: number;
  cellHeightM: number;
  cells: HeatmapCell[];
  minEffectiveTempC: number;
  maxEffectiveTempC: number;
  computedAtMs: number;
}

export interface PartitionSnapshot {
  id: string;
  col: number;
  row: number;
  label: string;
  bounds: { x0: number; y0: number; x1: number; y1: number };
  avgEffectiveTempC: number;
  minEffectiveTempC: number;
  maxDraught: number;
  wheelchairClearRatio: number;
  mandapScore: number;
  tableIds: string[];
  fixtureHash: string;
}

export interface PartitionDelta {
  partitionId: string;
  label: string;
  deltaTempC: number;
  deltaDraught: number;
  clearanceChanged: boolean;
  fixtureChanged: boolean;
  affected: boolean;
  reason: string;
}

export interface ConflictIssue {
  type: 'rivalry' | 'wheelchair' | 'cold-elder' | 'draught-elder' | 'overcapacity' | 'adjacent-rivalry' | 'overlap';
  severity: 'hard' | 'soft';
  message: string;
  tableId: string;
  guestIds: string[];
}

export interface TableMetrics {
  tableId: string;
  avgTempC: number;
  effectiveTempC: number;
  maxDraught: number;
  mandapScore: number;
  wheelchairPathClear: boolean;
  overlapWarning: boolean;
  comfortScore: number;
  partitionId: string;
  issues: ConflictIssue[];
}

export interface RelocationEvent {
  guestId: string;
  guestName: string;
  familyName: string;
  fromTableId: string | null;
  fromTableLabel: string;
  toTableId: string;
  toTableLabel: string;
  reason: string;
}

export interface SolveReport {
  mode: 'full' | 'incremental';
  triggerReason: string;
  timestamp: number;
  durationMs: number;
  heatmapDurationMs: number;
  affectedPartitionIds: string[];
  totalPartitions: number;
  partitionDeltas: PartitionDelta[];
  guestsMoved: number;
  guestsUntouched: number;
  totalGuests: number;
  seatedGuests: number;
  hardViolations: number;
  softViolations: number;
  comfortScore: number;
  avgElderTempC: number;
  avgGuestTempC: number;
  minElderTempC: number;
  wheelchairSatisfied: number;
  wheelchairTotal: number;
  rivalryPairsSeparated: number;
  rivalryPairsTotal: number;
  familiesIntact: number;
  familiesTotal: number;
  issues: ConflictIssue[];
  relocations: RelocationEvent[];
  explanations: string[];
}

export type SelectedEntity =
  | { kind: 'table'; id: string }
  | { kind: 'heater'; id: string }
  | { kind: 'door'; id: string }
  | { kind: 'window'; id: string }
  | { kind: 'mandap' }
  | { kind: 'guest'; id: string }
  | null;
