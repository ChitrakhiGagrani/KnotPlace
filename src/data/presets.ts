import { generateTablesForRoom } from '../engine/geometry';
import type { Guest, GuestSide, HeaterFixture, VenueState } from '../types/venue';

const FIRST_NAMES_M = [
  'Aarav', 'Rohan', 'Vikram', 'Siddharth', 'Kabir', 'Arjun', 'Dev', 'Nikhil',
  'Karan', 'Pranav', 'Rajesh', 'Sanjay', 'Vivek', 'Anirudh', 'Harsh', 'Manish',
  'Gaurav', 'Deepak', 'Tarun', 'Mohit', 'Nitin', 'Pankaj', 'Rishabh', 'Varun',
  'Yash', 'Kunal', 'Sameer', 'Amit', 'Alok', 'Sandeep', 'Abhishek', 'Dhruv',
];

const FIRST_NAMES_F = [
  'Ananya', 'Meera', 'Kavya', 'Priya', 'Nandini', 'Riya', 'Sonal', 'Aditi',
  'Shreya', 'Pooja', 'Neha', 'Divya', 'Ishita', 'Aishwarya', 'Nidhi', 'Tanvi',
  'Kritika', 'Ritu', 'Pallavi', 'Sunaina', 'Bhavna', 'Rashmi', 'Swati', 'Komal',
  'Simran', 'Manya', 'Sakshi', 'Vanshika', 'Gauri', 'Radhika', 'Aarti', 'Jyoti',
];

const FAMILY_SURNAMES = [
  'Verma', 'Kapoor', 'Malhotra', 'Mehta', 'Agarwal', 'Bhatia', 'Sethi', 'Khanna',
  'Chopra', 'Tandon', 'Bansal', 'Singhal', 'Grover', 'Sood', 'Mittal', 'Goel',
  'Jain', 'Chawla', 'Nanda', 'Ahuja', 'Bedi', 'Kohli', 'Sahni', 'Bakshi',
  'Vohra', 'Dhawan', 'Arora', 'Srivastava', 'Tiwari', 'Saxena', 'Rastogi', 'Kulkarni',
  'Deshmukh', 'Joshi', 'Patel', 'Shah', 'Nair', 'Menon', 'Iyer', 'Rao',
  'Chatterjee', 'Sen', 'Bose', 'Mukherjee', 'Gill', 'Sandhu', 'Dhillon', 'Grewal',
  'Bajaj', 'Wadhwa', 'Khatri', 'Oberoi', 'Sarin', 'Trehan', 'Kalra', 'Gulati',
  'Anand', 'Chadha', 'Puri', 'Sikka', 'Kakar', 'Luthra', 'Bhardwaj', 'Pandey',
  'Mishra', 'Dubey', 'Shukla', 'Tripathi', 'Chauhan', 'Rathore', 'Sisodia', 'Jadeja',
];

/**
 * Generates an authentic 400-guest Indian winter wedding guest list
 * grouped into families with elders/grandparents, wheelchair users,
 * VIP Mandap priority guests, and feuding uncle pairs.
 */
export function generateInitialGuests(): Guest[] {
  const guests: Guest[] = [];
  let gCounter = 1;

  const pushGuest = (partial: Omit<Guest, 'id'>): Guest => {
    const guest: Guest = {
      id: `G-${gCounter++}`,
      ...partial,
    };
    guests.push(guest);
    return guest;
  };

  // --- Key Story Characters & Rivalry Pairs (Featured explicitly in UI) ---
  // Family 1: Groom's Immediate & Grandparents (Verma Clan)
  pushGuest({
    name: 'Dada Harihar Verma',
    familyId: 'FAM-1',
    familyName: 'Verma (Groom Elders)',
    side: 'Groom',
    ageGroup: 'Elder',
    mobility: 'wheelchair',
    warmthNeed: 'critical',
    vipTier: 'elder-vip',
    conflictsWith: [],
    assignedTableId: null,
    locked: false,
    note: 'Groom paternal grandfather — needs warm draft-free spot + wheelchair space',
  });
  pushGuest({
    name: 'Dadi Kamla Verma',
    familyId: 'FAM-1',
    familyName: 'Verma (Groom Elders)',
    side: 'Groom',
    ageGroup: 'Elder',
    mobility: 'standard',
    warmthNeed: 'critical',
    vipTier: 'elder-vip',
    conflictsWith: [],
    assignedTableId: null,
    locked: false,
    note: 'Groom grandmother — stays beside Dada Harihar',
  });
  const chachaRamesh = pushGuest({
    name: 'Chacha Ramesh Verma',
    familyId: 'FAM-2',
    familyName: 'Verma (Chacha)',
    side: 'Groom',
    ageGroup: 'Adult',
    mobility: 'standard',
    warmthNeed: 'high',
    vipTier: 'family-vip',
    conflictsWith: [],
    assignedTableId: null,
    locked: false,
    note: 'Feuding uncle #1 — keep strictly away from Mama Suresh',
  });
  pushGuest({
    name: 'Chachi Seema Verma',
    familyId: 'FAM-2',
    familyName: 'Verma (Chacha)',
    side: 'Groom',
    ageGroup: 'Adult',
    mobility: 'standard',
    warmthNeed: 'high',
    vipTier: 'family-vip',
    conflictsWith: [],
    assignedTableId: null,
    locked: false,
  });

  // Family 3: Bride's Grandparents & Mama Suresh (Kapoor Clan)
  pushGuest({
    name: 'Nana Baldev Kapoor',
    familyId: 'FAM-3',
    familyName: 'Kapoor (Bride Elders)',
    side: 'Bride',
    ageGroup: 'Elder',
    mobility: 'wheelchair',
    warmthNeed: 'critical',
    vipTier: 'elder-vip',
    conflictsWith: [],
    assignedTableId: null,
    locked: false,
    note: 'Bride maternal grandfather — wheelchair & warm zone priority',
  });
  pushGuest({
    name: 'Nani Shanta Kapoor',
    familyId: 'FAM-3',
    familyName: 'Kapoor (Bride Elders)',
    side: 'Bride',
    ageGroup: 'Elder',
    mobility: 'standard',
    warmthNeed: 'critical',
    vipTier: 'elder-vip',
    conflictsWith: [],
    assignedTableId: null,
    locked: false,
  });
  const mamaSuresh = pushGuest({
    name: 'Mama Suresh Kapoor',
    familyId: 'FAM-4',
    familyName: 'Kapoor (Mama)',
    side: 'Bride',
    ageGroup: 'Adult',
    mobility: 'standard',
    warmthNeed: 'high',
    vipTier: 'family-vip',
    conflictsWith: [],
    assignedTableId: null,
    locked: false,
    note: 'Feuding uncle #2 — 2019 property & cricket argument with Chacha Ramesh',
  });
  pushGuest({
    name: 'Mami Sunita Kapoor',
    familyId: 'FAM-4',
    familyName: 'Kapoor (Mama)',
    side: 'Bride',
    ageGroup: 'Adult',
    mobility: 'standard',
    warmthNeed: 'high',
    vipTier: 'family-vip',
    conflictsWith: [],
    assignedTableId: null,
    locked: false,
  });

  // Wire conflict between Chacha Ramesh and Mama Suresh
  chachaRamesh.conflictsWith.push(mamaSuresh.id);
  mamaSuresh.conflictsWith.push(chachaRamesh.id);

  // Additional named uncle rivalries so solver handles multiple graph constraints
  const taujiMahendra = pushGuest({
    name: 'Tauji Mahendra Bhatia',
    familyId: 'FAM-5',
    familyName: 'Bhatia Clan',
    side: 'Groom',
    ageGroup: 'Elder',
    mobility: 'standard',
    warmthNeed: 'critical',
    vipTier: 'family-vip',
    conflictsWith: [],
    assignedTableId: null,
    locked: false,
    note: 'Rivalry with Fufaji Harbans',
  });
  const fufajiHarbans = pushGuest({
    name: 'Fufaji Harbans Sethi',
    familyId: 'FAM-6',
    familyName: 'Sethi Clan',
    side: 'Bride',
    ageGroup: 'Elder',
    mobility: 'standard',
    warmthNeed: 'critical',
    vipTier: 'family-vip',
    conflictsWith: [],
    assignedTableId: null,
    locked: false,
    note: 'Rivalry with Tauji Mahendra',
  });
  taujiMahendra.conflictsWith.push(fufajiHarbans.id);
  fufajiHarbans.conflictsWith.push(taujiMahendra.id);

  const mausajiVinod = pushGuest({
    name: 'Mausaji Vinod Tandon',
    familyId: 'FAM-7',
    familyName: 'Tandon Clan',
    side: 'Bride',
    ageGroup: 'Adult',
    mobility: 'standard',
    warmthNeed: 'high',
    vipTier: 'guest',
    conflictsWith: [],
    assignedTableId: null,
    locked: false,
  });
  const badePapaAshok = pushGuest({
    name: 'Bade Papa Ashok Khanna',
    familyId: 'FAM-8',
    familyName: 'Khanna Clan',
    side: 'Groom',
    ageGroup: 'Adult',
    mobility: 'standard',
    warmthNeed: 'high',
    vipTier: 'guest',
    conflictsWith: [],
    assignedTableId: null,
    locked: false,
  });
  mausajiVinod.conflictsWith.push(badePapaAshok.id);
  badePapaAshok.conflictsWith.push(mausajiVinod.id);

  const unclePradeep = pushGuest({
    name: 'Chacha Pradeep Malhotra',
    familyId: 'FAM-9',
    familyName: 'Malhotra Clan',
    side: 'Mutual',
    ageGroup: 'Adult',
    mobility: 'standard',
    warmthNeed: 'high',
    vipTier: 'guest',
    conflictsWith: [],
    assignedTableId: null,
    locked: false,
  });
  const uncleRajendra = pushGuest({
    name: 'Samdhi Rajendra Bansal',
    familyId: 'FAM-10',
    familyName: 'Bansal Clan',
    side: 'Mutual',
    ageGroup: 'Adult',
    mobility: 'standard',
    warmthNeed: 'high',
    vipTier: 'guest',
    conflictsWith: [],
    assignedTableId: null,
    locked: false,
  });
  unclePradeep.conflictsWith.push(uncleRajendra.id);
  uncleRajendra.conflictsWith.push(unclePradeep.id);

  // Fill remaining guests across ~68 families to hit exactly 400 guests
  let famIndex = 11;
  // Pad FAM-1..FAM-10 with additional realistic family members first
  const baseFamilies: Array<{
    famId: string;
    famName: string;
    side: GuestSide;
    extraCount: number;
    hasWheelchair?: boolean;
    elderCount?: number;
  }> = [
    { famId: 'FAM-1', famName: 'Verma (Groom Elders)', side: 'Groom', extraCount: 4, elderCount: 1 },
    { famId: 'FAM-2', famName: 'Verma (Chacha)', side: 'Groom', extraCount: 4 },
    { famId: 'FAM-3', famName: 'Kapoor (Bride Elders)', side: 'Bride', extraCount: 4, elderCount: 1 },
    { famId: 'FAM-4', famName: 'Kapoor (Mama)', side: 'Bride', extraCount: 4 },
    { famId: 'FAM-5', famName: 'Bhatia Clan', side: 'Groom', extraCount: 5, hasWheelchair: true },
    { famId: 'FAM-6', famName: 'Sethi Clan', side: 'Bride', extraCount: 5 },
    { famId: 'FAM-7', famName: 'Tandon Clan', side: 'Bride', extraCount: 4 },
    { famId: 'FAM-8', famName: 'Khanna Clan', side: 'Groom', extraCount: 5, hasWheelchair: true },
    { famId: 'FAM-9', famName: 'Malhotra Clan', side: 'Mutual', extraCount: 4 },
    { famId: 'FAM-10', famName: 'Bansal Clan', side: 'Mutual', extraCount: 4 },
  ];

  for (const bf of baseFamilies) {
    for (let i = 0; i < bf.extraCount; i++) {
      const isFemale = i % 2 === 1;
      const first = isFemale
        ? FIRST_NAMES_F[(gCounter + i) % FIRST_NAMES_F.length]
        : FIRST_NAMES_M[(gCounter + i) % FIRST_NAMES_M.length];
      const surname = bf.famName.split(' ')[0];
      const isElder = bf.elderCount && i < bf.elderCount;
      const isWc = bf.hasWheelchair && i === 0;
      pushGuest({
        name: `${first} ${surname}`,
        familyId: bf.famId,
        familyName: bf.famName,
        side: bf.side,
        ageGroup: isElder || isWc ? 'Elder' : i === bf.extraCount - 1 ? 'Youth' : 'Adult',
        mobility: isWc ? 'wheelchair' : 'standard',
        warmthNeed: isElder || isWc ? 'critical' : 'high',
        vipTier: isElder ? 'elder-vip' : 'family-vip',
        conflictsWith: [],
        assignedTableId: null,
        locked: false,
      });
    }
  }

  // Generate remaining families up to exact total of 400 guests
  while (guests.length < 400) {
    const remaining = 400 - guests.length;
    const surname = FAMILY_SURNAMES[famIndex % FAMILY_SURNAMES.length];
    const isYouthFriendsGroup = famIndex % 6 === 0;
    const familySize = Math.min(
      remaining,
      isYouthFriendsGroup ? 7 : 4 + (famIndex % 5), // 4..8 per family
    );
    const side: GuestSide =
      famIndex % 3 === 0 ? 'Mutual' : famIndex % 2 === 0 ? 'Bride' : 'Groom';
    const famId = `FAM-${famIndex}`;
    const famName = isYouthFriendsGroup
      ? `${surname} & Friends`
      : `${surname} Family`;

    // Ensure ~32 total elders & ~9 wheelchair guests overall
    const giveElder = !isYouthFriendsGroup && famIndex % 4 === 0;
    const giveWheelchair = !isYouthFriendsGroup && (famIndex === 14 || famIndex === 22 || famIndex === 30 || famIndex === 38 || famIndex === 46);

    for (let m = 0; m < familySize; m++) {
      const isFemale = (m + famIndex) % 2 === 1;
      const first = isFemale
        ? FIRST_NAMES_F[(gCounter * 3 + m) % FIRST_NAMES_F.length]
        : FIRST_NAMES_M[(gCounter * 5 + m) % FIRST_NAMES_M.length];

      const isElderMember = giveElder && m === 0;
      const isWheelchairMember = giveWheelchair && m === 0;
      const isChild = !isYouthFriendsGroup && familySize >= 6 && m === familySize - 1;

      const ageGroup = isElderMember || isWheelchairMember
        ? 'Elder'
        : isYouthFriendsGroup
          ? 'Youth'
          : isChild
            ? 'Child'
            : 'Adult';

      const warmthNeed =
        isElderMember || isWheelchairMember || isChild
          ? 'critical'
          : isYouthFriendsGroup
            ? 'normal'
            : 'high';

      pushGuest({
        name: `${first} ${surname}`,
        familyId: famId,
        familyName: famName,
        side,
        ageGroup,
        mobility: isWheelchairMember ? 'wheelchair' : 'standard',
        warmthNeed,
        vipTier: isElderMember ? 'elder-vip' : famIndex < 22 ? 'family-vip' : 'guest',
        conflictsWith: [],
        assignedTableId: null,
        locked: false,
      });
    }
    famIndex++;
  }

  return guests;
}

export function createLastMinuteRsvpBatch(
  batchNumber: number,
  existingCount: number,
  size = 8,
): Guest[] {
  const clans = [
    { name: 'Chhabra Late-RSVP Clan', surname: 'Chhabra', side: 'Bride' as GuestSide },
    { name: 'Narang Delhi Cousins', surname: 'Narang', side: 'Groom' as GuestSide },
    { name: 'Talwar NRI Arrival', surname: 'Talwar', side: 'Mutual' as GuestSide },
    { name: 'Rana Outstation Party', surname: 'Rana', side: 'Groom' as GuestSide },
  ];
  const clan = clans[(batchNumber - 1) % clans.length];
  const famId = `FAM-RSVP-${batchNumber}`;
  const batch: Guest[] = [];

  for (let i = 0; i < size; i++) {
    const isFemale = i % 2 === 1;
    const first = isFemale
      ? FIRST_NAMES_F[(existingCount + i * 3) % FIRST_NAMES_F.length]
      : FIRST_NAMES_M[(existingCount + i * 5) % FIRST_NAMES_M.length];
    const isElder = i === 0;
    const isWheelchair = i === 1 && size >= 6;
    batch.push({
      id: `G-RSVP-${batchNumber}-${i + 1}`,
      name: `${isElder ? 'Bebe ' : ''}${first} ${clan.surname}`,
      familyId: famId,
      familyName: `${clan.name} (+${size})`,
      side: clan.side,
      ageGroup: isElder || isWheelchair ? 'Elder' : i === size - 1 ? 'Child' : 'Adult',
      mobility: isWheelchair ? 'wheelchair' : 'standard',
      warmthNeed: isElder || isWheelchair || i === size - 1 ? 'critical' : 'high',
      vipTier: isElder ? 'elder-vip' : 'family-vip',
      conflictsWith: [],
      assignedTableId: null,
      locked: false,
      isLastMinuteRsvp: true,
      note: 'Late-breaking winter wedding RSVP arrival',
    });
  }

  return batch;
}

export function createVenuePreset(presetId: 'shamiana' | 'courtyard' | 'banquet'): VenueState {
  if (presetId === 'courtyard') {
    const room = {
      widthM: 38,
      heightM: 26,
      outdoorTempC: 5,
      baseAmbientC: 16.5,
      presetId: 'courtyard',
      presetName: 'Udaipur Winter Courtyard',
      partitionCols: 4,
      partitionRows: 3,
    };
    const mandap = {
      x: 19,
      y: 7.2,
      widthM: 5.2,
      heightM: 4.8,
      havanHeatKw: 4.5,
      clearRadiusM: 1.5,
    };
    const doors = [
      {
        id: 'D-1',
        label: 'Baraat Main Gate',
        edge: 'south' as const,
        offsetRatio: 0.5,
        widthM: 3.4,
        isOpen: true,
        draughtIntensity: 1.15,
        accessible: true,
      },
      {
        id: 'D-2',
        label: 'Catering Kitchen Entry',
        edge: 'west' as const,
        offsetRatio: 0.72,
        widthM: 2.2,
        isOpen: false,
        draughtIntensity: 0.85,
        accessible: true,
      },
      {
        id: 'D-3',
        label: 'Garden Lawn Access',
        edge: 'east' as const,
        offsetRatio: 0.34,
        widthM: 2.4,
        isOpen: true,
        draughtIntensity: 0.95,
        accessible: false,
      },
    ];
    const windows = [
      { id: 'W-1', label: 'West Jharokha Bay', edge: 'west' as const, offsetRatio: 0.3, widthM: 5.5, drafty: true, chillFactor: 1.0 },
      { id: 'W-2', label: 'North Arch Windows', edge: 'north' as const, offsetRatio: 0.25, widthM: 5.5, drafty: false, chillFactor: 0.75 },
      { id: 'W-3', label: 'North East Arch', edge: 'north' as const, offsetRatio: 0.76, widthM: 5.5, drafty: true, chillFactor: 0.9 },
      { id: 'W-4', label: 'East Veranda Glass', edge: 'east' as const, offsetRatio: 0.72, widthM: 5.0, drafty: true, chillFactor: 1.05 },
    ];
    const heaters: HeaterFixture[] = [
      { id: 'H-1', label: 'Mandap Left Brass', x: 13.5, y: 8.0, powerKw: 6.5, radiusM: 6.2, active: true, kind: 'brass-patio' },
      { id: 'H-2', label: 'Mandap Right Brass', x: 24.5, y: 8.0, powerKw: 6.5, radiusM: 6.2, active: true, kind: 'brass-patio' },
      { id: 'H-3', label: 'Center West Tower', x: 10.5, y: 15.5, powerKw: 7.2, radiusM: 6.8, active: true, kind: 'tower-blower' },
      { id: 'H-4', label: 'Center East Tower', x: 27.5, y: 15.5, powerKw: 7.2, radiusM: 6.8, active: true, kind: 'tower-blower' },
      { id: 'H-5', label: 'South Gate Air Curtain', x: 19.0, y: 21.8, powerKw: 7.5, radiusM: 5.8, active: true, kind: 'tower-blower' },
      { id: 'H-6', label: 'Elders Hearth Sigri', x: 19.0, y: 13.2, powerKw: 5.8, radiusM: 5.6, active: true, kind: 'sigri-brazier' },
      { id: 'H-7', label: 'West Wing Brass', x: 5.5, y: 19.5, powerKw: 5.5, radiusM: 5.5, active: true, kind: 'brass-patio' },
      { id: 'H-8', label: 'East Wing Brass', x: 32.5, y: 19.5, powerKw: 5.5, radiusM: 5.5, active: true, kind: 'brass-patio' },
    ];
    return {
      room,
      mandap,
      doors,
      windows,
      heaters,
      tables: generateTablesForRoom(room, mandap, doors, 44),
    };
  }

  if (presetId === 'banquet') {
    const room = {
      widthM: 30,
      heightM: 22,
      outdoorTempC: 8,
      baseAmbientC: 18.0,
      presetId: 'banquet',
      presetName: 'Delhi Glasshouse Banquet',
      partitionCols: 4,
      partitionRows: 3,
    };
    const mandap = {
      x: 15,
      y: 6.2,
      widthM: 4.6,
      heightM: 4.2,
      havanHeatKw: 3.6,
      clearRadiusM: 1.35,
    };
    const doors = [
      {
        id: 'D-1',
        label: 'Foyer Double Door',
        edge: 'south' as const,
        offsetRatio: 0.5,
        widthM: 3.0,
        isOpen: true,
        draughtIntensity: 0.95,
        accessible: true,
      },
      {
        id: 'D-2',
        label: 'Service Corridor',
        edge: 'east' as const,
        offsetRatio: 0.82,
        widthM: 1.8,
        isOpen: false,
        draughtIntensity: 0.7,
        accessible: false,
      },
    ];
    const windows = [
      { id: 'W-1', label: 'West Glass Curtain', edge: 'west' as const, offsetRatio: 0.48, widthM: 10.0, drafty: true, chillFactor: 0.95 },
      { id: 'W-2', label: 'East Glass Curtain', edge: 'east' as const, offsetRatio: 0.38, widthM: 8.5, drafty: false, chillFactor: 0.8 },
      { id: 'W-3', label: 'North Skylight Bay', edge: 'north' as const, offsetRatio: 0.5, widthM: 9.0, drafty: false, chillFactor: 0.7 },
    ];
    const heaters: HeaterFixture[] = [
      { id: 'H-1', label: 'Mandap Brass West', x: 9.8, y: 6.8, powerKw: 6.0, radiusM: 5.8, active: true, kind: 'brass-patio' },
      { id: 'H-2', label: 'Mandap Brass East', x: 20.2, y: 6.8, powerKw: 6.0, radiusM: 5.8, active: true, kind: 'brass-patio' },
      { id: 'H-3', label: 'West Glass Blower', x: 5.2, y: 13.8, powerKw: 7.0, radiusM: 6.4, active: true, kind: 'tower-blower' },
      { id: 'H-4', label: 'East Center Blower', x: 23.8, y: 14.2, powerKw: 6.5, radiusM: 6.0, active: true, kind: 'tower-blower' },
      { id: 'H-5', label: 'Center Warmth Sigri', x: 15.0, y: 13.5, powerKw: 5.5, radiusM: 5.5, active: true, kind: 'sigri-brazier' },
    ];
    return {
      room,
      mandap,
      doors,
      windows,
      heaters,
      tables: generateTablesForRoom(room, mandap, doors, 42),
    };
  }

  // Default preset: Royal Winter Shamiana (34m x 24m)
  const room = {
    widthM: 34,
    heightM: 24,
    outdoorTempC: 6,
    baseAmbientC: 17.5,
    presetId: 'shamiana',
    presetName: 'Jaipur Winter Shamiana',
    partitionCols: 4,
    partitionRows: 3,
  };
  const mandap = {
    x: 17,
    y: 6.8,
    widthM: 5.0,
    heightM: 4.5,
    havanHeatKw: 4.2,
    clearRadiusM: 1.4,
  };
  const doors = [
    {
      id: 'D-1',
      label: 'Baraat Entry Gate',
      edge: 'south' as const,
      offsetRatio: 0.5,
      widthM: 3.2,
      isOpen: true,
      draughtIntensity: 1.1,
      accessible: true,
    },
    {
      id: 'D-2',
      label: 'Chaat & Lawn Side Door',
      edge: 'west' as const,
      offsetRatio: 0.65,
      widthM: 2.2,
      isOpen: true,
      draughtIntensity: 0.9,
      accessible: true,
    },
    {
      id: 'D-3',
      label: 'Catering Pantry Door',
      edge: 'east' as const,
      offsetRatio: 0.78,
      widthM: 2.0,
      isOpen: false,
      draughtIntensity: 0.75,
      accessible: false,
    },
  ];
  const windows = [
    { id: 'W-1', label: 'West Courtyard Bay', edge: 'west' as const, offsetRatio: 0.28, widthM: 5.5, drafty: true, chillFactor: 0.95 },
    { id: 'W-2', label: 'East Veranda Window', edge: 'east' as const, offsetRatio: 0.32, widthM: 5.5, drafty: true, chillFactor: 0.9 },
    { id: 'W-3', label: 'North Left Canopy Gap', edge: 'north' as const, offsetRatio: 0.22, widthM: 4.5, drafty: false, chillFactor: 0.75 },
    { id: 'W-4', label: 'North Right Canopy Gap', edge: 'north' as const, offsetRatio: 0.78, widthM: 4.5, drafty: false, chillFactor: 0.75 },
  ];
  const heaters: HeaterFixture[] = [
    { id: 'H-1', label: 'Mandap Brass West', x: 11.4, y: 7.5, powerKw: 6.4, radiusM: 6.2, active: true, kind: 'brass-patio' },
    { id: 'H-2', label: 'Mandap Brass East', x: 22.6, y: 7.5, powerKw: 6.4, radiusM: 6.2, active: true, kind: 'brass-patio' },
    { id: 'H-3', label: 'West Hearth Tower', x: 7.8, y: 14.2, powerKw: 6.8, radiusM: 6.4, active: true, kind: 'tower-blower' },
    { id: 'H-4', label: 'East Hearth Tower', x: 26.2, y: 14.2, powerKw: 6.8, radiusM: 6.4, active: true, kind: 'tower-blower' },
    { id: 'H-5', label: 'Central Elder Sigri', x: 17.0, y: 13.8, powerKw: 5.8, radiusM: 5.6, active: true, kind: 'sigri-brazier' },
    { id: 'H-6', label: 'South Gate Blower', x: 22.0, y: 19.6, powerKw: 6.2, radiusM: 5.8, active: true, kind: 'tower-blower' },
  ];
  return {
    room,
    mandap,
    doors,
    windows,
    heaters,
    tables: generateTablesForRoom(room, mandap, doors, 42),
  };
}
