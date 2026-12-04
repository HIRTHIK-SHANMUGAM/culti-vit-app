/** Simulated geography used across the demo. All places are fictional. */
export const PLANT = { name: "FibreFlow Processing Unit 1 (demo site)", lat: 11.302, lng: 77.705 };

export const GEO = {
  state: "Tamil Nadu",
  districts: [
    {
      name: "Vellanur",
      taluks: [
        { name: "Vellanur North", villages: [{ name: "Pudhupalayam", lat: 11.352, lng: 77.662 }, { name: "Karuppur", lat: 11.371, lng: 77.704 }, { name: "Sengulam", lat: 11.338, lng: 77.741 }] },
        { name: "Thenkarai", villages: [{ name: "Thenkarai", lat: 11.268, lng: 77.648 }, { name: "Mallipatti", lat: 11.243, lng: 77.689 }] },
      ],
    },
    {
      name: "Kodaimalai",
      taluks: [
        { name: "Kodaimalai East", villages: [{ name: "Arasur", lat: 11.287, lng: 77.781 }, { name: "Velampatti", lat: 11.319, lng: 77.812 }] },
        { name: "Ponnur", villages: [{ name: "Ponnur", lat: 11.228, lng: 77.758 }, { name: "Kilakarai", lat: 11.205, lng: 77.721 }] },
      ],
    },
  ],
};

export type Village = { name: string; lat: number; lng: number; taluk: string; district: string };
export const VILLAGES: Village[] = GEO.districts.flatMap((d) => d.taluks.flatMap((t) => t.villages.map((v) => ({ ...v, taluk: t.name, district: d.name }))));

export function haversineKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const R = 6371;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const x = Math.sin(dLat / 2) ** 2 + Math.cos((a.lat * Math.PI) / 180) * Math.cos((b.lat * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(x));
}

/** Builds a slightly irregular quadrilateral boundary of the given area (acres) around a centre. */
export function parcelPolygon(lat: number, lng: number, acres: number, skew = 0.15): [number, number][] {
  const side = Math.sqrt(acres * 4046.86); // metres
  const dLat = side / 2 / 111_320;
  const dLng = side / 2 / (111_320 * Math.cos((lat * Math.PI) / 180));
  return [
    [lat + dLat, lng - dLng * (1 - skew)],
    [lat + dLat * (1 - skew / 2), lng + dLng],
    [lat - dLat, lng + dLng * (1 + skew / 3)],
    [lat - dLat * (1 + skew / 4), lng - dLng],
  ];
}
