import { Guest, GuestGroup, SolverResult } from '../types/guests';
import { VenueLayout } from '../types/venue';
import { evaluateVenueTables } from './spatialScore';
import { lintSeatingLayout } from './conflictLinter';
import { ThermalConfig } from './thermalField';

export interface ExportBundleInput {
  venue: VenueLayout;
  groups: GuestGroup[];
  guests: Guest[];
  assignments: Record<string, string[]>;
  unassignedGuestIds: string[];
  thermalConfig?: Partial<ThermalConfig>;
  lastResult?: SolverResult | null;
}

function escapeCsvCell(val: string): string {
  if (/[",\r\n]/.test(val)) {
    return `"${val.replace(/"/g, '""')}"`;
  }
  return val;
}

function downloadBlob(content: string, mime: string, filename: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function slugifyName(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'venue-layout';
}

/**
 * 1. Venue & Seating Backup (.json) — preserves top-level layout schema + guest/thermal state.
 */
export function exportVenueAndSeatingJson(input: ExportBundleInput): void {
  const payload = {
    ...input.venue,
    thermalConfig: input.thermalConfig,
    guests: input.guests,
    groups: input.groups,
    assignments: input.assignments,
    unassignedGuestIds: input.unassignedGuestIds,
  };
  downloadBlob(
    JSON.stringify(payload, null, 2),
    'application/json',
    `${slugifyName(input.venue.name)}-backup.json`
  );
}

/**
 * 2. Seating Directory (.csv) — RFC-4180 CSV sorted by table, followed by Overflow guests.
 */
export function buildSeatingCsv(input: ExportBundleInput): string {
  const { venue, groups, guests, assignments, unassignedGuestIds, thermalConfig } = input;
  const metrics = evaluateVenueTables(venue, thermalConfig);
  const lint = lintSeatingLayout({
    layout: venue,
    groups,
    guests,
    assignments,
    unassignedGuestIds,
    metrics,
    thermalConfig,
  });

  const guestMap = new Map(guests.map((g) => [g.id, g]));
  const groupMap = new Map(groups.map((g) => [g.id, g]));

  const rows: string[][] = [
    ['Table', 'Guest Name', 'Family Group', 'Side', 'Tags', 'Temp (°C)', 'Draught (m/s)', 'Status'],
  ];

  const sortedTables = [...venue.tables].sort((a, b) => a.label.localeCompare(b.label));
  const seatedIds = new Set<string>();

  for (const tbl of sortedTables) {
    const gIds = assignments[tbl.id] ?? [];
    const m = metrics[tbl.id];
    const tableConflicts = lint.tableConflictMap[tbl.id] ?? [];
    const tempStr = m ? m.temperatureC.toFixed(1) : '16.0';
    const draughtStr = m ? m.draughtSpeedMs.toFixed(2) : '0.00';

    for (const gid of gIds) {
      seatedIds.add(gid);
      const gst = guestMap.get(gid);
      if (!gst) continue;
      const grp = groupMap.get(gst.familyGroupId);
      const guestConflict = tableConflicts.find((c) => c.affectedGuestIds.includes(gid));
      const status = guestConflict ? `Conflict: ${guestConflict.type}` : 'Seated';

      rows.push([
        tbl.label,
        gst.name,
        grp?.name ?? 'Individual',
        grp?.side ?? 'mutual',
        gst.tags.join('; '),
        tempStr,
        draughtStr,
        status,
      ]);
    }
  }

  for (const gst of guests) {
    if (seatedIds.has(gst.id)) continue;
    const grp = groupMap.get(gst.familyGroupId);
    rows.push([
      'Overflow',
      gst.name,
      grp?.name ?? 'Individual',
      grp?.side ?? 'mutual',
      gst.tags.join('; '),
      '-',
      '-',
      'Unassigned',
    ]);
  }

  return rows.map((row) => row.map(escapeCsvCell).join(',')).join('\r\n');
}

export function exportSeatingDirectoryCsv(input: ExportBundleInput): void {
  const csv = buildSeatingCsv(input);
  downloadBlob(
    csv,
    'text/csv;charset=utf-8',
    `${slugifyName(input.venue.name)}-seating-directory.csv`
  );
}

/**
 * 3. Printable Banquet Chart (light-background print / Save PDF view).
 */
export function printBanquetChart(input: ExportBundleInput): boolean {
  const { venue, groups, guests, assignments, unassignedGuestIds, thermalConfig, lastResult } = input;
  const metrics = evaluateVenueTables(venue, thermalConfig);
  const lint = lintSeatingLayout({
    layout: venue,
    groups,
    guests,
    assignments,
    unassignedGuestIds,
    metrics,
    thermalConfig,
  });

  const guestMap = new Map(guests.map((g) => [g.id, g]));
  const groupMap = new Map(groups.map((g) => [g.id, g]));
  const sortedTables = [...venue.tables].sort((a, b) => a.label.localeCompare(b.label));
  const seatedIds = new Set<string>();

  const tableCardsHtml = sortedTables
    .map((tbl) => {
      const gIds = assignments[tbl.id] ?? [];
      const m = metrics[tbl.id];
      const hasConflict = (lint.tableConflictMap[tbl.id]?.length ?? 0) > 0;
      const itemsHtml = gIds
        .map((gid) => {
          seatedIds.add(gid);
          const gst = guestMap.get(gid);
          if (!gst) return '';
          const grp = groupMap.get(gst.familyGroupId);
          const tags = gst.tags.filter((t) => t !== 'regular').join(', ');
          return `<li><strong>${escapeHtml(gst.name)}</strong> <span class="muted">(${escapeHtml(grp?.name ?? '')})</span>${tags ? ` <span class="tag">${escapeHtml(tags.toUpperCase())}</span>` : ''}</li>`;
        })
        .join('');

      return `
        <div class="card ${hasConflict ? 'card-conflict' : ''}">
          <div class="card-head">
            <span><strong>${escapeHtml(tbl.label)}</strong> (${gIds.length}/${tbl.capacity})</span>
            <span class="meta">${m ? `${m.temperatureC.toFixed(1)}°C · ${m.draughtSpeedMs.toFixed(1)} m/s` : ''}</span>
          </div>
          ${gIds.length > 0 ? `<ul>${itemsHtml}</ul>` : `<div class="empty">Empty Table</div>`}
        </div>
      `;
    })
    .join('');

  const overflowGuests = guests.filter((g) => !seatedIds.has(g.id));
  const overflowHtml =
    overflowGuests.length > 0
      ? `
    <div class="overflow">
      <h2>Overflow / Unassigned (${overflowGuests.length})</h2>
      <ul>
        ${overflowGuests
          .map((g) => {
            const grp = groupMap.get(g.familyGroupId);
            return `<li><strong>${escapeHtml(g.name)}</strong> (${escapeHtml(grp?.name ?? '')}) — ${escapeHtml(g.tags.join(', '))}</li>`;
          })
          .join('')}
      </ul>
    </div>
  `
      : '';

  const seatedCount = seatedIds.size;
  const html = `<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(venue.name)} — Banquet Seating Chart</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; color: #0f172a; background: #ffffff; margin: 24px; }
    h1 { font-size: 20px; margin: 0 0 6px; }
    .summary { display: flex; flex-wrap: wrap; gap: 16px; padding: 10px 14px; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; margin-bottom: 18px; font-size: 12px; }
    .grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px; }
    .card { border: 1px solid #cbd5e1; border-radius: 8px; padding: 10px; break-inside: avoid; background: #fff; }
    .card-conflict { border-color: #ef4444; background: #fef2f2; }
    .card-head { display: flex; justify-content: space-between; align-items: center; border-bottom: 1px solid #e2e8f0; padding-bottom: 5px; margin-bottom: 6px; font-size: 12px; }
    .meta { font-size: 10.5px; color: #475569; }
    ul { margin: 0; padding-left: 16px; font-size: 11px; line-height: 1.45; }
    .muted { color: #64748b; }
    .tag { display: inline-block; padding: 0 4px; border-radius: 4px; background: #fef3c7; color: #92400e; font-size: 9px; font-weight: 700; }
    .empty { font-size: 11px; color: #94a3b8; font-style: italic; }
    .overflow { margin-top: 20px; padding: 12px; border: 1px solid #f59e0b; border-radius: 8px; background: #fffbeb; }
    .overflow h2 { font-size: 14px; margin: 0 0 8px; }
    @media print { body { margin: 12px; } .grid { grid-template-columns: repeat(3, minmax(0, 1fr)); } }
  </style>
</head>
<body>
  <h1>${escapeHtml(venue.name)} — Banquet Seating Directory</h1>
  <div class="summary">
    <span><strong>Hall:</strong> ${venue.hall.width}m × ${venue.hall.length}m</span>
    <span><strong>Seated:</strong> ${seatedCount}/${guests.length}</span>
    <span><strong>Conflicts:</strong> ${lint.totalHardConflicts}</span>
    <span><strong>Elderly Warm:</strong> ${lastResult ? `${lastResult.elderlyWarmPct}%` : 'N/A'}</span>
    <span><strong>Families Intact:</strong> ${lastResult ? `${lastResult.familiesIntactPct}%` : 'N/A'}</span>
  </div>
  <div class="grid">${tableCardsHtml}</div>
  ${overflowHtml}
</body>
</html>`;

  const win = window.open('', '_blank', 'width=1024,height=768');
  if (!win) return false;
  win.document.open();
  win.document.write(html);
  win.document.close();
  win.focus();
  setTimeout(() => win.print(), 200);
  return true;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
