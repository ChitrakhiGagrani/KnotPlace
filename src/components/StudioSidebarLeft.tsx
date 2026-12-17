import React from 'react';
import {
  DoorOpen,
  Flame,
  Grid2x2,
  MousePointer2,
  Plus,
  Snowflake,
  Thermometer,
  UserPlus,
  Users,
  Wind,
  Accessibility,
  AlertTriangle,
  Sparkles,
} from 'lucide-react';
import type { ArenaLayerFlags, EditorToolMode } from './Arena2DEditor';
import type { RoomConfig } from '../types/venue';

interface StudioSidebarLeftProps {
  room: RoomConfig;
  toolMode: EditorToolMode;
  layers: ArenaLayerFlags;
  show3DThermalFloor: boolean;
  guestCount: number;
  onToolModeChange: (mode: EditorToolMode) => void;
  onToggleLayer: (key: keyof ArenaLayerFlags) => void;
  onToggle3DThermalFloor: () => void;
  onUpdateRoomLive: (patch: Partial<RoomConfig>) => void;
  onCommitRoomChange: (patch: Partial<RoomConfig>, reason: string, refitTables?: boolean) => void;
  onAddLastMinuteRsvp: (size: number) => void;
  onTriggerHeaterOutage: () => void;
  onTriggerWinterGale: () => void;
  onTriggerUncleConflictDemo: () => void;
}

export const StudioSidebarLeft: React.FC<StudioSidebarLeftProps> = ({
  room,
  toolMode,
  layers,
  show3DThermalFloor,
  guestCount,
  onToolModeChange,
  onToggleLayer,
  onToggle3DThermalFloor,
  onUpdateRoomLive,
  onCommitRoomChange,
  onAddLastMinuteRsvp,
  onTriggerHeaterOutage,
  onTriggerWinterGale,
  onTriggerUncleConflictDemo,
}) => {
  const tools: Array<{ id: EditorToolMode; label: string; icon: React.ReactNode }> = [
    { id: 'select', label: 'Select & Drag', icon: <MousePointer2 className="h-3.5 w-3.5" /> },
    { id: 'add-heater', label: 'Place Heater', icon: <Flame className="h-3.5 w-3.5" /> },
    { id: 'add-door', label: 'Place Door', icon: <DoorOpen className="h-3.5 w-3.5" /> },
    { id: 'add-window', label: 'Place Window', icon: <Wind className="h-3.5 w-3.5" /> },
    { id: 'add-table', label: 'Place Table', icon: <Plus className="h-3.5 w-3.5" /> },
  ];

  const layerItems: Array<{ key: keyof ArenaLayerFlags; label: string; icon: React.ReactNode }> = [
    { key: 'heatmap', label: 'Thermal Heatmap', icon: <Thermometer className="h-3.5 w-3.5" /> },
    { key: 'draughtVectors', label: 'Draught Plumes', icon: <Wind className="h-3.5 w-3.5" /> },
    { key: 'partitions', label: 'Dirty Partitions', icon: <Grid2x2 className="h-3.5 w-3.5" /> },
    { key: 'rivalryArcs', label: 'Uncle Conflict Arcs', icon: <Users className="h-3.5 w-3.5" /> },
    { key: 'wheelchairPaths', label: 'Wheelchair Paths', icon: <Accessibility className="h-3.5 w-3.5" /> },
  ];

  return (
    <aside className="flex h-full w-64 shrink-0 flex-col overflow-y-auto border-r border-[#2A334D] bg-[#121827] text-xs">
      {/* Placement Tools */}
      <section className="border-b border-[#2A334D] p-3.5">
        <div className="mb-2.5 flex items-center justify-between">
          <h2 className="font-sans text-xs font-semibold text-[#F5EFE6]">Arena Tools</h2>
          <span className="text-[11px] text-[#A7B0C4]">2D Canvas</span>
        </div>
        <div className="grid grid-cols-1 gap-1.5">
          {tools.map((tool) => {
            const active = toolMode === tool.id;
            return (
              <button
                key={tool.id}
                type="button"
                onClick={() => onToolModeChange(tool.id)}
                className={`flex items-center gap-2 rounded-md border px-2.5 py-1.5 text-left font-medium transition-colors ${
                  active
                    ? 'border-[#E89B2D] bg-[#E89B2D]/15 text-[#FFF3D6]'
                    : 'border-[#2A334D]/80 bg-[#171D2E] text-[#A7B0C4] hover:border-[#3D4A6E] hover:text-[#F5EFE6]'
                }`}
              >
                <span className={active ? 'text-[#E89B2D]' : 'text-[#A7B0C4]'}>{tool.icon}</span>
                <span>{tool.label}</span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Room Dimensions & Winter Climate */}
      <section className="border-b border-[#2A334D] p-3.5 space-y-3">
        <h2 className="font-sans text-xs font-semibold text-[#F5EFE6]">Room &amp; Winter Climate</h2>

        <div className="space-y-1">
          <div className="flex justify-between text-[11px] text-[#A7B0C4]">
            <span>Hall Width</span>
            <span className="font-medium text-[#F5EFE6] tabular-nums">{room.widthM}m</span>
          </div>
          <input
            type="range"
            min={24}
            max={46}
            step={1}
            value={room.widthM}
            onChange={(e) => onUpdateRoomLive({ widthM: Number(e.target.value) })}
            onPointerUp={(e) =>
              onCommitRoomChange(
                { widthM: Number((e.target as HTMLInputElement).value) },
                'Adjusted room width',
                true,
              )
            }
            className="w-full accent-[#E89B2D]"
          />
        </div>

        <div className="space-y-1">
          <div className="flex justify-between text-[11px] text-[#A7B0C4]">
            <span>Hall Depth</span>
            <span className="font-medium text-[#F5EFE6] tabular-nums">{room.heightM}m</span>
          </div>
          <input
            type="range"
            min={18}
            max={34}
            step={1}
            value={room.heightM}
            onChange={(e) => onUpdateRoomLive({ heightM: Number(e.target.value) })}
            onPointerUp={(e) =>
              onCommitRoomChange(
                { heightM: Number((e.target as HTMLInputElement).value) },
                'Adjusted room depth',
                true,
              )
            }
            className="w-full accent-[#E89B2D]"
          />
        </div>

        <div className="space-y-1">
          <div className="flex justify-between text-[11px] text-[#A7B0C4]">
            <span className="flex items-center gap-1">
              <Snowflake className="h-3 w-3 text-[#63D2EB]" /> Outdoor Night Temp
            </span>
            <span className="font-medium text-[#63D2EB] tabular-nums">{room.outdoorTempC}°C</span>
          </div>
          <input
            type="range"
            min={0}
            max={14}
            step={0.5}
            value={room.outdoorTempC}
            onChange={(e) => onUpdateRoomLive({ outdoorTempC: Number(e.target.value) })}
            onPointerUp={(e) =>
              onCommitRoomChange(
                { outdoorTempC: Number((e.target as HTMLInputElement).value) },
                'Outdoor temperature shift',
              )
            }
            className="w-full accent-[#3BA9C4]"
          />
        </div>

        <div className="space-y-1">
          <div className="flex justify-between text-[11px] text-[#A7B0C4]">
            <span>Base Ambient Temp</span>
            <span className="font-medium text-[#F5EFE6] tabular-nums">{room.baseAmbientC}°C</span>
          </div>
          <input
            type="range"
            min={13}
            max={21}
            step={0.5}
            value={room.baseAmbientC}
            onChange={(e) => onUpdateRoomLive({ baseAmbientC: Number(e.target.value) })}
            onPointerUp={(e) =>
              onCommitRoomChange(
                { baseAmbientC: Number((e.target as HTMLInputElement).value) },
                'Base hall ambient adjustment',
              )
            }
            className="w-full accent-[#E89B2D]"
          />
        </div>
      </section>

      {/* Heatmap & Overlay Layers */}
      <section className="border-b border-[#2A334D] p-3.5 space-y-2">
        <h2 className="font-sans text-xs font-semibold text-[#F5EFE6]">Visual Overlays</h2>
        <div className="space-y-1">
          {layerItems.map((item) => {
            const on = layers[item.key];
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => onToggleLayer(item.key)}
                className="flex w-full items-center justify-between rounded-md px-2 py-1.5 text-left transition-colors hover:bg-[#171D2E]"
              >
                <span className="flex items-center gap-2 text-[#D5DDF0]">
                  <span className={on ? 'text-[#E89B2D]' : 'text-[#64708C]'}>{item.icon}</span>
                  {item.label}
                </span>
                <span
                  className={`h-2 w-2 rounded-full ${on ? 'bg-[#34B37E]' : 'bg-[#2A334D]'}`}
                />
              </button>
            );
          })}
          <button
            type="button"
            onClick={onToggle3DThermalFloor}
            className="flex w-full items-center justify-between rounded-md px-2 py-1.5 text-left transition-colors hover:bg-[#171D2E]"
          >
            <span className="flex items-center gap-2 text-[#D5DDF0]">
              <Sparkles className={`h-3.5 w-3.5 ${show3DThermalFloor ? 'text-[#E89B2D]' : 'text-[#64708C]'}`} />
              3D Thermal Floor
            </span>
            <span
              className={`h-2 w-2 rounded-full ${show3DThermalFloor ? 'bg-[#34B37E]' : 'bg-[#2A334D]'}`}
            />
          </button>
        </div>
      </section>

      {/* Live Stress & Chaos Scenarios */}
      <section className="p-3.5 space-y-2">
        <div className="flex items-center justify-between">
          <h2 className="font-sans text-xs font-semibold text-[#F5EFE6]">Wedding Day Stress Tests</h2>
          <span className="text-[11px] text-[#34B37E] tabular-nums">{guestCount} guests</span>
        </div>
        <button
          type="button"
          onClick={() => onAddLastMinuteRsvp(8)}
          className="flex w-full items-center gap-2 rounded-md border border-[#34B37E]/40 bg-[#34B37E]/12 px-2.5 py-2 text-left font-medium text-[#A9F0CF] transition-colors hover:bg-[#34B37E]/20"
        >
          <UserPlus className="h-3.5 w-3.5 shrink-0 text-[#34B37E]" />
          <span>+8 Last-Minute RSVP Family</span>
        </button>

        <button
          type="button"
          onClick={onTriggerWinterGale}
          className="flex w-full items-center gap-2 rounded-md border border-[#3BA9C4]/40 bg-[#3BA9C4]/12 px-2.5 py-2 text-left font-medium text-[#A6E5F5] transition-colors hover:bg-[#3BA9C4]/20"
        >
          <Wind className="h-3.5 w-3.5 shrink-0 text-[#3BA9C4]" />
          <span>Open Doors + Cold Gale</span>
        </button>

        <button
          type="button"
          onClick={onTriggerHeaterOutage}
          className="flex w-full items-center gap-2 rounded-md border border-[#E89B2D]/40 bg-[#E89B2D]/12 px-2.5 py-2 text-left font-medium text-[#FFE0A6] transition-colors hover:bg-[#E89B2D]/20"
        >
          <Flame className="h-3.5 w-3.5 shrink-0 text-[#E89B2D]" />
          <span>Fail One West Heater</span>
        </button>

        <button
          type="button"
          onClick={onTriggerUncleConflictDemo}
          className="flex w-full items-center gap-2 rounded-md border border-[#D94148]/40 bg-[#D94148]/12 px-2.5 py-2 text-left font-medium text-[#FBB8BC] transition-colors hover:bg-[#D94148]/20"
        >
          <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-[#D94148]" />
          <span>Seat Rival Uncles Together</span>
        </button>
      </section>
    </aside>
  );
};
