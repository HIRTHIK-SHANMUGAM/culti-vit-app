"use client";
import "leaflet/dist/leaflet.css";
import * as React from "react";
import L from "leaflet";
import { CircleMarker, MapContainer, Marker, Polygon, Polyline, Popup, TileLayer, Tooltip, useMap } from "react-leaflet";
import type { MapLayers } from "./index";

const plantIcon = L.divIcon({
  className: "",
  html: `<div style="width:30px;height:30px;border-radius:9px;background:#0a1f17;border:2px solid #10b981;display:grid;place-items:center;box-shadow:0 4px 14px rgba(6,19,14,.35)"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#34d399" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 20a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V8l-7 5V8l-7 5V4a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2Z"/></svg></div>`,
  iconSize: [30, 30],
  iconAnchor: [15, 15],
});
const vehicleIcon = (color: string) =>
  L.divIcon({
    className: "",
    html: `<div style="width:24px;height:24px;border-radius:999px;background:${color};border:2px solid #fff;display:grid;place-items:center;box-shadow:0 2px 8px rgba(0,0,0,.3)"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M14 18V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v11a1 1 0 0 0 1 1h2"/><path d="M15 18H9"/><path d="M19 18h2a1 1 0 0 0 1-1v-3.65a1 1 0 0 0-.22-.624l-3.48-4.35A1 1 0 0 0 17.52 8H14"/><circle cx="17" cy="18" r="2"/><circle cx="7" cy="18" r="2"/></svg></div>`,
    iconSize: [24, 24],
    iconAnchor: [12, 12],
  });

function FitBounds({ points, padding }: { points: [number, number][]; padding: number }) {
  const map = useMap();
  const key = points.map((p) => p.join(",")).join("|");
  React.useEffect(() => {
    if (points.length > 1) map.fitBounds(L.latLngBounds(points), { padding: [padding, padding], maxZoom: 15 });
    else if (points.length === 1) map.setView(points[0], 14);
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}

export default function LeafletMap({ layers, height, onTileError, fit = true, center }: { layers: MapLayers; height: number | string; onTileError: () => void; fit?: boolean; center?: [number, number] }) {
  const pts: [number, number][] = [
    ...(layers.markers ?? []).map((m) => [m.lat, m.lng] as [number, number]),
    ...(layers.polygons ?? []).flatMap((p) => p.positions),
    ...(layers.plant ? [[layers.plant.lat, layers.plant.lng] as [number, number]] : []),
  ];
  const c = center ?? pts[0] ?? [11.3, 77.7];
  return (
    <MapContainer center={c} zoom={12} scrollWheelZoom={false} style={{ height, width: "100%" }} attributionControl>
      <TileLayer url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" attribution="&copy; OpenStreetMap contributors" eventHandlers={{ tileerror: onTileError }} />
      {fit && <FitBounds points={pts} padding={36} />}
      {(layers.lines ?? []).map((l) => (
        <Polyline key={l.id} positions={l.positions} pathOptions={{ color: l.color ?? "#257de0", weight: 2.5, dashArray: l.dashed ? "6 6" : undefined, opacity: 0.85 }}>
          {l.label && <Tooltip sticky>{l.label}</Tooltip>}
        </Polyline>
      ))}
      {(layers.polygons ?? []).map((p) => (
        <Polygon key={p.id} positions={p.positions} pathOptions={{ color: p.color ?? "#0f9f6e", weight: p.selected ? 3 : 1.75, fillOpacity: p.selected ? 0.35 : 0.18, dashArray: p.dashed ? "5 5" : undefined }} eventHandlers={p.onClick ? { click: p.onClick } : undefined}>
          {p.label && <Tooltip sticky>{p.label}</Tooltip>}
          {p.popup && <Popup>{p.popup}</Popup>}
        </Polygon>
      ))}
      {(layers.markers ?? []).map((m) =>
        m.kind === "vehicle" ? (
          <Marker key={m.id} position={[m.lat, m.lng]} icon={vehicleIcon(m.color ?? "#257de0")}>
            {m.label && <Tooltip>{m.label}</Tooltip>}
            {m.popup && <Popup>{m.popup}</Popup>}
          </Marker>
        ) : (
          <CircleMarker key={m.id} center={[m.lat, m.lng]} radius={m.radius ?? 7} pathOptions={{ color: "#fff", weight: 2, fillColor: m.color ?? "#0f9f6e", fillOpacity: 1 }} eventHandlers={m.onClick ? { click: m.onClick } : undefined}>
            {m.label && <Tooltip>{m.label}</Tooltip>}
            {m.popup && <Popup>{m.popup}</Popup>}
          </CircleMarker>
        ),
      )}
      {layers.plant && (
        <Marker position={[layers.plant.lat, layers.plant.lng]} icon={plantIcon}>
          <Tooltip permanent direction="right" offset={[16, 0]}>{layers.plant.name}</Tooltip>
        </Marker>
      )}
    </MapContainer>
  );
}
