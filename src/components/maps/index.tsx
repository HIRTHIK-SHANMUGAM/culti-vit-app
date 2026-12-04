"use client";
import * as React from "react";
import dynamic from "next/dynamic";
import { MapPinOff } from "lucide-react";
import { cn } from "@/lib/utils";

export type MapMarker = { id: string; lat: number; lng: number; label?: string; popup?: React.ReactNode; color?: string; kind?: "point" | "vehicle"; radius?: number; onClick?: () => void };
export type MapPolygon = { id: string; positions: [number, number][]; label?: string; popup?: React.ReactNode; color?: string; dashed?: boolean; selected?: boolean; onClick?: () => void };
export type MapLine = { id: string; positions: [number, number][]; label?: string; color?: string; dashed?: boolean };
export type MapLayers = { markers?: MapMarker[]; polygons?: MapPolygon[]; lines?: MapLine[]; plant?: { lat: number; lng: number; name: string } };
export type LegendItem = { label: string; color: string; shape?: "dot" | "area" | "line" };

const LeafletMap = dynamic(() => import("./leaflet-map"), { ssr: false, loading: () => <div className="bg-grid-light h-full w-full animate-pulse bg-sunken" /> });

/**
 * Map with graceful fallback: if map tiles cannot load (offline / blocked) the positions remain
 * visible on a neutral grid and a note explains that the base map is unavailable.
 */
export function GeoMap({ layers, height = 420, legend, className, note, fit, center }: { layers: MapLayers; height?: number | string; legend?: LegendItem[]; className?: string; note?: React.ReactNode; fit?: boolean; center?: [number, number] }) {
  const [tilesFailed, setTilesFailed] = React.useState(false);
  const failed = React.useRef(0);
  const onTileError = React.useCallback(() => { failed.current += 1; if (failed.current > 3) setTilesFailed(true); }, []);
  return (
    <div className={cn("relative overflow-hidden rounded-xl border border-line", tilesFailed && "bg-grid-light", className)} style={{ height }}>
      <LeafletMap layers={layers} height="100%" onTileError={onTileError} fit={fit} center={center} />
      {legend && legend.length > 0 && (
        <div className="pointer-events-none absolute bottom-3 left-3 z-[500] flex max-w-[70%] flex-wrap gap-x-3 gap-y-1 rounded-lg border border-line bg-surface/95 px-2.5 py-1.5 text-[11px] text-ink-2 shadow-sm backdrop-blur">
          {legend.map((l) => (
            <span key={l.label} className="flex items-center gap-1.5">
              <span className={cn("inline-block", l.shape === "area" ? "size-2.5 rounded-[3px] border" : l.shape === "line" ? "h-0.5 w-3" : "size-2.5 rounded-full")} style={{ background: l.shape === "area" ? l.color + "40" : l.color, borderColor: l.color }} />
              {l.label}
            </span>
          ))}
        </div>
      )}
      {(note || tilesFailed) && (
        <div className="pointer-events-none absolute right-3 top-3 z-[500] flex max-w-xs items-start gap-1.5 rounded-lg border border-line bg-surface/95 px-2.5 py-1.5 text-[11px] text-ink-2 shadow-sm">
          {tilesFailed && <MapPinOff className="mt-px size-3.5 shrink-0 text-warn" />}
          <span>{tilesFailed ? "Base map tiles could not load (offline?). Positions are still shown." : note}</span>
        </div>
      )}
    </div>
  );
}
