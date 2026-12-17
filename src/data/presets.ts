import { Fixture, Table, VenueLayout } from '../types/venue';

function makeBanquet400Tables(): Table[] {
  const tables: Table[] = [];
  // 8 columns (with wide royal central aisle between col 3 and 4) x 5 rows = 40 tables x 10 seats = 400 seats
  const colXs = [4.0, 7.6, 11.2, 14.8, 21.2, 24.8, 28.4, 31.8];
  const rowYs = [8.4, 12.2, 16.0, 19.8, 23.6];

  let idx = 1;
  for (let r = 0; r < rowYs.length; r++) {
    for (let c = 0; c < colXs.length; c++) {
      const label = `T-${String(idx).padStart(2, '0')}`;
      const isVipRow = r === 0 && (c === 3 || c === 4);
      tables.push({
        id: `tbl-${idx}`,
        label,
        shape: isVipRow ? 'rect' : 'round',
        x: colXs[c],
        y: rowYs[r],
        width: isVipRow ? 2.75 : 1.85,
        height: isVipRow ? 1.05 : 1.85,
        rotation: 0,
        capacity: 10,
        isLocked: false,
      });
      idx++;
    }
  }
  return tables;
}

const classicBanquetFixtures: Fixture[] = [
  {
    id: 'fix-mandap-1',
    type: 'mandap',
    label: 'Shaadi Mandap',
    x: 18.0,
    y: 3.4,
    width: 6.4,
    height: 4.4,
    rotation: 0,
    effectRadius: 9.0,
  },
  {
    id: 'fix-door-main',
    type: 'door',
    label: 'Main Entrance',
    x: 18.0,
    y: 27.75,
    width: 3.2,
    height: 0.45,
    rotation: 0,
    effectRadius: 4.5,
    strength: 2,
  },
  {
    id: 'fix-exit-1',
    type: 'exit',
    label: 'Emergency Exit',
    x: 33.4,
    y: 1.6,
    width: 1.8,
    height: 0.8,
    rotation: 0,
    effectRadius: 3.0,
    strength: 1,
  },
  {
    id: 'fix-win-1',
    type: 'window',
    label: 'North-West Window',
    x: 0.25,
    y: 8.5,
    width: 0.4,
    height: 3.2,
    rotation: 0,
    effectRadius: 4.2,
    strength: 2,
  },
  {
    id: 'fix-win-2',
    type: 'window',
    label: 'South-West Window',
    x: 0.25,
    y: 16.5,
    width: 0.4,
    height: 3.2,
    rotation: 0,
    effectRadius: 4.2,
    strength: 2,
  },
  {
    id: 'fix-heater-1',
    type: 'heater',
    label: 'Heater H-01',
    x: 9.4,
    y: 6.2,
    width: 0.9,
    height: 0.9,
    rotation: 0,
    effectRadius: 4.8,
    strength: 2,
  },
  {
    id: 'fix-heater-2',
    type: 'heater',
    label: 'Heater H-02',
    x: 26.6,
    y: 6.2,
    width: 0.9,
    height: 0.9,
    rotation: 0,
    effectRadius: 4.8,
    strength: 2,
  },
  {
    id: 'fix-heater-3',
    type: 'heater',
    label: 'Heater H-03',
    x: 9.4,
    y: 21.8,
    width: 0.9,
    height: 0.9,
    rotation: 0,
    effectRadius: 4.8,
    strength: 2,
  },
  {
    id: 'fix-heater-4',
    type: 'heater',
    label: 'Heater H-04',
    x: 26.6,
    y: 21.8,
    width: 0.9,
    height: 0.9,
    rotation: 0,
    effectRadius: 4.8,
    strength: 2,
  },
  {
    id: 'fix-pillar-1',
    type: 'pillar',
    label: 'Pillar P-01',
    x: 13.0,
    y: 10.3,
    width: 0.85,
    height: 0.85,
    rotation: 0,
    effectRadius: 1.5,
  },
  {
    id: 'fix-pillar-2',
    type: 'pillar',
    label: 'Pillar P-02',
    x: 23.0,
    y: 10.3,
    width: 0.85,
    height: 0.85,
    rotation: 0,
    effectRadius: 1.5,
  },
  {
    id: 'fix-pillar-3',
    type: 'pillar',
    label: 'Pillar P-03',
    x: 13.0,
    y: 17.9,
    width: 0.85,
    height: 0.85,
    rotation: 0,
    effectRadius: 1.5,
  },
  {
    id: 'fix-pillar-4',
    type: 'pillar',
    label: 'Pillar P-04',
    x: 23.0,
    y: 17.9,
    width: 0.85,
    height: 0.85,
    rotation: 0,
    effectRadius: 1.5,
  },
  {
    id: 'fix-dj-1',
    type: 'dj',
    label: 'DJ & Sound Booth',
    x: 2.05,
    y: 26.35,
    width: 3.6,
    height: 1.4,
    rotation: 32,
    effectRadius: 8.5,
    strength: 2,
  },
  {
    id: 'fix-buffet-1',
    type: 'buffet',
    label: 'Royal Buffet Zone',
    x: 34.7,
    y: 14.5,
    width: 1.4,
    height: 9.0,
    rotation: 0,
    effectRadius: 2.5,
  },
];

function makeOpenLawnTables(): Table[] {
  const tables: Table[] = [];
  const colXs = [4.5, 8.5, 12.5, 19.5, 23.5, 27.5];
  const rowYs = [9.5, 13.8, 18.1, 22.4];
  let idx = 1;
  for (let r = 0; r < rowYs.length; r++) {
    for (let c = 0; c < colXs.length; c++) {
      tables.push({
        id: `lawn-tbl-${idx}`,
        label: `T-${String(idx).padStart(2, '0')}`,
        shape: 'round',
        x: colXs[c],
        y: rowYs[r],
        width: 1.7,
        height: 1.7,
        rotation: 0,
        capacity: 8,
        isLocked: false,
      });
      idx++;
    }
  }
  return tables;
}

function makeLShapedTables(): Table[] {
  const tables: Table[] = [];
  let idx = 1;
  // Left wing (full height)
  const leftCols = [4.0, 8.0, 12.0];
  const leftRows = [8.5, 12.5, 16.5, 20.5];
  for (const y of leftRows) {
    for (const x of leftCols) {
      tables.push({
        id: `l-tbl-${idx}`,
        label: `T-${String(idx).padStart(2, '0')}`,
        shape: 'round',
        x,
        y,
        width: 1.7,
        height: 1.7,
        rotation: 0,
        capacity: 8,
        isLocked: false,
      });
      idx++;
    }
  }
  // Bottom-right wing (below y=11 cutout)
  const rightCols = [18.5, 22.2, 25.9];
  const rightRows = [14.2, 17.8, 21.4];
  for (const y of rightRows) {
    for (const x of rightCols) {
      tables.push({
        id: `l-tbl-${idx}`,
        label: `T-${String(idx).padStart(2, '0')}`,
        shape: idx % 3 === 0 ? 'rect' : 'round',
        x,
        y,
        width: idx % 3 === 0 ? 2.4 : 1.7,
        height: idx % 3 === 0 ? 1.05 : 1.7,
        rotation: 0,
        capacity: 8,
        isLocked: false,
      });
      idx++;
    }
  }
  return tables;
}

export interface VenuePreset {
  id: string;
  name: string;
  subtitle: string;
  layout: VenueLayout;
}

export const VENUE_PRESETS: VenuePreset[] = [
  {
    id: 'classic-banquet',
    name: 'Classic Banquet (400 Seats)',
    subtitle: '36m × 28m grand hall • 40 tables • 400 luxury chairs',
    layout: {
      version: 1,
      name: 'Royal Winter Banquet Hall',
      hall: {
        width: 36,
        length: 28,
        shape: 'rect',
        cutoutWidth: 0,
        cutoutLength: 0,
        ceilingHeight: 5.0,
        venueType: 'banquet',
      },
      fixtures: classicBanquetFixtures,
      tables: makeBanquet400Tables(),
    },
  },
  {
    id: 'open-lawn-tent',
    name: 'Open Lawn Tent (192 Seats)',
    subtitle: '32m × 26m marquee • 24 tables • extra patio heaters',
    layout: {
      version: 1,
      name: 'Starlight Shamiana Lawn Tent',
      hall: {
        width: 32,
        length: 26,
        shape: 'rect',
        cutoutWidth: 0,
        cutoutLength: 0,
        ceilingHeight: 4.4,
        venueType: 'tent',
      },
      fixtures: [
        {
          id: 'lawn-mandap',
          type: 'mandap',
          label: 'Garden Mandap',
          x: 16.0,
          y: 3.6,
          width: 6.2,
          height: 4.2,
          rotation: 0,
          effectRadius: 9,
        },
        {
          id: 'lawn-door',
          type: 'door',
          label: 'Floral Arch Entry',
          x: 16.0,
          y: 25.75,
          width: 3.4,
          height: 0.45,
          rotation: 0,
          effectRadius: 5.0,
          strength: 2,
        },
        {
          id: 'lawn-h1',
          type: 'heater',
          label: 'Heater H-01',
          x: 6.5,
          y: 11.5,
          width: 0.9,
          height: 0.9,
          rotation: 0,
          effectRadius: 5.2,
          strength: 3,
        },
        {
          id: 'lawn-h2',
          type: 'heater',
          label: 'Heater H-02',
          x: 25.5,
          y: 11.5,
          width: 0.9,
          height: 0.9,
          rotation: 0,
          effectRadius: 5.2,
          strength: 3,
        },
        {
          id: 'lawn-h3',
          type: 'heater',
          label: 'Heater H-03',
          x: 6.5,
          y: 20.0,
          width: 0.9,
          height: 0.9,
          rotation: 0,
          effectRadius: 5.2,
          strength: 3,
        },
        {
          id: 'lawn-h4',
          type: 'heater',
          label: 'Heater H-04',
          x: 25.5,
          y: 20.0,
          width: 0.9,
          height: 0.9,
          rotation: 0,
          effectRadius: 5.2,
          strength: 3,
        },
        {
          id: 'lawn-h5',
          type: 'heater',
          label: 'Heater H-05',
          x: 16.0,
          y: 15.8,
          width: 0.9,
          height: 0.9,
          rotation: 0,
          effectRadius: 5.0,
          strength: 2,
        },
        {
          id: 'lawn-dj',
          type: 'dj',
          label: 'Sangeet DJ Stage',
          x: 2.1,
          y: 24.4,
          width: 3.4,
          height: 1.4,
          rotation: 28,
          effectRadius: 8.5,
          strength: 2,
        },
        {
          id: 'lawn-buffet',
          type: 'buffet',
          label: 'Chaat & Dinner Buffet',
          x: 30.6,
          y: 14.0,
          width: 1.4,
          height: 8.5,
          rotation: 0,
          effectRadius: 2.5,
        },
      ],
      tables: makeOpenLawnTables(),
    },
  },
  {
    id: 'l-shaped-hall',
    name: 'L-Shaped Heritage Hall (168 Seats)',
    subtitle: '30m × 25m L-wing • 21 tables • architectural corner',
    layout: {
      version: 1,
      name: 'Palace Courtyard L-Hall',
      hall: {
        width: 30,
        length: 25,
        shape: 'l-shaped',
        cutoutWidth: 14,
        cutoutLength: 11,
        ceilingHeight: 4.8,
        venueType: 'l-hall',
      },
      fixtures: [
        {
          id: 'l-mandap',
          type: 'mandap',
          label: 'Courtyard Mandap',
          x: 8.0,
          y: 3.4,
          width: 6.0,
          height: 4.0,
          rotation: 0,
          effectRadius: 8.5,
        },
        {
          id: 'l-door',
          type: 'door',
          label: 'Grand Foyer Door',
          x: 15.0,
          y: 24.75,
          width: 3.2,
          height: 0.45,
          rotation: 0,
          effectRadius: 4.2,
          strength: 2,
        },
        {
          id: 'l-win-1',
          type: 'window',
          label: 'Terrace Window',
          x: 0.25,
          y: 12.0,
          width: 0.4,
          height: 3.2,
          rotation: 0,
          effectRadius: 4.0,
          strength: 2,
        },
        {
          id: 'l-win-2',
          type: 'window',
          label: 'Courtyard Arch',
          x: 23.0,
          y: 11.25,
          width: 3.2,
          height: 0.4,
          rotation: 0,
          effectRadius: 4.0,
          strength: 2,
        },
        {
          id: 'l-h1',
          type: 'heater',
          label: 'Heater H-01',
          x: 6.0,
          y: 14.5,
          width: 0.9,
          height: 0.9,
          rotation: 0,
          effectRadius: 4.8,
          strength: 2,
        },
        {
          id: 'l-h2',
          type: 'heater',
          label: 'Heater H-02',
          x: 20.35,
          y: 16.0,
          width: 0.9,
          height: 0.9,
          rotation: 0,
          effectRadius: 4.8,
          strength: 2,
        },
        {
          id: 'l-pillar-1',
          type: 'pillar',
          label: 'Corner Pillar',
          x: 15.4,
          y: 11.6,
          width: 0.9,
          height: 0.9,
          rotation: 0,
          effectRadius: 1.5,
        },
        {
          id: 'l-dj',
          type: 'dj',
          label: 'DJ Console',
          x: 28.05,
          y: 23.4,
          width: 3.2,
          height: 1.2,
          rotation: -35,
          effectRadius: 7.5,
          strength: 2,
        },
        {
          id: 'l-exit',
          type: 'exit',
          label: 'Side Exit',
          x: 28.9,
          y: 12.0,
          width: 1.6,
          height: 0.8,
          rotation: 0,
          effectRadius: 3.0,
        },
      ],
      tables: makeLShapedTables(),
    },
  },
];
