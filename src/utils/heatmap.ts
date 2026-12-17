import { Guest, GuestGroup } from '../types/guests';
import { TableSpatialMetrics } from '../engine/spatialScore';

function lerpHex(hexA: string, hexB: string, t: number): string {
  const clamped = Math.max(0, Math.min(1, t));
  const a = parseInt(hexA.slice(1), 16);
  const b = parseInt(hexB.slice(1), 16);
  const ar = (a >> 16) & 255;
  const ag = (a >> 8) & 255;
  const ab = a & 255;
  const br = (b >> 16) & 255;
  const bg = (b >> 8) & 255;
  const bb = b & 255;
  const rr = Math.round(ar + (br - ar) * clamped);
  const rg = Math.round(ag + (bg - ag) * clamped);
  const rb = Math.round(ab + (bb - ab) * clamped);
  return `#${((1 << 24) + (rr << 16) + (rg << 8) + rb).toString(16).slice(1)}`;
}

/**
 * Maps a table's thermal / draught metrics to a smooth cool-blue -> amber -> red tint.
 */
export function getWarmthTableColor(metrics?: TableSpatialMetrics): string {
  if (!metrics) return '#fef3c7';
  if (metrics.inDraughtZone) {
    // Cool blue gradient for winter draught zones
    return lerpHex('#93c5fd', '#3b82f6', Math.min(1, (metrics.draughtRisk - 0.35) / 0.5));
  }
  const w = metrics.warmthScore;
  if (w < 0.25) return lerpHex('#dbeafe', '#fef3c7', w / 0.25);
  if (w < 0.6) return lerpHex('#fef3c7', '#fbbf24', (w - 0.25) / 0.35);
  return lerpHex('#fbbf24', '#ef4444', (w - 0.6) / 0.4);
}

/**
 * Maps assigned guests at a table to a dominant tag/side tint for Group Heatmap mode.
 */
export function getGroupTableColor(
  guestIds: string[],
  guestMap: Map<string, Guest>,
  groupMap: Map<string, GuestGroup>
): string {
  if (!guestIds || guestIds.length === 0) return '#e2e8f0';

  let wheelchair = 0;
  let vip = 0;
  let elderly = 0;
  let youth = 0;
  let bride = 0;
  let groom = 0;

  for (const gid of guestIds) {
    const g = guestMap.get(gid);
    if (!g) continue;
    if (g.tags.includes('wheelchair')) wheelchair++;
    if (g.tags.includes('vip')) vip++;
    if (g.tags.includes('elderly')) elderly++;
    if (g.tags.includes('youth')) youth++;
    const grp = groupMap.get(g.familyGroupId);
    if (grp?.side === 'bride') bride++;
    if (grp?.side === 'groom') groom++;
  }

  if (wheelchair > 0) return '#7dd3fc'; // Sky blue for accessible wheelchair tables
  if (vip >= guestIds.length * 0.4) return '#fcd34d'; // Royal gold for VIPs
  if (elderly >= 2) return '#fdba74'; // Warm peach/amber for seniors
  if (youth >= guestIds.length * 0.5) return '#a5b4fc'; // Indigo for youth/friends
  if (bride > groom) return '#f9a8d4'; // Blush rose for bride side
  if (groom > bride) return '#99f6e4'; // Mint teal for groom side
  return '#bbf7d0'; // Sage green for mutual/regular
}
