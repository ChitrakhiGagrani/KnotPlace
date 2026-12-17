import { Guest, GuestGroup, GuestSide, GuestTag } from '../types/guests';

const FIRST_NAMES_M = [
  'Aarav', 'Vivaan', 'Rohan', 'Aditya', 'Karan', 'Vikram', 'Siddharth', 'Arjun',
  'Rajesh', 'Suresh', 'Mahesh', 'Ramesh', 'Anil', 'Sunil', 'Pradeep', 'Harish',
  'Nikhil', 'Gaurav', 'Manish', 'Deepak', 'Ashok', 'Dinesh', 'Tarun', 'Varun',
  'Kabir', 'Dev', 'Kunal', 'Pranav', 'Mohit', 'Yash',
];

const FIRST_NAMES_F = [
  'Ananya', 'Diya', 'Priya', 'Neha', 'Pooja', 'Kavita', 'Sunita', 'Meera',
  'Asha', 'Usha', 'Rekha', 'Seema', 'Shalini', 'Ritu', 'Nisha', 'Sonal',
  'Aditi', 'Ishita', 'Rhea', 'Sneha', 'Maya', 'Lata', 'Geeta', 'Vandana',
  'Kriti', 'Nandini', 'Tanya', 'Simran', 'Pallavi', 'Shruti',
];

interface GroupTemplate {
  id: string;
  name: string;
  surname?: string;
  side: GuestSide;
  size: number;
  elderlyCount: number;
  wheelchairCount: number;
  vipCount: number;
  youthCount: number;
  separateFrom?: string[];
  preferNear?: string[];
}

const SURNAME_POOL = [
  'Kapoor', 'Mehta', 'Bansal', 'Gupta', 'Agarwal', 'Joshi', 'Saxena', 'Chopra',
  'Sinha', 'Nair', 'Iyer', 'Rao', 'Kulkarni', 'Desai', 'Patel', 'Shah',
  'Srivastava', 'Tiwari', 'Mishra', 'Pandey', 'Dubey', 'Chauhan', 'Rathore', 'Gill',
  'Sethi', 'Arora', 'Ahuja', 'Tandon', 'Bhatnagar', 'Mathur', 'Goel', 'Singhal',
  'Khosla', 'Sood', 'Nanda', 'Chhabra', 'Grover', 'Bedi', 'Dhawan', 'Sahni',
  'Talwar', 'Puri', 'Wadhwa', 'Kukreja', 'Sarin', 'Vohra', 'Oberoi', 'Mittal',
  'Bajaj', 'Jindal', 'Dhingra', 'Luthra', 'Bhasin', 'Bakshi', 'Trehan', 'Bhalla',
];

/**
 * Generates a realistic 400-guest Indian winter wedding roster (~76 groups):
 * ~45 elderly, ~12 wheelchair, ~40 vip, ~80 youth, and 3 explicit rivalry pairs.
 */
export function generateDemo400Guests(): { groups: GuestGroup[]; guests: Guest[] } {
  // Size distribution summing to exactly 400 across 76 groups:
  // 4x10 (40) + 12x8 (96) + 14x6 (84) + 16x5 (80) + 16x4 (64) + 8x3 (24) + 6x2 (12) = 400
  const templates: GroupTemplate[] = [
    // Explicit rivalry pair 1
    {
      id: 'grp-sharma-uncle',
      name: "Sharma Uncle's Family",
      side: 'bride',
      size: 6,
      elderlyCount: 2,
      wheelchairCount: 0,
      vipCount: 0,
      youthCount: 1,
      separateFrom: ['grp-verma-uncle'],
    },
    {
      id: 'grp-verma-uncle',
      name: "Verma Uncle's Family",
      side: 'groom',
      size: 6,
      elderlyCount: 2,
      wheelchairCount: 0,
      vipCount: 0,
      youthCount: 1,
      separateFrom: ['grp-sharma-uncle'],
    },
    // Explicit rivalry pair 2
    {
      id: 'grp-bhatia-cousins',
      name: 'Bhatia Cousin Crew',
      side: 'bride',
      size: 5,
      elderlyCount: 0,
      wheelchairCount: 0,
      vipCount: 0,
      youthCount: 5,
      separateFrom: ['grp-khanna-assoc'],
    },
    {
      id: 'grp-khanna-assoc',
      name: 'Khanna Business Associates',
      side: 'groom',
      size: 5,
      elderlyCount: 1,
      wheelchairCount: 0,
      vipCount: 0,
      youthCount: 0,
      separateFrom: ['grp-bhatia-cousins'],
    },
    // Explicit rivalry pair 3
    {
      id: 'grp-malhotra-inlaws',
      name: 'Malhotra In-Laws',
      side: 'bride',
      size: 4,
      elderlyCount: 2,
      wheelchairCount: 1,
      vipCount: 0,
      youthCount: 0,
      separateFrom: ['grp-chawla-rel'],
    },
    {
      id: 'grp-chawla-rel',
      name: 'Chawla Relatives',
      side: 'groom',
      size: 4,
      elderlyCount: 1,
      wheelchairCount: 0,
      vipCount: 0,
      youthCount: 1,
      separateFrom: ['grp-malhotra-inlaws'],
    },
    // VIP Immediate Families
    {
      id: 'grp-bride-parents',
      name: "Bride's Immediate Family",
      surname: 'Kapoor',
      side: 'bride',
      size: 10,
      elderlyCount: 2,
      wheelchairCount: 0,
      vipCount: 10,
      youthCount: 0,
    },
    {
      id: 'grp-groom-parents',
      name: "Groom's Immediate Family",
      surname: 'Malhotra',
      side: 'groom',
      size: 10,
      elderlyCount: 2,
      wheelchairCount: 0,
      vipCount: 10,
      youthCount: 0,
    },
    {
      id: 'grp-bride-nanihal',
      name: 'Nana-Nani & Mama Family',
      surname: 'Singhania',
      side: 'bride',
      size: 8,
      elderlyCount: 3,
      wheelchairCount: 0,
      vipCount: 6,
      youthCount: 1,
    },
    {
      id: 'grp-groom-dadihal',
      name: 'Dada-Dadi & Chacha Family',
      surname: 'Mehra',
      side: 'groom',
      size: 8,
      elderlyCount: 3,
      wheelchairCount: 0,
      vipCount: 6,
      youthCount: 1,
    },
    {
      id: 'grp-vip-elders-1',
      name: 'Bua-Fufa Senior Clan',
      surname: 'Chatterjee',
      side: 'bride',
      size: 8,
      elderlyCount: 2,
      wheelchairCount: 1,
      vipCount: 4,
      youthCount: 1,
    },
    {
      id: 'grp-vip-elders-2',
      name: 'Tauji-Taiji & Cousins',
      surname: 'Bansal',
      side: 'groom',
      size: 8,
      elderlyCount: 2,
      wheelchairCount: 0,
      vipCount: 4,
      youthCount: 2,
    },
  ];

  // Remaining sizes needed to hit exact counts:
  // Already used: 10(2), 8(4), 6(2), 5(2), 4(2)
  // Need: 10(2), 8(8), 6(12), 5(14), 4(14), 3(8), 2(6) => 64 more groups
  const remainingSizes: number[] = [
    10, 10,
    8, 8, 8, 8, 8, 8, 8, 8,
    6, 6, 6, 6, 6, 6, 6, 6, 6, 6, 6, 6,
    5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5,
    4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4,
    3, 3, 3, 3, 3, 3, 3, 3,
    2, 2, 2, 2, 2, 2,
  ];

  // Current totals from templates above:
  // elderly: 2+2+0+1+2+1+2+2+3+3+2+2 = 22 -> need ~23 more elderly = 45 total
  // wheelchair: 0+0+0+0+1+0+0+0+1+1+1+0 = 4 -> need 8 more wheelchair = 12 total
  // vip: 10+10+6+6+4+4 = 40 -> exact 40 VIPs!
  // youth: 1+1+5+0+0+1+0+0+1+1+1+2 = 13 -> need ~67 more youth = 80 total

  let elderlyRem = 23;
  let wheelchairRem = 10;
  let youthRem = 67;

  remainingSizes.forEach((sz, idx) => {
    const surname = SURNAME_POOL[idx % SURNAME_POOL.length];
    const side: GuestSide = idx % 3 === 0 ? 'bride' : idx % 3 === 1 ? 'groom' : 'mutual';

    let eCnt = 0;
    let wCnt = 0;
    let yCnt = 0;

    // Distribute youth groups cleanly, then consolidate senior families so they fit in warm tables
    if (youthRem > 0 && idx < 13) {
      yCnt = Math.min(sz, youthRem);
      youthRem -= yCnt;
    } else if (elderlyRem > 0 && idx >= 13 && idx <= 20) {
      const take = Math.min(5, elderlyRem, sz);
      eCnt = take;
      elderlyRem -= take;
    } else if (wheelchairRem > 0 && idx > 20 && idx % 3 === 1) {
      wCnt = 1;
      wheelchairRem--;
    }

    if (yCnt === 0 && youthRem > 0 && sz - eCnt - wCnt > 0 && idx > 28) {
      const takeY = Math.min(sz - eCnt - wCnt, youthRem, 2);
      yCnt += takeY;
      youthRem -= takeY;
    }

    const labelSuffix =
      yCnt === sz
        ? 'College Friends'
        : wCnt > 0 || eCnt > 0
        ? 'Extended Family'
        : side === 'mutual'
        ? 'Guests'
        : 'Family';

    templates.push({
      id: `grp-${idx + 1}`,
      name: `${surname} ${labelSuffix}`,
      side,
      size: sz,
      elderlyCount: eCnt,
      wheelchairCount: wCnt,
      vipCount: 0,
      youthCount: yCnt,
    });
  });

  // Top up any tiny remainder of elderly/youth if needed
  for (const t of templates) {
    if (elderlyRem <= 0 && youthRem <= 0 && wheelchairRem <= 0) break;
    if (t.vipCount === 0 && t.youthCount < t.size && elderlyRem > 0 && t.elderlyCount === 0) {
      const add = Math.min(elderlyRem, t.size - t.youthCount - t.wheelchairCount);
      t.elderlyCount += add;
      elderlyRem -= add;
    }
  }

  const groups: GuestGroup[] = [];
  const guests: Guest[] = [];
  let guestCounter = 1;

  for (let gi = 0; gi < templates.length; gi++) {
    const tpl = templates[gi];
    const groupTags = new Set<GuestTag>();
    if (tpl.elderlyCount > 0) groupTags.add('elderly');
    if (tpl.wheelchairCount > 0) groupTags.add('wheelchair');
    if (tpl.vipCount > 0) groupTags.add('vip');
    if (tpl.youthCount > 0) groupTags.add('youth');
    if (groupTags.size === 0) groupTags.add('regular');

    groups.push({
      id: tpl.id,
      name: tpl.name,
      side: tpl.side,
      tags: Array.from(groupTags),
      separateFromGroupIds: tpl.separateFrom ? [...tpl.separateFrom] : [],
      preferNearGroupIds: tpl.preferNear ? [...tpl.preferNear] : [],
    });

    const baseSurname = tpl.surname ?? tpl.name.split(' ')[0].replace(/'s$/, '');
    for (let k = 0; k < tpl.size; k++) {
      const tags: GuestTag[] = [];
      if (k < tpl.wheelchairCount) tags.push('wheelchair');
      if (k < tpl.elderlyCount) tags.push('elderly');
      if (k < tpl.vipCount) tags.push('vip');
      if (tags.length === 0 && k >= tpl.size - tpl.youthCount) tags.push('youth');
      if (tags.length === 0) tags.push('regular');

      const isFemale = (guestCounter + k) % 2 === 1;
      const first = isFemale
        ? FIRST_NAMES_F[(guestCounter + k * 3) % FIRST_NAMES_F.length]
        : FIRST_NAMES_M[(guestCounter + k * 5) % FIRST_NAMES_M.length];

      guests.push({
        id: `gst-${guestCounter}`,
        name: `${first} ${baseSurname}`,
        familyGroupId: tpl.id,
        tags,
        avoidGuestIds: [],
      });
      guestCounter++;
    }
  }

  // Also link lead guests in rival groups via avoidGuestIds for complete coverage
  for (const grp of groups) {
    if (grp.separateFromGroupIds.length === 0) continue;
    const myLead = guests.find((g) => g.familyGroupId === grp.id);
    if (!myLead) continue;
    for (const rivalGrpId of grp.separateFromGroupIds) {
      const rivalLead = guests.find((g) => g.familyGroupId === rivalGrpId);
      if (rivalLead && !myLead.avoidGuestIds.includes(rivalLead.id)) {
        myLead.avoidGuestIds.push(rivalLead.id);
      }
    }
  }

  return { groups, guests };
}
