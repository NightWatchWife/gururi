/**
 * ループルート生成アルゴリズムの検証スクリプト
 *
 * OSRM公式デモ(router.project-osrm.org)を叩いて、
 * 指定地点(TEST_LOCATIONS)起点で 1/3/5km × waypoint数 3/4/5 の組み合わせを試し、
 * 距離誤差・失敗率・APIコール数を計測する。
 *
 * 出力:
 *   scripts/out/summary.csv          各試行の結果一覧
 *   scripts/out/routes.geojson       全成功ルートのFeatureCollection
 *   scripts/out/<label>.geojson      各ルート単体
 */

import { writeFile, mkdir } from "node:fs/promises";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

// ─── 設定 ─────────────────────────────────────────────────────────

const OSRM_BASE = "http://router.project-osrm.org";
const PROFILE = "foot";

// テスト地点。手元の地域で検証するならここを書き換えればOK。
const TEST_LOCATIONS: TestLocation[] = [
  { name: "tokyo_station", label: "東京駅", lat: 35.6812, lon: 139.7671 },
];

const TARGET_DISTANCES_KM = [1, 3, 5];
const WAYPOINT_COUNTS = [3, 4, 5];
const ATTEMPTS_PER_CONFIG = 3; // 開始角度を変えて何回試すか
const MAX_RETRIES_PER_ATTEMPT = 3; // 半径スケーリングのリトライ回数
const ROUTE_FACTOR = 1.3; // 道路距離 ≈ 幾何円周 × この値
const SNAP_THRESHOLD_M = 300; // waypointスナップ距離がこれ以上なら破棄
const TARGET_ERROR_TOLERANCE = 0.15; // ±15%以内なら採用
const OSRM_REQUEST_DELAY_MS = 1100; // 公式デモのレート制限を尊重 (1req/sec相当)

// ─── 型 ───────────────────────────────────────────────────────────

type LatLon = { lat: number; lon: number };
type TestLocation = LatLon & { name: string; label: string };
type Snapped = LatLon & { snapDistanceM: number };

interface RouteResult {
  distanceM: number;
  durationS: number;
  geometry: GeoJSON.LineString;
}

interface AttemptResult {
  locationName: string;
  targetKm: number;
  waypointCount: number;
  attemptIdx: number;
  startAngleDeg: number;
  direction: 1 | -1;
  retries: number;
  apiCalls: number;
  status: "ok" | "snap_failed" | "route_failed";
  actualKm?: number;
  errorRatio?: number;
  durationMin?: number;
  finalRadiusM?: number;
  waypointsUsed?: number;
  routeGeoJson?: GeoJSON.LineString;
  waypointsGeoJson?: GeoJSON.Point[];
}

// ─── 幾何ヘルパ ───────────────────────────────────────────────────

const R_EARTH = 6371000;
const toRad = (d: number) => (d * Math.PI) / 180;
const toDeg = (r: number) => (r * 180) / Math.PI;

function pointAtBearing(origin: LatLon, distanceM: number, bearingDeg: number): LatLon {
  const δ = distanceM / R_EARTH;
  const θ = toRad(bearingDeg);
  const φ1 = toRad(origin.lat);
  const λ1 = toRad(origin.lon);
  const φ2 = Math.asin(Math.sin(φ1) * Math.cos(δ) + Math.cos(φ1) * Math.sin(δ) * Math.cos(θ));
  const λ2 =
    λ1 + Math.atan2(Math.sin(θ) * Math.sin(δ) * Math.cos(φ1), Math.cos(δ) - Math.sin(φ1) * Math.sin(φ2));
  return { lat: toDeg(φ2), lon: toDeg(λ2) };
}

// ─── OSRM クライアント ────────────────────────────────────────────

let apiCallCount = 0;
const sleep = (ms: number) => new Promise((res) => setTimeout(res, ms));

async function osrmFetch(path: string): Promise<any> {
  apiCallCount++;
  await sleep(OSRM_REQUEST_DELAY_MS);
  const res = await fetch(`${OSRM_BASE}${path}`, {
    headers: { "User-Agent": "gururi-validation/0.1 (dev)" },
  });
  if (!res.ok) throw new Error(`OSRM ${res.status}: ${await res.text()}`);
  return res.json();
}

async function osrmNearest(p: LatLon): Promise<Snapped | null> {
  const data = await osrmFetch(`/nearest/v1/${PROFILE}/${p.lon},${p.lat}`);
  if (data.code !== "Ok" || !data.waypoints?.[0]) return null;
  const wp = data.waypoints[0];
  return { lat: wp.location[1], lon: wp.location[0], snapDistanceM: wp.distance };
}

async function osrmRoute(coords: LatLon[]): Promise<RouteResult | null> {
  const coordsStr = coords.map((c) => `${c.lon},${c.lat}`).join(";");
  const data = await osrmFetch(
    `/route/v1/${PROFILE}/${coordsStr}?continue_straight=true&overview=full&geometries=geojson`,
  );
  if (data.code !== "Ok" || !data.routes?.[0]) return null;
  const r = data.routes[0];
  return { distanceM: r.distance, durationS: r.duration, geometry: r.geometry };
}

// ─── ループ生成本体 ───────────────────────────────────────────────

async function generateLoop(
  loc: TestLocation,
  targetKm: number,
  N: number,
  attemptIdx: number,
): Promise<AttemptResult> {
  const startAngleDeg = (attemptIdx * 137) % 360; // 黄金角っぽく散らす
  const direction: 1 | -1 = attemptIdx % 2 === 0 ? 1 : -1;
  const baseGeomRadius = (targetKm * 1000) / (2 * Math.PI);
  let radius = baseGeomRadius / ROUTE_FACTOR;

  const apiCallsAtStart = apiCallCount;
  let best: AttemptResult | null = null;

  for (let retry = 0; retry < MAX_RETRIES_PER_ATTEMPT; retry++) {
    // N個のwaypointを等間隔で配置 (始点に戻る分は別なので N+1分割)
    const waypoints: Snapped[] = [];
    for (let k = 1; k <= N; k++) {
      const angle = startAngleDeg + direction * k * (360 / (N + 1));
      const raw = pointAtBearing(loc, radius, angle);
      const snapped = await osrmNearest(raw);
      if (snapped && snapped.snapDistanceM < SNAP_THRESHOLD_M) {
        waypoints.push(snapped);
      }
    }

    if (waypoints.length === 0) {
      return {
        locationName: loc.name,
        targetKm,
        waypointCount: N,
        attemptIdx,
        startAngleDeg,
        direction,
        retries: retry,
        apiCalls: apiCallCount - apiCallsAtStart,
        status: "snap_failed",
      };
    }

    const route = await osrmRoute([loc, ...waypoints, loc]);
    if (!route) {
      return {
        locationName: loc.name,
        targetKm,
        waypointCount: N,
        attemptIdx,
        startAngleDeg,
        direction,
        retries: retry,
        apiCalls: apiCallCount - apiCallsAtStart,
        status: "route_failed",
      };
    }

    const actualKm = route.distanceM / 1000;
    const errorRatio = (actualKm - targetKm) / targetKm;

    const result: AttemptResult = {
      locationName: loc.name,
      targetKm,
      waypointCount: N,
      attemptIdx,
      startAngleDeg,
      direction,
      retries: retry,
      apiCalls: apiCallCount - apiCallsAtStart,
      status: "ok",
      actualKm,
      errorRatio,
      durationMin: route.durationS / 60,
      finalRadiusM: radius,
      waypointsUsed: waypoints.length,
      routeGeoJson: route.geometry,
      waypointsGeoJson: waypoints.map((w) => ({
        type: "Point",
        coordinates: [w.lon, w.lat],
      })),
    };

    if (!best || Math.abs(errorRatio) < Math.abs(best.errorRatio!)) {
      best = result;
    }
    if (Math.abs(errorRatio) <= TARGET_ERROR_TOLERANCE) {
      return result;
    }

    // 距離が外れていればスケーリングしてリトライ
    radius *= targetKm / actualKm;
  }

  return best!;
}

// ─── メイン ───────────────────────────────────────────────────────

async function main() {
  const __dirname = dirname(fileURLToPath(import.meta.url));
  const outDir = join(__dirname, "out");
  await mkdir(outDir, { recursive: true });

  const results: AttemptResult[] = [];
  const features: GeoJSON.Feature[] = [];

  const startTime = Date.now();
  let totalConfigs = TEST_LOCATIONS.length * TARGET_DISTANCES_KM.length * WAYPOINT_COUNTS.length * ATTEMPTS_PER_CONFIG;
  let doneConfigs = 0;

  for (const loc of TEST_LOCATIONS) {
    console.log(`\n=== ${loc.label} (${loc.lat}, ${loc.lon}) ===`);
    for (const km of TARGET_DISTANCES_KM) {
      for (const N of WAYPOINT_COUNTS) {
        for (let a = 0; a < ATTEMPTS_PER_CONFIG; a++) {
          doneConfigs++;
          process.stdout.write(`  [${doneConfigs}/${totalConfigs}] km=${km} N=${N} attempt=${a} ... `);
          try {
            const r = await generateLoop(loc, km, N, a);
            results.push(r);
            if (r.status === "ok") {
              const errPct = (r.errorRatio! * 100).toFixed(1);
              console.log(`${r.actualKm!.toFixed(2)}km (err ${errPct}%, retries=${r.retries}, api=${r.apiCalls})`);
              const label = `${loc.name}_${km}km_N${N}_a${a}`;
              const fc: GeoJSON.Feature = {
                type: "Feature",
                geometry: r.routeGeoJson!,
                properties: {
                  label,
                  targetKm: km,
                  actualKm: r.actualKm,
                  errorPct: r.errorRatio! * 100,
                  waypointCount: N,
                  attemptIdx: a,
                  retries: r.retries,
                  apiCalls: r.apiCalls,
                  startAngleDeg: r.startAngleDeg,
                  direction: r.direction,
                },
              };
              features.push(fc);
              await writeFile(
                join(outDir, `${label}.geojson`),
                JSON.stringify(
                  {
                    type: "FeatureCollection",
                    features: [
                      fc,
                      {
                        type: "Feature",
                        geometry: { type: "Point", coordinates: [loc.lon, loc.lat] },
                        properties: { role: "start", label: loc.label },
                      },
                      ...r.waypointsGeoJson!.map((g, i) => ({
                        type: "Feature" as const,
                        geometry: g,
                        properties: { role: "waypoint", index: i },
                      })),
                    ],
                  },
                  null,
                  2,
                ),
              );
            } else {
              console.log(`FAILED: ${r.status}`);
            }
          } catch (e) {
            console.log(`ERROR: ${(e as Error).message}`);
            results.push({
              locationName: loc.name,
              targetKm: km,
              waypointCount: N,
              attemptIdx: a,
              startAngleDeg: -1,
              direction: 1,
              retries: 0,
              apiCalls: 0,
              status: "route_failed",
            });
          }
        }
      }
    }
  }

  // CSV
  const csvHeader =
    "location,targetKm,N,attempt,status,actualKm,errorPct,retries,apiCalls,durationMin,startAngleDeg,direction,waypointsUsed";
  const csvRows = results.map((r) =>
    [
      r.locationName,
      r.targetKm,
      r.waypointCount,
      r.attemptIdx,
      r.status,
      r.actualKm?.toFixed(3) ?? "",
      r.errorRatio != null ? (r.errorRatio * 100).toFixed(1) : "",
      r.retries,
      r.apiCalls,
      r.durationMin?.toFixed(1) ?? "",
      r.startAngleDeg,
      r.direction,
      r.waypointsUsed ?? "",
    ].join(","),
  );
  await writeFile(join(outDir, "summary.csv"), [csvHeader, ...csvRows].join("\n"));
  await writeFile(
    join(outDir, "routes.geojson"),
    JSON.stringify({ type: "FeatureCollection", features }, null, 2),
  );

  // サマリ統計
  const ok = results.filter((r) => r.status === "ok");
  const successRate = (ok.length / results.length) * 100;
  const within15 = ok.filter((r) => Math.abs(r.errorRatio!) <= 0.15).length;
  const meanAbsErr =
    ok.reduce((s, r) => s + Math.abs(r.errorRatio!), 0) / Math.max(ok.length, 1);
  const meanApi = results.reduce((s, r) => s + r.apiCalls, 0) / results.length;

  console.log("\n────────── SUMMARY ──────────");
  console.log(`総試行数: ${results.length}`);
  console.log(`成功: ${ok.length} (${successRate.toFixed(1)}%)`);
  console.log(`±15%以内: ${within15} (${((within15 / ok.length) * 100).toFixed(1)}% of OK)`);
  console.log(`平均絶対誤差: ${(meanAbsErr * 100).toFixed(1)}%`);
  console.log(`平均APIコール/試行: ${meanApi.toFixed(1)}`);
  console.log(`所要時間: ${((Date.now() - startTime) / 1000).toFixed(0)}秒`);
  console.log(`出力: ${outDir}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
