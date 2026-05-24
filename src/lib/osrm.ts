import type { LatLon } from "./geo";

// 開発用: OSRM公式デモ (本番利用はToS違反)
// 本番では OpenRouteService または GraphHopper に差し替え。
const OSRM_BASE = process.env.OSRM_BASE_URL ?? "https://router.project-osrm.org";
const PROFILE = "foot";

export type Snapped = LatLon & { snapDistanceM: number };

export interface RouteResult {
  distanceM: number;
  durationS: number;
  geometry: GeoJSON.LineString;
}

async function osrmFetch(path: string): Promise<any> {
  const res = await fetch(`${OSRM_BASE}${path}`, {
    headers: { "User-Agent": "gururi/0.1" },
  });
  if (!res.ok) throw new Error(`OSRM ${res.status}: ${await res.text()}`);
  return res.json();
}

export async function osrmNearest(p: LatLon): Promise<Snapped | null> {
  const data = await osrmFetch(`/nearest/v1/${PROFILE}/${p.lon},${p.lat}`);
  if (data.code !== "Ok" || !data.waypoints?.[0]) return null;
  const wp = data.waypoints[0];
  return { lat: wp.location[1], lon: wp.location[0], snapDistanceM: wp.distance };
}

export async function osrmRoute(coords: LatLon[]): Promise<RouteResult | null> {
  const coordsStr = coords.map((c) => `${c.lon},${c.lat}`).join(";");
  const data = await osrmFetch(
    `/route/v1/${PROFILE}/${coordsStr}?continue_straight=true&overview=full&geometries=geojson`,
  );
  if (data.code !== "Ok" || !data.routes?.[0]) return null;
  const r = data.routes[0];
  return { distanceM: r.distance, durationS: r.duration, geometry: r.geometry };
}
