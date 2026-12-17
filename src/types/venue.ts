export type FixtureType =
  | 'mandap'
  | 'door'
  | 'window'
  | 'heater'
  | 'dj'
  | 'pillar'
  | 'buffet'
  | 'exit';

export type TableShape = 'round' | 'rect';

export type HallShape = 'rect' | 'l-shaped';

export type VenueEnvironmentType = 'banquet' | 'tent' | 'l-hall';

export interface Hall {
  width: number; // meters
  length: number; // meters
  shape: HallShape;
  cutoutWidth: number; // meters from top-right corner when shape === 'l-shaped'
  cutoutLength: number; // meters from top-right corner when shape === 'l-shaped'
  ceilingHeight: number; // meters
  venueType: VenueEnvironmentType;
}

export interface Fixture {
  id: string;
  type: FixtureType;
  label: string;
  x: number; // center X in meters (0..hall.width)
  y: number; // center Y in meters (0..hall.length)
  width: number; // meters
  height: number; // meters (depth in 2D top-down)
  rotation: number; // degrees clockwise
  effectRadius: number; // meters (warmth radius, draught zone, or acoustic reach)
  strength?: number; // 1..3 intensity for heaters or draughts
  enabled?: boolean; // optional active toggle (defaults to true; heaters can be disabled)
  isOpen?: boolean; // optional open/closed toggle for doors & windows (defaults to true)
}

export interface Table {
  id: string;
  label: string;
  shape: TableShape;
  x: number; // center X in meters
  y: number; // center Y in meters
  width: number; // diameter for round, width for rect (meters)
  height: number; // diameter for round, depth for rect (meters)
  rotation: number; // degrees clockwise
  capacity: number; // 4..12 seats
  isLocked: boolean;
}

export interface VenueLayout {
  version: 1;
  name: string;
  hall: Hall;
  fixtures: Fixture[];
  tables: Table[];
}

export type EditorTool = 'select' | 'pan' | FixtureType | 'table-round' | 'table-rect';

export type ViewMode = '2d' | 'split' | '3d';

export type DockPosition = 'left' | 'right' | 'bottom';

export interface SelectedItem {
  kind: 'table' | 'fixture';
  id: string;
}

export type SelectedEntity = SelectedItem | null;
