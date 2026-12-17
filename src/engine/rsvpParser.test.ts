import { GuestGroup } from '../types/guests';
import { parseRsvpMessages } from './rsvpParser';

interface RsvpTestReport {
  name: string;
  passed: boolean;
  details: string;
}

function assert(cond: boolean, msg: string) {
  if (!cond) throw new Error(msg);
}

function runCase(name: string, fn: () => string): RsvpTestReport {
  try {
    return { name, passed: true, details: fn() };
  } catch (err) {
    return {
      name,
      passed: false,
      details: err instanceof Error ? err.message : String(err),
    };
  }
}

export function runAllRsvpTests(): RsvpTestReport[] {
  const reports: RsvpTestReport[] = [];

  // 1. "Sharma ji + 4, 2 elderly, 1 wheelchair, bride side"
  reports.push(
    runCase('1. Single Family with +N & Tag Counts', () => {
      const parsed = parseRsvpMessages('Sharma ji + 4, 2 elderly, 1 wheelchair, bride side');
      assert(parsed.length === 1, `Expected 1 group, got ${parsed.length}`);
      const e = parsed[0];
      assert(e.headcount === 5, `Expected headcount 5, got ${e.headcount}`);
      assert(e.tagCounts.elderly === 2, `Expected elderly=2, got ${e.tagCounts.elderly}`);
      assert(e.tagCounts.wheelchair === 1, `Expected wheelchair=1, got ${e.tagCounts.wheelchair}`);
      assert(e.side === 'bride', `Expected bride side, got ${e.side}`);
      return `${e.name}: ${e.headcount} guests, elderly=${e.tagCounts.elderly}, wheelchair=${e.tagCounts.wheelchair}, side=${e.side}`;
    })
  );

  // 2. "Verma Uncle family of 3, VIP, keep away from Kapoor"
  reports.push(
    runCase('2. VIP + Existing Group Rivalry Fuzzy Match', () => {
      const existingGroups: GuestGroup[] = [
        {
          id: 'grp-kapoor-1',
          name: "Kapoor Uncle's Family",
          side: 'groom',
          tags: ['vip'],
          separateFromGroupIds: [],
          preferNearGroupIds: [],
        },
      ];
      const parsed = parseRsvpMessages(
        'Verma Uncle family of 3, VIP, keep away from Kapoor',
        existingGroups
      );
      assert(parsed.length === 1, `Expected 1 group, got ${parsed.length}`);
      const e = parsed[0];
      assert(e.headcount === 3, `Expected headcount 3, got ${e.headcount}`);
      assert(e.tags.includes('vip'), 'Expected vip tag');
      assert(
        e.separateFromGroupIds.includes('grp-kapoor-1'),
        'Expected separateFromGroupIds to link grp-kapoor-1'
      );
      return `${e.name}: ${e.headcount} guests, VIP, linked rival ${e.matchedRivalNames.join(', ')}`;
    })
  );

  // 3. Multi-line batch of 3 families including "Rohan & Priya, college friends"
  reports.push(
    runCase('3. Multi-Line Batch of 3 Families', () => {
      const batch = [
        'Gupta uncle with wife and 2 kids, 1 elderly, groom side',
        'Rohan & Priya, college friends',
        'Bansal family (6), VIP, avoid Gupta',
      ].join('\n');

      const parsed = parseRsvpMessages(batch);
      assert(parsed.length === 3, `Expected 3 groups, got ${parsed.length}`);
      assert(parsed[0].headcount === 4, `Expected Gupta headcount 4, got ${parsed[0].headcount}`);
      assert(parsed[0].side === 'groom', `Expected groom side, got ${parsed[0].side}`);
      assert(parsed[0].tagCounts.elderly === 1, `Expected elderly=1, got ${parsed[0].tagCounts.elderly}`);

      assert(parsed[1].headcount === 2, `Expected Rohan & Priya headcount 2, got ${parsed[1].headcount}`);
      assert(parsed[1].tags.includes('youth'), 'Expected youth tag for college friends');

      assert(parsed[2].headcount === 6, `Expected Bansal headcount 6, got ${parsed[2].headcount}`);
      assert(parsed[2].tags.includes('vip'), 'Expected vip tag for Bansal');
      assert(
        parsed[2].separateFromTempIds.includes(parsed[0].tempId),
        'Expected intra-batch rivalry link Bansal <-> Gupta'
      );

      return `Parsed 3 families cleanly (${parsed[0].headcount}, ${parsed[1].headcount}, ${parsed[2].headcount} guests + intra-batch rivalry)`;
    })
  );

  return reports;
}
