/**
 * ループルート生成
 *
 * 仕様 (検証結果に基づく):
 *  - default N=3 (検証で最も安定: 100% within ±15%)
 *  - ROUTE_FACTOR=1.25
 *  - 1回のリトライ(半径スケーリング)で大半が許容内に入る
 *  - 許容誤差は ±25% (距離は目安として柔軟に)
 *  - 全失敗時はフォールバック条件で straight ルート提案
 */

import { pointAtBearing, type LatLon } from "./geo";
import { osrmNearest, osrmRoute, type Snapped } from "./osrm";

export interface LoopOptions {
  waypointCount?: number; // default 3
  routeFactor?: number; // default 1.25
  maxRetries?: number; // default 1
  tolerance?: number; // default 0.25 (±25%)
  snapThresholdM?: number; // default 300
  attemptAngles?: number[]; // 試す開始角度。default [0, 137, 274]
}

export interface LoopSuccess {
  status: "ok";
  geometry: GeoJSON.LineString;
  start: LatLon; // スナップ済み始点 (=終点)
  waypoints: Snapped[];
  targetKm: number;
  actualKm: number;
  durationMin: number;
  errorRatio: number;
}

export interface LoopFallback {
  status: "fallback_straight";
  reason: "all_snap_failed" | "all_routes_failed" | "error_too_large";
  message: string;
  // 片道ルート案 (距離の半分を方位ごとに1〜4方向)
  suggestions?: Array<{
    bearingDeg: number;
    geometry: GeoJSON.LineString;
    actualKm: number;
  }>;
}

export type LoopResult = LoopSuccess | LoopFallback;

const DEFAULT_OPTS: Required<LoopOptions> = {
  waypointCount: 3,
  routeFactor: 1.25,
  maxRetries: 1,
  tolerance: 0.25,
  snapThresholdM: 300,
  attemptAngles: [0, 137, 274], // 黄金角ベースで3方向
};

async function tryGenerateAtAngle(
  start: LatLon,
  targetKm: number,
  startAngleDeg: number,
  direction: 1 | -1,
  opts: Required<LoopOptions>,
): Promise<LoopSuccess | null> {
  const baseGeomRadius = (targetKm * 1000) / (2 * Math.PI);
  let radius = baseGeomRadius / opts.routeFactor;
  let best: LoopSuccess | null = null;

  for (let retry = 0; retry <= opts.maxRetries; retry++) {
    const waypoints: Snapped[] = [];
    for (let k = 1; k <= opts.waypointCount; k++) {
      const angle = startAngleDeg + direction * k * (360 / (opts.waypointCount + 1));
      const raw = pointAtBearing(start, radius, angle);
      const snapped = await osrmNearest(raw);
      if (snapped && snapped.snapDistanceM < opts.snapThresholdM) {
        waypoints.push(snapped);
      }
    }
    if (waypoints.length === 0) return null;

    const route = await osrmRoute([start, ...waypoints, start]);
    if (!route) return null;

    const actualKm = route.distanceM / 1000;
    const errorRatio = (actualKm - targetKm) / targetKm;

    const candidate: LoopSuccess = {
      status: "ok",
      geometry: route.geometry,
      start,
      waypoints,
      targetKm,
      actualKm,
      durationMin: route.durationS / 60,
      errorRatio,
    };

    if (!best || Math.abs(errorRatio) < Math.abs(best.errorRatio)) {
      best = candidate;
    }
    if (Math.abs(errorRatio) <= opts.tolerance) return candidate;

    radius *= targetKm / actualKm;
  }
  return best;
}

export async function generateLoop(
  rawStart: LatLon,
  targetKm: number,
  options: LoopOptions = {},
): Promise<LoopResult> {
  const opts = { ...DEFAULT_OPTS, ...options };

  // 1. ユーザー位置を道路にスナップ (始点=終点として確定)
  const snappedStart = await osrmNearest(rawStart);
  if (!snappedStart) {
    return await buildStraightFallback(rawStart, targetKm, "all_snap_failed");
  }
  const start: LatLon = { lat: snappedStart.lat, lon: snappedStart.lon };

  // 2. 複数の開始角度を試して、誤差が許容内の最良結果を採用
  let best: LoopSuccess | null = null;
  for (let i = 0; i < opts.attemptAngles.length; i++) {
    const angle = opts.attemptAngles[i];
    const direction: 1 | -1 = i % 2 === 0 ? 1 : -1;
    const r = await tryGenerateAtAngle(start, targetKm, angle, direction, opts);
    if (!r) continue;
    if (!best || Math.abs(r.errorRatio) < Math.abs(best.errorRatio)) {
      best = r;
      if (Math.abs(r.errorRatio) <= opts.tolerance) break; // 採用できるなら早期終了
    }
  }

  if (!best) {
    return await buildStraightFallback(start, targetKm, "all_routes_failed");
  }
  if (Math.abs(best.errorRatio) > 0.4) {
    // 許容を超えて大きく外れている場合もフォールバック
    return await buildStraightFallback(start, targetKm, "error_too_large");
  }
  return best;
}

async function buildStraightFallback(
  start: LatLon,
  targetKm: number,
  reason: LoopFallback["reason"],
): Promise<LoopFallback> {
  const halfM = (targetKm * 1000) / 2;
  const bearings = [0, 90, 180, 270];
  const suggestions: LoopFallback["suggestions"] = [];

  for (const b of bearings) {
    const target = pointAtBearing(start, halfM, b);
    const snapped = await osrmNearest(target);
    if (!snapped) continue;
    const route = await osrmRoute([start, { lat: snapped.lat, lon: snapped.lon }]);
    if (!route) continue;
    suggestions.push({
      bearingDeg: b,
      geometry: route.geometry,
      actualKm: route.distanceM / 1000,
    });
  }

  return {
    status: "fallback_straight",
    reason,
    message:
      reason === "all_snap_failed"
        ? "現在地周辺に道路情報が見つかりませんでした。"
        : reason === "all_routes_failed"
          ? "ループルートを生成できませんでした。"
          : "目標距離に近いループが組めませんでした。",
    suggestions: suggestions.length > 0 ? suggestions : undefined,
  };
}
